import AVFoundation
import UIKit
import Vision

internal struct RecognizedWord {
  let text: String
  let box: CGRect
}

internal struct RecognizedFrame {
  let lines: [[RecognizedWord]]
  let imageSize: CGSize
  let at: Double
}

private let frameInterval: CFTimeInterval = 0.2

private let recognitionLanguages = ["pl-PL", "en-US"]

private func wordRanges(in text: String) -> [Range<String.Index>] {
  var ranges: [Range<String.Index>] = []
  var start: String.Index?
  var index = text.startIndex

  while index < text.endIndex {
    if text[index].isWhitespace {
      if let open = start {
        ranges.append(open..<index)
        start = nil
      }
    } else if start == nil {
      start = index
    }
    index = text.index(after: index)
  }

  if let open = start {
    ranges.append(open..<text.endIndex)
  }

  return ranges
}

private func topLeft(_ box: CGRect) -> CGRect {
  CGRect(x: box.minX, y: 1 - box.maxY, width: box.width, height: box.height)
}

private func wordsOf(_ observation: VNRecognizedTextObservation) -> [RecognizedWord] {
  guard let candidate = observation.topCandidates(1).first else { return [] }

  let text = candidate.string

  return wordRanges(in: text).compactMap { range in
    guard let box = try? candidate.boundingBox(for: range)?.boundingBox else { return nil }

    return RecognizedWord(text: String(text[range]), box: topLeft(box))
  }
}

internal final class LabelCamera: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
  let session = AVCaptureSession()
  let preview: AVCaptureVideoPreviewLayer
  private(set) var device: AVCaptureDevice?
  private let sessionQueue = DispatchQueue(label: "body-os.food-scanner.session")
  private let frameQueue = DispatchQueue(label: "body-os.food-scanner.frames")
  private var lastFrameAt: CFTimeInterval = 0
  private let onFrame: (RecognizedFrame) -> Void

  init(onFrame: @escaping (RecognizedFrame) -> Void) {
    self.onFrame = onFrame
    preview = AVCaptureVideoPreviewLayer(session: session)
    preview.videoGravity = .resizeAspectFill
    super.init()
  }

  func start() {
    sessionQueue.async { [weak self] in
      guard let self else { return }

      if self.session.inputs.isEmpty {
        self.configure()
      }

      if !self.session.isRunning {
        self.session.startRunning()
      }
    }
  }

  func setTorch(_ on: Bool) {
    sessionQueue.async { [weak self] in
      guard let camera = self?.device, camera.hasTorch, (try? camera.lockForConfiguration()) != nil
      else { return }

      camera.torchMode = on ? .on : .off
      camera.unlockForConfiguration()
    }
  }

  func stop() {
    sessionQueue.async { [weak self] in
      guard let self, self.session.isRunning else { return }

      if let camera = self.device, camera.hasTorch, (try? camera.lockForConfiguration()) != nil {
        camera.torchMode = .off
        camera.unlockForConfiguration()
      }

      self.session.stopRunning()
    }
  }

  private func configure() {
    let discovery = AVCaptureDevice.DiscoverySession(
      deviceTypes: [.builtInTripleCamera, .builtInDualWideCamera, .builtInWideAngleCamera],
      mediaType: .video,
      position: .back
    )

    guard let camera = discovery.devices.first,
          let input = try? AVCaptureDeviceInput(device: camera)
    else { return }

    session.beginConfiguration()
    session.sessionPreset = .hd1920x1080

    if session.canAddInput(input) {
      session.addInput(input)
    }

    let output = AVCaptureVideoDataOutput()
    output.alwaysDiscardsLateVideoFrames = true
    output.setSampleBufferDelegate(self, queue: frameQueue)

    if session.canAddOutput(output) {
      session.addOutput(output)
    }

    session.commitConfiguration()

    if (try? camera.lockForConfiguration()) != nil {
      if camera.isFocusModeSupported(.continuousAutoFocus) {
        camera.focusMode = .continuousAutoFocus
      }
      if camera.isAutoFocusRangeRestrictionSupported {
        camera.autoFocusRangeRestriction = .near
      }
      camera.unlockForConfiguration()
    }

    device = camera
  }

  func captureOutput(
    _ output: AVCaptureOutput,
    didOutput sampleBuffer: CMSampleBuffer,
    from connection: AVCaptureConnection
  ) {
    let now = CACurrentMediaTime()

    guard now - lastFrameAt >= frameInterval,
          let pixels = CMSampleBufferGetImageBuffer(sampleBuffer)
    else { return }

    lastFrameAt = now

    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = recognitionLanguages
    request.usesLanguageCorrection = false

    let handler = VNImageRequestHandler(cvPixelBuffer: pixels, orientation: .right, options: [:])

    guard (try? handler.perform([request])) != nil else { return }

    let lines = (request.results ?? []).map(wordsOf).filter { !$0.isEmpty }
    let imageSize = CGSize(
      width: CVPixelBufferGetHeight(pixels),
      height: CVPixelBufferGetWidth(pixels)
    )

    onFrame(RecognizedFrame(lines: lines, imageSize: imageSize, at: now * 1000))
  }
}
