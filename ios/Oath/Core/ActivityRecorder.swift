import CoreLocation
import CoreMotion
import Foundation
import Observation

/// Records a run or walk with GPS. Distance, steps and per-kilometer splits feed the proof;
/// the route is kept in memory on this phone only to draw the map.
@MainActor
@Observable
final class ActivityRecorder: NSObject {
    enum State { case idle, recording, paused }

    private(set) var state: State = .idle
    private(set) var meters: Double = 0
    private(set) var movingSeconds: Double = 0
    private(set) var steps = 0
    private(set) var splits: [(meters: Double, seconds: Double)] = []
    private(set) var route: [CLLocationCoordinate2D] = []
    private(set) var gpsLocked = false
    private(set) var startedAt: Date?
    private(set) var authorizationDenied = false

    @ObservationIgnored private let location = CLLocationManager()
    @ObservationIgnored private let pedometer = CMPedometer()
    @ObservationIgnored private var last: CLLocation?
    @ObservationIgnored private var splitMeters: Double = 0
    @ObservationIgnored private var splitSeconds: Double = 0

    override init() {
        super.init()
        location.delegate = self
        location.activityType = .fitness
        location.desiredAccuracy = kCLLocationAccuracyBest
        location.distanceFilter = 5
        location.pausesLocationUpdatesAutomatically = false
    }

    /// Completed kilometers plus the one in progress.
    var allSplits: [(meters: Double, seconds: Double)] {
        splitMeters > 0 ? splits + [(splitMeters, splitSeconds)] : splits
    }

    /// Seconds per kilometer for each split.
    var paces: [Double] {
        allSplits.filter { $0.meters > 50 }.map { $0.seconds / $0.meters * 1000 }
    }

    /// The recording so far as a walk to keep, or nil when nothing was recorded.
    func snapshot() -> SavedWalk? {
        guard let startedAt, meters > 0 || steps > 0 else { return nil }
        return SavedWalk(
            id: UUID(),
            startedAt: startedAt,
            endedAt: Date(),
            meters: meters,
            seconds: movingSeconds,
            steps: steps,
            splits: allSplits.map { SavedWalk.Split(meters: $0.meters, seconds: $0.seconds) },
            route: route.map { SavedWalk.Point(lat: $0.latitude, lon: $0.longitude) }
        )
    }

    func requestPermission() {
        location.requestWhenInUseAuthorization()
    }

    func start() {
        guard state != .recording else { return }
        if location.authorizationStatus == .notDetermined { location.requestWhenInUseAuthorization() }
        if startedAt == nil {
            startedAt = Date()
            if CMPedometer.isStepCountingAvailable() {
                pedometer.startUpdates(from: startedAt!) { [weak self] data, _ in
                    guard let count = data?.numberOfSteps.intValue else { return }
                    Task { @MainActor in self?.steps = count }
                }
            }
        }
        last = nil
        location.allowsBackgroundLocationUpdates = true
        location.showsBackgroundLocationIndicator = true
        location.startUpdatingLocation()
        state = .recording
    }

    func pause() {
        location.stopUpdatingLocation()
        state = .paused
    }

    func reset() {
        location.stopUpdatingLocation()
        pedometer.stopUpdates()
        state = .idle
        meters = 0
        movingSeconds = 0
        steps = 0
        splits = []
        route = []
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
        route.append(loc.coordinate)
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

extension ActivityRecorder: CLLocationManagerDelegate {
    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        Task { @MainActor in locations.forEach(self.add) }
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        Task { @MainActor in self.authorizationDenied = status == .denied || status == .restricted }
    }
}
