import Charts
import MapKit
import SwiftUI

struct RunView: View {
    @Environment(AppModel.self) private var model
    @State private var camera: MapCameraPosition = .userLocation(fallback: .automatic)
    @State private var result: ProofResult?
    @State private var busy = false
    @State private var error: String?
    @State private var shortAlert = false
    @State private var walkDone = false

    /// A distance pool this recording proves. Step pools are proven from Apple Health, so any walk counts.
    private var pool: Pool? {
        model.activeEntry.flatMap { $0.state == .committed && !$0.pool.isSteps ? $0.pool : nil }
    }

    var body: some View {
        recording(pool)
    }

    private func recording(_ pool: Pool?) -> some View {
        let rec = model.recorder
        let goal = Double(pool?.goal ?? 0)
        let stepPool = model.stepEntry?.pool
        let title = pool?.name ?? stepPool.map { "\($0.name) · walk" } ?? "Walk"

        return GeometryReader { geo in
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Map(position: $camera) {
                    if rec.route.count > 1 {
                        MapPolyline(coordinates: rec.route).stroke(.white, lineWidth: 4)
                    }
                    if let last = rec.route.last {
                        Annotation("", coordinate: last) {
                            PingDot()
                        }
                    }
                    UserAnnotation()
                }
                .mapStyle(.standard(emphasis: .muted, pointsOfInterest: .excludingAll))
                .environment(\.colorScheme, .dark)
                .frame(height: 300 + geo.safeAreaInsets.top)
                .clipShape(SlantBottom(drop: 28))
                .allowsHitTesting(false)
                .overlay(alignment: .top) {
                    HStack {
                        HStack(spacing: 6) {
                            Rectangle().fill(Color.signal).frame(width: 12, height: 9).clipShape(Slant(inset: 3))
                                .blinking(rec.state == .recording)
                            Caps("\(title) · \(rec.state == .recording ? "Recording" : rec.state == .paused ? "Paused" : "Ready")")
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 9)
                        .liquidGlass(in: Slant(inset: 8), tint: .night.opacity(0.35))
                        Spacer()
                        Caps(rec.gpsLocked ? "GPS locked" : "Finding GPS")
                            .padding(.horizontal, 14)
                            .padding(.vertical, 9)
                            .liquidGlass(in: Slant(inset: 8), tint: .night.opacity(0.35))
                    }
                    .glassGroup()
                    .padding(.horizontal, 16)
                    .padding(.top, geo.safeAreaInsets.top + 8)
                }

                HStack(alignment: .lastTextBaseline) {
                    let shownMeters = pool == nil ? rec.distance : rec.meters
                    Display(String(format: "%.2f", shownMeters / 1000), size: 110)
                        .monospacedDigit()
                        .contentTransition(.numericText(value: shownMeters))
                        .animation(.snappy, value: shownMeters)
                    Spacer()
                    Caps(pool == nil ? "km" : "km\nof \(String(format: "%.2f", goal / 1000))").multilineTextAlignment(.trailing)
                }
                .padding(.horizontal, 20)

                if !rec.splits.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        HStack { Caps("Pace per km"); Spacer(); Caps("min / km") }.foregroundStyle(Color.mutedDark)
                        Chart(Array(rec.paces.enumerated()), id: \.offset) { i, pace in
                            LineMark(x: .value("Km", i + 1), y: .value("Pace", pace)).foregroundStyle(.white)
                            PointMark(x: .value("Km", i + 1), y: .value("Pace", pace))
                                .foregroundStyle(i == rec.paces.count - 1 ? Color.signal : .white)
                        }
                        .chartYScale(domain: .automatic(includesZero: false, reversed: true))
                        .chartYAxis(.hidden)
                        .frame(height: 90)
                    }
                    .padding(.horizontal, 20)
                }

                HStack {
                    TimelineView(.periodic(from: .now, by: 1)) { ctx in
                        Stat(value: clock(rec.elapsed(at: ctx.date), hours: false), label: "Time")
                    }
                    if pool != nil {
                        Stat(value: String(format: "%.2f", max(goal - rec.meters, 0) / 1000), label: "Km to go")
                    } else {
                        Stat(value: rec.steps.formatted(), label: "Steps this walk")
                    }
                }
                .padding(.horizontal, 20)

