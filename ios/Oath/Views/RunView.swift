import Charts
import MapKit
import SwiftUI

struct RunView: View {
    @Environment(AppModel.self) private var model
    @State private var result: ProofResult?
    @State private var busy = false
    @State private var error: String?
    @State private var shortAlert = false

    private var pool: Pool? {
        model.activeEntry.flatMap { $0.state == .committed && !$0.pool.isSteps ? $0.pool : nil }
    }

    var body: some View {
        Group {
            if let pool {
                recording(pool)
            } else {
                VStack(alignment: .leading, spacing: 16) {
                    Spacer()
                    Display("No run\non the line.", size: 64)
                    Text("Commit to a run or walk pool first. Step pools are proven from Apple Health on the Today screen.")
                    Spacer()
                }
                .padding(24)
                .frame(maxWidth: .infinity, alignment: .leading)
                .foregroundStyle(.white)
                .background(Color.ink)
            }
        }
    }

    private func recording(_ pool: Pool) -> some View {
        let rec = model.recorder
        let goal = Double(pool.goal)
        let avgPace = rec.meters > 50 ? rec.movingSeconds / rec.meters * 1000 : 0

        return ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack {
                    HStack(spacing: 6) {
                        Rectangle().fill(Color.signal).frame(width: 12, height: 9).clipShape(Slant(inset: 3))
                        Mono("\(pool.name) · \(rec.state == .recording ? "Recording" : rec.state == .paused ? "Paused" : "Ready")")
                    }
                    Spacer()
                    Mono(rec.gpsLocked ? "GPS locked" : "Finding GPS").foregroundStyle(Color.mutedDark)
                }
                .padding(.horizontal, 20)

                Map {
                    if rec.route.count > 1 {
                        MapPolyline(coordinates: rec.route).stroke(.white, lineWidth: 4)
                    }
                    if let last = rec.route.last {
                        Annotation("", coordinate: last) {
                            Circle().fill(Color.signal).frame(width: 16, height: 16)
                        }
                    }
                    UserAnnotation()
                }
                .mapStyle(.standard(emphasis: .muted, pointsOfInterest: .excludingAll))
                .environment(\.colorScheme, .dark)
                .frame(height: 230)
                .allowsHitTesting(false)

                HStack(alignment: .lastTextBaseline) {
                    Display(String(format: "%.2f", rec.meters / 1000), size: 110).monospacedDigit()
                    Spacer()
                    Mono("km\nof \(String(format: "%.2f", goal / 1000))").multilineTextAlignment(.trailing)
                }
                .padding(.horizontal, 20)

                if rec.paces.count > 1 {
                    VStack(alignment: .leading, spacing: 6) {
                        HStack { Mono("Pace per km"); Spacer(); Mono("min / km") }.foregroundStyle(Color.mutedDark)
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
                    Stat(value: clock(rec.movingSeconds, hours: false), label: "Time")
                    Stat(value: avgPace > 0 ? clock(avgPace, hours: false) : "--:--", label: "Avg pace")
                    Stat(value: String(format: "%.2f", max(goal - rec.meters, 0) / 1000), label: "Km to go")
                }
                .padding(.horizontal, 20)

                HStack {
                    Mono("\(XLM.short(pool.stake)) XLM at risk")
                    Spacer()
                    TimelineView(.periodic(from: .now, by: 1)) { ctx in
                        Mono("\(clock(Double(pool.closesAt) - ctx.date.timeIntervalSince1970, hours: true)) left").foregroundStyle(Color.signal)
                    }
                }
                .padding(.horizontal, 20)
                .padding(.top, 8)

                HStack(spacing: 12) {
                    if rec.state == .recording {
                        Button("Pause") { rec.pause() }.buttonStyle(SlantButtonStyle(background: .white, foreground: .ink))
                    } else {
                        Button(rec.startedAt == nil ? "Start" : "Resume") { rec.start() }
                            .buttonStyle(SlantButtonStyle(background: .white, foreground: .ink))
                    }
                    Button(busy ? "Sending…" : "Finish") { finish(pool) }
                        .buttonStyle(SlantButtonStyle(background: Color(white: 0.17), foreground: .white))
                        .disabled(rec.startedAt == nil || busy)
                }
                .padding(.horizontal, 20)

                if rec.authorizationDenied {
                    Text("Location is off for OATH. Turn it on in Settings to record.").font(.footnote).padding(.horizontal, 20)
                }
                if let error { Text(error).font(.footnote).foregroundStyle(Color.signal).padding(.horizontal, 20) }
            }
            .padding(.vertical, 20)
        }
        .foregroundStyle(.white)
        .background(Color.ink)
        .task(id: pool.id) {
            // Share live progress with the web app while recording.
            while !Task.isCancelled {
                if rec.state == .recording {
                    await model.postProgress(pool: pool, meters: rec.meters, steps: rec.steps)
                }
                try? await Task.sleep(for: .seconds(30))
            }
        }
        .alert("Not there yet", isPresented: $shortAlert) {
            Button("Keep going", role: .cancel) { rec.start() }
        } message: {
            Text("You need \(String(format: "%.2f", max(goal - rec.meters, 0) / 1000)) km more before 23:59 UTC.")
        }
        .sheet(item: $result) { ProofSheet(result: $0) }
    }

    private func finish(_ pool: Pool) {
        let rec = model.recorder
        rec.pause()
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
                 ? "Your finish is on-chain. The pool settles after 23:59 UTC and pays your stake plus your share."
                 : ServerMessages.text(for: result.reason ?? ""))
            if let tx = result.txHash, let url = URL(string: "\(Config.explorerURL)/tx/\(tx)") {
                Link("View on explorer", destination: url).font(.mono(13)).underline()
            }
            Spacer()
            Button("Done") { dismiss() }.buttonStyle(SlantButtonStyle())
        }
        .padding(24)
        .presentationDetents([.medium])
    }
}

private struct Stat: View {
    let value: String
    let label: String
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Display(value, size: 38).monospacedDigit()
            Mono(label, size: 11).foregroundStyle(Color.mutedDark)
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
