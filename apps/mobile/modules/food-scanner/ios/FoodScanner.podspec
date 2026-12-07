Pod::Spec.new do |s|
  s.name           = 'FoodScanner'
  s.version        = '0.1.0'
  s.summary        = 'Reads package barcodes and nutrition labels with the iPhone camera'
  s.description    = 'Wraps VisionKit DataScannerViewController for the Barcode Scan and Vision text recognition for the Label Scan of the body-os iPhone app.'
  s.license        = 'UNLICENSED'
  s.author         = 'body-os'
  s.homepage       = 'https://github.com/body-os'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'VisionKit', 'Vision', 'AVFoundation'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
