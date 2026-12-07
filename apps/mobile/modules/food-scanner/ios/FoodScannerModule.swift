import AVFoundation
import ExpoModulesCore
import VisionKit

private func cameraPermissionName(_ status: AVAuthorizationStatus) -> String {
  switch status {
  case .authorized:
    return "granted"
  case .denied:
    return "denied"
  case .restricted:
    return "restricted"
  case .notDetermined:
    return "undetermined"
  @unknown default:
    return "denied"
  }
}

public final class FoodScannerModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FoodScanner")

    AsyncFunction("isSupported") { () async -> Bool in
      await MainActor.run { DataScannerViewController.isSupported }
    }

    Function("cameraPermission") { () -> String in
      cameraPermissionName(AVCaptureDevice.authorizationStatus(for: .video))
    }

    AsyncFunction("requestCameraPermission") { () async -> String in
      if AVCaptureDevice.authorizationStatus(for: .video) == .notDetermined {
        _ = await AVCaptureDevice.requestAccess(for: .video)
      }

      return cameraPermissionName(AVCaptureDevice.authorizationStatus(for: .video))
    }

    View(FoodScannerView.self) {
      Events("onBarcode", "onText")

      Prop("mode") { (view, mode: ScannerMode) in
        view.mode = mode
      }

      Prop("scanning") { (view, scanning: Bool) in
        view.scanning = scanning
      }

      Prop("torch") { (view, torch: Bool) in
        view.torch = torch
      }
    }
  }
}
