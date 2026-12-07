import AVFoundation
import ExpoModulesCore
import Vision
import VisionKit

internal enum ScannerMode: String, Enumerable {
  case barcode
  case label
}

private let barcodeTypes: Set<DataScannerViewController.RecognizedDataType> = [
  .barcode(symbologies: [.ean13, .ean8, .upce])
]

private func symbologyName(_ symbology: VNBarcodeSymbology) -> String? {
  switch symbology {
  case .ean13:
    return "ean13"
  case .ean8:
    return "ean8"
  case .upce:
    return "upce"
  default:
    return nil
  }
}

internal final class FoodScannerView: ExpoView, DataScannerViewControllerDelegate {
  let onBarcode = EventDispatcher()
  let onText = EventDispatcher()

  var mode: ScannerMode = .barcode {
    didSet {
      guard oldValue != mode else { return }
      tearDown()
      setUp()
    }
  }

  var scanning = true {
    didSet { applyScanning() }
  }

  var torch = false {
    didSet { applyTorch() }
  }

  private var scanner: DataScannerViewController?
  private var labelCamera: LabelCamera?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    backgroundColor = .black
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()

    if window == nil {
      tearDown()
    } else {
      setUp()
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    scanner?.view.frame = bounds
    labelCamera?.preview.frame = bounds
  }

  func dataScanner(
    _ dataScanner: DataScannerViewController,
    didAdd addedItems: [RecognizedItem],
    allItems: [RecognizedItem]
  ) {
    for item in addedItems {
      guard case let .barcode(barcode) = item,
            let payload = barcode.payloadStringValue,
            let symbology = symbologyName(barcode.observation.symbology)
      else { continue }

      onBarcode(["payload": payload, "symbology": symbology])
      return
    }
  }

  private var parentController: UIViewController? {
    var responder: UIResponder? = self

    while let next = responder?.next {
      if let controller = next as? UIViewController {
        return controller
      }
      responder = next
    }

    return nil
  }

  private func setUp() {
    guard window != nil, DataScannerViewController.isSupported else { return }

    switch mode {
    case .barcode:
      setUpBarcode()
    case .label:
      setUpLabel()
    }
  }

  private func setUpBarcode() {
    guard scanner == nil else { return }

    let created = DataScannerViewController(
      recognizedDataTypes: barcodeTypes,
      qualityLevel: .balanced,
      recognizesMultipleItems: false,
      isHighFrameRateTrackingEnabled: false,
      isPinchToZoomEnabled: true,
      isGuidanceEnabled: false,
      isHighlightingEnabled: false
    )
    created.delegate = self

    let parent = parentController
    parent?.addChild(created)
    created.view.frame = bounds
    insertSubview(created.view, at: 0)
    created.didMove(toParent: parent)

    scanner = created
    applyScanning()
  }

  private func setUpLabel() {
    guard labelCamera == nil else { return }

    let created = LabelCamera { [weak self] frame in
      DispatchQueue.main.async {
        self?.send(frame)
      }
    }
    created.preview.frame = bounds
    layer.insertSublayer(created.preview, at: 0)

    labelCamera = created
    applyScanning()
  }

  private func send(_ frame: RecognizedFrame) {
    guard labelCamera != nil, scanning, bounds.width > 0, bounds.height > 0 else { return }

    let scale = max(bounds.width / frame.imageSize.width, bounds.height / frame.imageSize.height)
    let shown = CGSize(width: frame.imageSize.width * scale, height: frame.imageSize.height * scale)
    let offset = CGPoint(x: (bounds.width - shown.width) / 2, y: (bounds.height - shown.height) / 2)

    let lines = frame.lines.map { words -> [String: Any] in
      [
        "words": words.map { word -> [String: Any] in
          [
            "text": word.text,
            "x": Double((offset.x + word.box.minX * shown.width) / bounds.width),
            "y": Double((offset.y + word.box.minY * shown.height) / bounds.height),
            "width": Double(word.box.width * shown.width / bounds.width),
            "height": Double(word.box.height * shown.height / bounds.height)
          ]
        }
      ]
    }

    onText(["lines": lines, "at": frame.at])
  }

  private func tearDown() {
    if let current = scanner {
      setTorch(false)
      current.stopScanning()
      current.willMove(toParent: nil)
      current.view.removeFromSuperview()
      current.removeFromParent()
      scanner = nil
    }

    if let current = labelCamera {
      current.stop()
      current.preview.removeFromSuperlayer()
      labelCamera = nil
    }
  }

  private func applyScanning() {
    if let current = scanner {
      if scanning && DataScannerViewController.isAvailable {
        try? current.startScanning()
      } else {
        current.stopScanning()
      }
    }

    if let current = labelCamera {
      if scanning {
        current.start()
      } else {
        current.stop()
      }
    }

    applyTorch()
  }

  private func applyTorch() {
    if let current = labelCamera {
      current.setTorch(torch && scanning)
      return
    }

    setTorch(torch && scanner?.isScanning == true)
  }

  private func setTorch(_ on: Bool) {
    guard let device = AVCaptureDevice.default(for: .video), device.hasTorch else { return }

    do {
      try device.lockForConfiguration()
      device.torchMode = on ? .on : .off
      device.unlockForConfiguration()
    } catch {
      return
    }
  }
}
