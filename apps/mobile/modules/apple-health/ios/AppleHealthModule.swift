import ExpoModulesCore
import HealthKit

internal final class HealthDataUnavailableException: Exception, @unchecked Sendable {
  override var reason: String {
    "Apple Health is not available on this device"
  }
}

internal final class InvalidSinceException: GenericException<String>, @unchecked Sendable {
  override var reason: String {
    "readBodyMass needs an ISO 8601 timestamp with milliseconds, got \(param)"
  }
}

public final class AppleHealthModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AppleHealth")

    Function("isAvailable") { () -> Bool in
      HKHealthStore.isHealthDataAvailable()
    }

    AsyncFunction("readBodyMass") { (since: String) async throws -> [[String: Any]] in
      guard HKHealthStore.isHealthDataAvailable() else {
        throw HealthDataUnavailableException()
      }

      let timestamps = ISO8601DateFormatter()
      timestamps.formatOptions = [.withInternetDateTime, .withFractionalSeconds]

      guard let start = timestamps.date(from: since) else {
        throw InvalidSinceException(since)
      }

      let store = HKHealthStore()
      let bodyMass = HKQuantityType(.bodyMass)

      try await store.requestAuthorization(toShare: [], read: [bodyMass])

      let query = HKSampleQueryDescriptor(
        predicates: [
          .quantitySample(
            type: bodyMass,
            predicate: HKQuery.predicateForSamples(withStart: start, end: nil)
          )
        ],
        sortDescriptors: [SortDescriptor(\.startDate, order: .forward)]
      )

      let samples = try await query.result(for: store)

      return samples.map { sample in
        [
          "takenAt": timestamps.string(from: sample.startDate),
          "weightKg": sample.quantity.doubleValue(for: .gramUnit(with: .kilo)),
        ]
      }
    }
  }
}