                if rec.restored {
                    Caps("Walk brought back after the app closed · tap Resume to keep going")
                        .foregroundStyle(Color.signal)
                        .padding(.horizontal, 20)
                }

                if let line = pool ?? stepPool {
                    HStack {
                        if let stepPool, pool == nil {
                            Caps("\((model.steps ?? 0).formatted()) / \(stepPool.goal.formatted()) steps today")
                        } else {
                            Caps("\(line.stakeText) at risk")
                        }
                        Spacer()
                        TimelineView(.periodic(from: .now, by: 1)) { ctx in
                            Caps("\(clock(Double(line.closesAt) - ctx.date.timeIntervalSince1970, hours: true)) left").foregroundStyle(Color.signal)
                        }
                    }
                    .padding(.horizontal, 20)
                    .padding(.top, 8)
                } else {
                    Caps("Not in a pool today · this walk is just for you")
                        .foregroundStyle(Color.mutedDark)
                        .padding(.horizontal, 20)
                        .padding(.top, 8)
                }

                if rec.authorizationDenied {
                    Text("Location is off.").font(.body(13)).padding(.horizontal, 20)
                }
                if let error { Text(error).font(.body(13)).foregroundStyle(Color.signal).padding(.horizontal, 20) }

                if rec.startedAt == nil {
                    ActivityHistory()
                        .padding(.horizontal, 20)
                        .padding(.top, 18)
                }
            }
            .padding(.bottom, 20)
        }
        .safeAreaInset(edge: .bottom) { controls(pool) }
        .animation(.spring(duration: 0.4, bounce: 0.3), value: rec.state)
        .sensoryFeedback(.impact(weight: .medium), trigger: rec.state)
        .foregroundStyle(.white)
        .background(Color.slab)
        .task(id: pool?.id) {
            // Share live progress of a distance pool with the web app while recording.
            guard let pool else { return }
            while !Task.isCancelled {
                if rec.state == .recording {
                    await model.postProgress(pool: pool, meters: rec.meters, steps: rec.steps)
                }
                try? await Task.sleep(for: .seconds(30))
            }
        }
        .ignoresSafeArea(edges: .top)
        }
        .background(Color.slab)
        .sheet(isPresented: $shortAlert) {
            BrandDialog(
                title: "Not there\nyet.",
                message: "\(String(format: "%.2f", max(goal - rec.meters, 0) / 1000)) km to go.",
                action: "Keep going",
                cancel: "Stay paused",
                onAction: { rec.start() }
            )
            .brandSheet([.height(340)])
        }
        .sheet(item: $result) { ProofSheet(result: $0) }
        .sheet(isPresented: $walkDone, onDismiss: { rec.reset() }) { WalkSummary() }
    }

    /// Pause/Resume and Finish float over the screen as Liquid Glass.
    private func controls(_ pool: Pool?) -> some View {
        let rec = model.recorder
        return HStack(spacing: 12) {
            if rec.state == .recording {
                Button { rec.pause() } label: { ControlLabel("Pause") }
                    .buttonStyle(SlantButtonStyle(background: .white, foreground: .night))
            } else {
                Button { rec.start() } label: { ControlLabel(rec.startedAt == nil ? "Start" : "Resume") }
                    .buttonStyle(SlantButtonStyle(background: .white, foreground: .night))
            }
            Button { finish(pool) } label: { ControlLabel(busy ? "Sending…" : "Finish") }
                .buttonStyle(SlantButtonStyle(background: .signal, foreground: .white))
                .disabled(rec.startedAt == nil || busy)
                .opacity(rec.startedAt == nil ? 0.4 : 1)
        }
        .padding(.horizontal, 16)
        .padding(.top, 14)
        .padding(.bottom, 12)
        // A solid slab under the buttons, down to the tab bar, so the activity list scrolls away beneath
        // them instead of showing between the buttons and the bar.
        .background {
            LinearGradient(stops: [.init(color: Color.slab.opacity(0), location: 0),
                                   .init(color: Color.slab, location: 0.3)],
                           startPoint: .top, endPoint: .bottom)
                .padding(.top, -24)
                .ignoresSafeArea(edges: .bottom)
                .allowsHitTesting(false)
        }
    }

    private func finish(_ pool: Pool?) {
        let rec = model.recorder
        rec.pause()
        guard let pool else {
            model.saveWalk()
            walkDone = true
            return
        }
        guard rec.meters >= Double(pool.goal) else {
            shortAlert = true
            return
        }
        busy = true
        error = nil
        Task {
            do { result = try await model.submitRecording(for: pool) } catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}

extension ProofResult: Identifiable {
    var id: String { txHash ?? reason ?? "result" }
}

private struct ProofSheet: View {
    let result: ProofResult
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Display(result.accepted ? "Proof\naccepted." : "Proof\nrejected.", size: 64)
            Text(result.accepted
                 ? "Payout after 23:59 UTC."
                 : ServerMessages.text(for: result.reason ?? ""))
                .font(.body(16))
            if let tx = result.txHash, let url = URL(string: "\(Config.explorerURL)/tx/\(tx)") {
                Link("View on explorer", destination: url).font(.caps(13)).underline().foregroundStyle(Color.ink)
            }
            Spacer()
            Button("Done") { dismiss() }.buttonStyle(SlantButtonStyle())
        }
        .padding(24)
        .brandSheet()
    }
}

