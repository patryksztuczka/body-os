Pod::Spec.new do |s|
  s.name           = 'AppleHealth'
  s.version        = '0.1.0'
  s.summary        = 'Reads the Weigh-ins the scale writes to Apple Health'
  s.description    = 'Reads HKQuantityTypeIdentifierBodyMass samples for the body-os iPhone app.'
  s.license        = 'UNLICENSED'
  s.author         = 'body-os'
  s.homepage       = 'https://github.com/body-os'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'HealthKit'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
