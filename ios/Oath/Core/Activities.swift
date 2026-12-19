import CoreLocation
import Foundation
import HealthKit

/// A walk or run recorded in OATH. It stays on this phone, route and all.
struct SavedWalk: Codable, Hashable {
    struct Split: Codable, Hashable {
        let meters: Double
        let seconds: Double
    }

    struct Point: Codable, Hashable {
        let lat: Double
        let lon: Double
    }

    let id: UUID
    let startedAt: Date
    let endedAt: Date
    let meters: Double
    /// Time spent moving.
    let seconds: Double
    let steps: Int
    let splits: [Split]
    let route: [Point]
}

/// One line in the activity history: a walk recorded here, or a workout from Apple Health.
struct Activity: Identifiable, Hashable {
    enum Kind { case walk, run, hike }

    let id: String
    let kind: Kind
    let startedAt: Date
    let seconds: Double
    let meters: Double
    let steps: Int?
    /// "OATH", or the app that wrote the workout to Apple Health.
    let source: String
    let splits: [SavedWalk.Split]
    let route: [CLLocationCoordinate2D]

    var title: String {
        switch kind {
        case .walk: return "Walk"
        case .run: return "Run"
        case .hike: return "Hike"
        }
    }

    var icon: String {
        switch kind {
        case .walk: return "figure.walk"
        case .run: return "figure.run"
        case .hike: return "figure.hiking"
        }
    }

    /// Seconds per kilometer, or nil for too short a distance.
    var pace: Double? { meters >= 50 ? seconds / meters * 1000 : nil }

    init(_ walk: SavedWalk) {
        id = walk.id.uuidString
        // Over 2.5 m/s on average reads as a run.
        kind = walk.seconds > 0 && walk.meters / walk.seconds > 2.5 ? .run : .walk
        startedAt = walk.startedAt
        seconds = walk.seconds
        meters = walk.meters
        steps = walk.steps
        source = "OATH"
        splits = walk.splits
        route = walk.route.map { CLLocationCoordinate2D(latitude: $0.lat, longitude: $0.lon) }
    }

    init(_ workout: HKWorkout) {
        id = workout.uuid.uuidString
        switch workout.workoutActivityType {
        case .running: kind = .run
        case .hiking: kind = .hike
        default: kind = .walk
        }
        startedAt = workout.startDate
        seconds = workout.duration
        meters = workout.statistics(for: HKQuantityType(.distanceWalkingRunning))?.sumQuantity()?.doubleValue(for: .meter()) ?? 0
        steps = nil
        source = workout.sourceRevision.source.name
        splits = []
        route = []
    }

    static func == (a: Activity, b: Activity) -> Bool { a.id == b.id }
    func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

/// The walks recorded on this phone, newest first, in a file of their own.
@MainActor
final class WalkStore {
    private(set) var walks: [SavedWalk] = []
    private let url = URL.applicationSupportDirectory.appending(path: "walks.json")

    init() {
        if let data = try? Data(contentsOf: url), let saved = try? JSONDecoder().decode([SavedWalk].self, from: data) {
            walks = saved
        }
    }

    func add(_ walk: SavedWalk) {
        walks.insert(walk, at: 0)
        walks = Array(walks.prefix(500))
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? JSONEncoder().encode(walks).write(to: url, options: [.atomic, .completeFileProtection])
    }
}