/// The end of a walk outside a distance pool: what it added up to, and the step proof once the goal is met.
private struct WalkSummary: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var proving: Pool?

    var body: some View {
        let rec = model.recorder
        let stepPool = model.stepEntry?.pool
        VStack(alignment: .leading, spacing: 16) {
            Display("Walk\ndone.", size: 64, rise: true)
            HStack {
                Stat(value: String(format: "%.2f", rec.distance / 1000), label: "Km")
                Stat(value: clock(rec.elapsed(), hours: false), label: "Time")
                Stat(value: rec.steps.formatted(), label: "Steps")
            }
            Caps("Saved to your activities", size: 11).foregroundStyle(.secondary)
            if let stepPool {
                let steps = model.steps ?? 0
                Caps("\(stepPool.name) · \(steps.formatted()) / \(stepPool.goal.formatted()) steps today", size: 11)
                    .foregroundStyle(.secondary)
                Spacer()
                if steps >= stepPool.goal {
                    Button(model.provingSteps ? "Proving…" : "Prove steps") { proving = stepPool }
                        .buttonStyle(SlantButtonStyle(background: .signal, foreground: .white))
                }
            } else {
                Spacer()
            }
            Button("Done") { dismiss() }.buttonStyle(SlantButtonStyle())
        }
        .padding(24)
        .task { await model.refreshSteps() }
        .fullScreenCover(item: $proving) { ProveSheet(pool: $0) }
        .brandSheet([.large])
    }
}

private struct Stat: View {
    let value: String
    let label: String
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Display(value, size: 38).monospacedDigit()
            Caps(label, size: 11).foregroundStyle(Color.mutedDark)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

func clock(_ seconds: Double, hours: Bool) -> String {
    let s = max(0, Int(seconds))
    return hours || s >= 3600
        ? String(format: "%02d:%02d:%02d", s / 3600, s % 3600 / 60, s % 60)
        : String(format: "%d:%02d", s / 60, s % 60)
}

private struct ControlLabel: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text.uppercased())
            .font(.display(26))
            .frame(maxWidth: .infinity)
            .padding(.vertical, 4)
    }
}

/// The runner on the map: a dot with a ring that keeps pinging outward.
private struct PingDot: View {
    @State private var ping = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            Circle()
                .fill(Color.signal.opacity(0.35))
                .frame(width: 16, height: 16)
                .scaleEffect(ping ? 2.6 : 1)
                .opacity(ping ? 0 : 1)
            Circle().fill(Color.signal).frame(width: 16, height: 16)
        }
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.easeOut(duration: 1.6).repeatForever(autoreverses: false)) { ping = true }
        }
    }
}
