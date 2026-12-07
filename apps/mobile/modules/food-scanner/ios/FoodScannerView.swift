import AVFoundation
import ExpoModulesCore
import Vision
import VisionKit

internal enum ScannerMode: String, Enumerable {
  case barcode
}

private func recognizedDataTypes(for mode: ScannerMode) -> Set<DataScannerViewController.RecognizedDataType> {
  switch mode {
  case .barcode:
    return [.barcode(symbologies: [.ean13, .ean8, .upce])]
  }
}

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
    guard scanner == nil, window != nil, DataScannerViewController.isSupported else { return }

    let created = DataScannerViewController(
      recognizedDataTypes: recognizedDataTypes(for: mode),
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

  private func tearDown() {
    guard let current = scanner else { return }

    setTorch(false)
    current.stopScanning()
    current.willMove(toParent: nil)
    current.view.removeFromSuperview()
    current.removeFromParent()
    scanner = nil
  }

  private func applyScanning() {
    guard let current = scanner else { return }

    if scanning && DataScannerViewController.isAvailable {
      try? current.startScanning()
      applyTorch()
    } else {
      current.stopScanning()
    }
  }

  private func applyTorch() {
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
