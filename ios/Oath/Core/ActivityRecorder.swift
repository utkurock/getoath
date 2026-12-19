import CoreLocation
import CoreMotion
import Foundation
import Observation

/// Records a run or walk with GPS. Distance, steps and per-kilometer splits feed the proof;
/// the route stays on this phone. The recording is written to a file as it goes, so a walk survives
/// the app being closed and comes back paused.
@MainActor
@Observable
final class ActivityRecorder: NSObject {
    enum State { case idle, recording, paused }

    private(set) var state: State = .idle
    private(set) var meters: Double = 0
    private(set) var movingSeconds: Double = 0
    private(set) var steps = 0
    /// The pedometer's own distance, which counts indoors and before GPS locks.
    private(set) var pedometerMeters: Double = 0
    private(set) var splits: [(meters: Double, seconds: Double)] = []
    /// The route with the time at each point.
    private(set) var points: [SavedWalk.Point] = []
    /// Brought back from the file after the app was closed mid-walk.
    private(set) var restored = false
    private(set) var gpsLocked = false
    private(set) var startedAt: Date?
    private(set) var authorizationDenied = false

    @ObservationIgnored private let location = CLLocationManager()
    @ObservationIgnored private let pedometer = CMPedometer()
    @ObservationIgnored private var last: CLLocation?
    @ObservationIgnored private var splitMeters: Double = 0
    @ObservationIgnored private var splitSeconds: Double = 0
    /// Time recorded in earlier stretches, and when the current one began.
    @ObservationIgnored private var recordedSeconds: Double = 0
    @ObservationIgnored private var resumedAt: Date?
    @ObservationIgnored private var pedometerRunning = false
    @ObservationIgnored private var draftSavedAt = Date.distantPast

    override init() {
        super.init()
        location.delegate = self
        location.activityType = .fitness
        location.desiredAccuracy = kCLLocationAccuracyBest
        location.distanceFilter = 5
        location.pausesLocationUpdatesAutomatically = false
        restoreDraft()
    }

    var route: [CLLocationCoordinate2D] { points.map(\.coordinate) }

    /// Completed kilometers plus the one in progress.
    var allSplits: [(meters: Double, seconds: Double)] {
        splitMeters > 0 ? splits + [(splitMeters, splitSeconds)] : splits
    }

    /// Distance to show and keep for a walk: GPS once it has a fix, the pedometer until then.
    /// Distance pools prove with GPS `meters` alone, which the splits add up to.
    var distance: Double { max(meters, pedometerMeters) }

    /// Clock time spent recording, pauses left out. It runs from Start, moving or not.
    func elapsed(at now: Date = Date()) -> Double {
        recordedSeconds + (resumedAt.map { now.timeIntervalSince($0) } ?? 0)
    }

    /// Seconds per kilometer for each split.
    var paces: [Double] {
        allSplits.filter { $0.meters > 50 }.map { $0.seconds / $0.meters * 1000 }
    }

    /// The recording so far as a walk to keep, or nil when nothing was recorded.
    func snapshot() -> SavedWalk? {
        guard let startedAt, distance > 0 || steps > 0 || elapsed() >= 10 else { return nil }
        return SavedWalk(
            id: UUID(),
            startedAt: startedAt,
            endedAt: Date(),
            meters: distance,
            seconds: elapsed(),
            steps: steps,
            splits: allSplits.map { SavedWalk.Split(meters: $0.meters, seconds: $0.seconds) },
            route: points
        )
    }

    func requestPermission() {
        location.requestWhenInUseAuthorization()
    }

    func start() {
        guard state != .recording else { return }
        if location.authorizationStatus == .notDetermined { location.requestWhenInUseAuthorization() }
        if startedAt == nil { startedAt = Date() }
        // Counted from the start, so steps taken while the app was closed are in the total too.
        if !pedometerRunning, let startedAt, CMPedometer.isStepCountingAvailable() {
            pedometerRunning = true
            pedometer.startUpdates(from: startedAt) { [weak self] data, _ in
                guard let data else { return }
                let count = data.numberOfSteps.intValue
                let meters = data.distance?.doubleValue ?? 0
                Task { @MainActor in
                    self?.steps = count
                    self?.pedometerMeters = meters
                }
            }
        }
        last = nil
        restored = false
        location.allowsBackgroundLocationUpdates = true
        location.showsBackgroundLocationIndicator = true
        location.startUpdatingLocation()
        resumedAt = Date()
        state = .recording
        saveDraft()
    }

