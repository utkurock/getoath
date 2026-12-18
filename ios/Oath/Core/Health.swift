import CoreMotion
import Foundation
import HealthKit

/// Permissions and day totals from Apple Health and Core Motion.
@MainActor
final class Health {
    static let shared = Health()

    private let store = HKHealthStore()
    private let motion = CMMotionActivityManager()
    private let steps = HKQuantityType(.stepCount)
    private let distance = HKQuantityType(.distanceWalkingRunning)

    var isAvailable: Bool { HKHealthStore.isHealthDataAvailable() }

    func requestAccess() async throws {
        if isAvailable {
            try await store.requestAuthorization(toShare: [], read: [steps, distance, HKObjectType.workoutType()])
        }
        // Core Motion asks for permission on first use.
        if CMMotionActivityManager.isActivityAvailable() {
            _ = await vehicleSeconds(since: Date().addingTimeInterval(-60))
        }
    }

    /// The total since `start`: zero when nothing was recorded, nil when Health could not be read
    /// (it is locked while the phone is, for one).
    private func sum(_ type: HKQuantityType, unit: HKUnit, since start: Date) async -> Double? {
        guard isAvailable else { return nil }
        let predicate = HKQuery.predicateForSamples(withStart: start, end: Date(), options: .strictStartDate)
        return await withCheckedContinuation { continuation in
            let query = HKStatisticsQuery(quantityType: type, quantitySamplePredicate: predicate, options: .cumulativeSum) { _, stats, error in
                if let error, (error as? HKError)?.code != .errorNoData {
                    continuation.resume(returning: nil)
                } else {
                    continuation.resume(returning: stats?.sumQuantity()?.doubleValue(for: unit) ?? 0)
                }
            }
            store.execute(query)
        }
    }

    func steps(since start: Date) async -> Int? {
        await sum(steps, unit: .count(), since: start).map { Int($0) }
    }

    func meters(since start: Date) async -> Double? {
        await sum(distance, unit: .meter(), since: start)
    }

    /// Seconds spent in a vehicle or on a bike since `start`.
    func vehicleSeconds(since start: Date) async -> (automotive: Double, cycling: Double) {
        guard CMMotionActivityManager.isActivityAvailable() else { return (0, 0) }
        return await withCheckedContinuation { continuation in
            motion.queryActivityStarting(from: start, to: Date(), to: .main) { activities, _ in
                var automotive = 0.0
                var cycling = 0.0
                let list = activities ?? []
                for (i, a) in list.enumerated() where a.confidence != .low {
                    let end = i + 1 < list.count ? list[i + 1].startDate : Date()
                    let seconds = end.timeIntervalSince(a.startDate)
                    if a.automotive { automotive += seconds } else if a.cycling { cycling += seconds }
                }
                continuation.resume(returning: (automotive, cycling))
            }
        }
    }
}
