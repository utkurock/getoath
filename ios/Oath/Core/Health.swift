import CoreLocation
import CoreMotion
import Foundation
import HealthKit

/// Steps and distance from one source, kept together so the stride between them stays true.
struct Walking: Sendable {
    let steps: Int
    let meters: Double
}

/// Permissions and day totals from the phone's pedometer, Apple Health and Core Motion.
@MainActor
final class Health {
    static let shared = Health()

    private let store = HKHealthStore()
    private let motion = CMMotionActivityManager()
    private let pedometer = CMPedometer()
    private let steps = HKQuantityType(.stepCount)
    private let distance = HKQuantityType(.distanceWalkingRunning)

    var isAvailable: Bool { HKHealthStore.isHealthDataAvailable() }

    func requestAccess() async throws {
        if isAvailable {
            // Reads prove the oath; writes keep the walks recorded here in Apple Health.
            try await store.requestAuthorization(
                toShare: [HKObjectType.workoutType(), distance, HKSeriesType.workoutRoute()],
                read: [steps, distance, HKObjectType.workoutType()]
            )
        }
        // Core Motion asks for permission on first use.
        if CMMotionActivityManager.isActivityAvailable() {
            _ = await vehicleSeconds(since: Date().addingTimeInterval(-60))
        }
    }

    /// The total since `start`: zero when nothing was recorded, nil when Health could not be read
    /// (it is locked while the phone is, for one).
    /// True when steps need the user: Motion & Fitness is off, or Apple Health was never asked.
    /// (Health hides a denied read, so that case cannot be told apart.)
    func needsAccess() async -> Bool {
        let motionStatus = CMPedometer.authorizationStatus()
        if motionStatus == .denied || motionStatus == .restricted { return true }
        guard isAvailable else { return false }
        let status = try? await store.statusForAuthorizationRequest(toShare: [], read: [steps, distance, HKObjectType.workoutType()])
        return status == .shouldRequest
    }

    /// Steps and distance since `start` from the phone's motion chip, which counts as you walk.
    /// Nil when there is no pedometer or Motion & Fitness is off.
    func pedometer(since start: Date) async -> Walking? {
        guard CMPedometer.isStepCountingAvailable() else { return nil }
        return await withCheckedContinuation { continuation in
            pedometer.queryPedometerData(from: start, to: Date()) { data, error in
                guard let data, error == nil else { return continuation.resume(returning: nil) }
                continuation.resume(returning: Walking(steps: data.numberOfSteps.intValue, meters: data.distance?.doubleValue ?? 0))
            }
        }
    }

    /// Follows the pedometer from `start`, calling `onUpdate` with the running count. Replaces any earlier follow.
    func followSteps(since start: Date, onUpdate: @escaping @MainActor (Int) -> Void) {
        pedometer.stopUpdates()
        guard CMPedometer.isStepCountingAvailable() else { return }
        pedometer.startUpdates(from: start) { data, _ in
            guard let count = data?.numberOfSteps.intValue else { return }
            Task { @MainActor in onUpdate(count) }
        }
    }

    func stopFollowingSteps() {
        pedometer.stopUpdates()
    }

    /// The fuller count since `start`: the phone's pedometer, or Apple Health when it holds more
    /// (steps from an Apple Watch). Nil when neither can be read.
    func walking(since start: Date) async -> Walking? {
        let chip = await pedometer(since: start)
        var health: Walking?
        if let count = await steps(since: start) {
            health = Walking(steps: count, meters: await meters(since: start) ?? 0)
        }
        guard let chip, let health else { return chip ?? health }
        return chip.steps >= health.steps ? chip : health
    }

    /// Saves a walk recorded here to Apple Health as a workout, with its distance and, when the points
    /// have times, its route. Does nothing if writing was not allowed.
    func saveWorkout(_ walk: SavedWalk, running: Bool) async {
        guard isAvailable, store.authorizationStatus(for: .workoutType()) == .sharingAuthorized else { return }
        let configuration = HKWorkoutConfiguration()
        configuration.activityType = running ? .running : .walking
        configuration.locationType = .outdoor
        let builder = HKWorkoutBuilder(healthStore: store, configuration: configuration, device: .local())
        do {
            try await builder.beginCollection(at: walk.startedAt)
            if walk.meters > 0 {
                let sample = HKQuantitySample(
                    type: distance, quantity: HKQuantity(unit: .meter(), doubleValue: walk.meters),
                    start: walk.startedAt, end: walk.endedAt
                )
                try await builder.addSamples([sample])
            }
            try await builder.endCollection(at: walk.endedAt)
            guard let workout = try await builder.finishWorkout() else { return }

            let locations = walk.route.compactMap { point in
                point.t.map {
                    CLLocation(coordinate: point.coordinate, altitude: 0, horizontalAccuracy: 10, verticalAccuracy: -1,
                               timestamp: Date(timeIntervalSince1970: $0))
                }
            }
            guard locations.count > 1, store.authorizationStatus(for: HKSeriesType.workoutRoute()) == .sharingAuthorized else { return }
            let route = HKWorkoutRouteBuilder(healthStore: store, device: .local())
            try await route.insertRouteData(locations)
            _ = try await route.finishRoute(with: workout, metadata: nil)
        } catch {
            // Health is a copy; the walk is already kept in OATH.
        }
    }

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