    func pause() {
        if let resumedAt { recordedSeconds += Date().timeIntervalSince(resumedAt) }
        resumedAt = nil
        location.stopUpdatingLocation()
        state = .paused
        saveDraft()
    }

    func reset() {
        location.stopUpdatingLocation()
        pedometer.stopUpdates()
        pedometerRunning = false
        restored = false
        try? FileManager.default.removeItem(at: Self.draftURL)
        state = .idle
        meters = 0
        movingSeconds = 0
        steps = 0
        pedometerMeters = 0
        recordedSeconds = 0
        resumedAt = nil
        splits = []
        points = []
        splitMeters = 0
        splitSeconds = 0
        startedAt = nil
        last = nil
    }

    private func add(_ loc: CLLocation) {
        guard loc.horizontalAccuracy >= 0, loc.horizontalAccuracy <= 25,
              abs(loc.timestamp.timeIntervalSinceNow) < 10 else { return }
        gpsLocked = true
        defer { last = loc }
        points.append(SavedWalk.Point(lat: loc.coordinate.latitude, lon: loc.coordinate.longitude, t: loc.timestamp.timeIntervalSince1970))
        defer { if Date().timeIntervalSince(draftSavedAt) > 10 { saveDraft() } }
        guard state == .recording, let prev = last else { return }

        let dt = loc.timestamp.timeIntervalSince(prev.timestamp)
        let dd = loc.distance(from: prev)
        guard dt > 0, dd / dt < 12 else { return } // drop GPS jumps
        meters += dd
        splitMeters += dd
        if dd / dt > 0.3 {
            let moving = min(dt, 10)
            movingSeconds += moving
            splitSeconds += moving
        }
        if splitMeters >= 1000 {
            splits.append((splitMeters, max(splitSeconds, 1)))
            splitMeters = 0
            splitSeconds = 0
        }
    }
}

// MARK: Draft

extension ActivityRecorder {
    /// Everything needed to pick a walk up again.
    private struct Draft: Codable {
        let startedAt: Date
        let seconds: Double
        let meters: Double
        let movingSeconds: Double
        let steps: Int
        let pedometerMeters: Double
        let splits: [SavedWalk.Split]
        let splitMeters: Double
        let splitSeconds: Double
        let points: [SavedWalk.Point]
    }

    private static let draftURL = URL.applicationSupportDirectory.appending(path: "recording.json")

    /// Writes the walk in progress to its file. It runs on start, pause, every ten seconds of GPS and
    /// when the app goes to the background.
    func saveDraft() {
        guard let startedAt else { return }
        let draft = Draft(
            startedAt: startedAt, seconds: elapsed(), meters: meters, movingSeconds: movingSeconds, steps: steps,
            pedometerMeters: pedometerMeters, splits: splits.map { SavedWalk.Split(meters: $0.meters, seconds: $0.seconds) },
            splitMeters: splitMeters, splitSeconds: splitSeconds, points: points
        )
        try? FileManager.default.createDirectory(at: Self.draftURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? JSONEncoder().encode(draft).write(to: Self.draftURL, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        draftSavedAt = Date()
    }

    /// Brings back a walk the app was closed during. It comes back paused: GPS stopped with the app.
    private func restoreDraft() {
        guard let data = try? Data(contentsOf: Self.draftURL),
              let draft = try? JSONDecoder().decode(Draft.self, from: data) else { return }
        startedAt = draft.startedAt
        recordedSeconds = draft.seconds
        meters = draft.meters
        movingSeconds = draft.movingSeconds
        steps = draft.steps
        pedometerMeters = draft.pedometerMeters
        splits = draft.splits.map { ($0.meters, $0.seconds) }
        splitMeters = draft.splitMeters
        splitSeconds = draft.splitSeconds
        points = draft.points
        state = .paused
        restored = true
    }
}

extension ActivityRecorder: CLLocationManagerDelegate {
    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        Task { @MainActor in locations.forEach(self.add) }
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        Task { @MainActor in self.authorizationDenied = status == .denied || status == .restricted }
    }
}
