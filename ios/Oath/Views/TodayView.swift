import SwiftUI

struct TodayView: View {
    @Environment(AppModel.self) private var model
    @Binding var tab: AppTab

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack {
                    Display("Oath", size: 34)
                    Spacer()
                    Mono(model.balance.map { "\(XLM.format($0)) XLM" } ?? "—", size: 14)
                        .contentTransition(.numericText())
                        .animation(.snappy, value: model.balance)
                        .bold()
                        .padding(.horizontal, 16)
                        .padding(.vertical, 11)
                        .liquidGlass(in: Capsule(), interactive: true)
                }

                if let entry = model.activeEntry {
                    OathCard(entry: entry, tab: $tab)
                } else {
                    EmptyOath(tab: $tab)
                }

                if let settled = model.lastSettled {
                    ResultSummary(entry: settled)
                }

                let kept = model.entries.filter { $0.result == .kept }.count
                let burned = model.entries.filter { $0.result == .burned }.count
                if kept + burned > 0 {
                    Mono("\(kept) kept · \(burned) burned").foregroundStyle(.secondary)
                }

            }
            .padding(20)
        }
        .background(Color.paper)
        .refreshable { await model.refresh() }
    }
}

private struct Countdown: View {
    let until: Int
    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            let s = max(0, until - Int(context.date.timeIntervalSince1970))
            Text(String(format: "%02d:%02d:%02d", s / 3600, s % 3600 / 60, s % 60))
                .font(.display(40))
                .monospacedDigit()
        }
    }
}

private struct OathCard: View {
    @Environment(AppModel.self) private var model
    let entry: Entry
    @Binding var tab: AppTab
    @State private var steps = 0
    @State private var busy = false
    @State private var message: String?
    @State private var shownProgress = 0.0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var pool: Pool { entry.pool }
    private var done: Bool { entry.state != .committed }

    private var value: Double {
        if done { return Double(pool.goal) }
        if pool.isSteps { return Double(steps) }
        return model.recorder.startedAt != nil ? model.recorder.meters : 0
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            HStack {
                Mono(pool.name).foregroundStyle(Color.mutedDark)
                Spacer()
                HStack(spacing: 6) {
                    Rectangle().fill(Color.signal).frame(width: 12, height: 9).clipShape(Slant(inset: 3))
                        .blinking(model.recorder.state == .recording)
                    Mono(done ? "Kept" : model.recorder.state == .recording ? "Live" : "Ready")
                }
                .foregroundStyle(Color.signal)
            }

            ZStack {
                TrackProgress(progress: shownProgress)
                VStack(spacing: 2) {
                    Display(pool.isSteps ? Int(value).formatted() : String(format: "%.2f", value / 1000), size: 72)
                        .contentTransition(.numericText(value: value))
                        .animation(.snappy, value: value)
                    Mono(pool.isSteps ? "steps of \(pool.goal.formatted())" : "km of \(String(format: "%.2f", Double(pool.goal) / 1000))")
                }
            }
            .frame(height: 190)

            VStack(alignment: .leading, spacing: 2) {
                Countdown(until: pool.closesAt)
                Mono(done ? "Left · stake coming back" : "Left · \(XLM.short(pool.stake)) XLM at risk")
                    .foregroundStyle(Color.mutedDark)
            }

            if !done {
                if pool.isSteps {
                    Button(busy ? "Checking…" : "Prove steps") { proveSteps() }
                        .buttonStyle(SlantButtonStyle(background: .white, foreground: .ink))
                        .disabled(busy || steps < pool.goal)
                } else {
                    Button(model.recorder.startedAt == nil ? "Start run" : "Resume run") { tab = .run }
                        .buttonStyle(SlantButtonStyle(background: .white, foreground: .ink))
                }
            }
            if let message { Text(message).font(.inter(13)) }
        }
        .foregroundStyle(.white)
        .padding(20)
        .padding(.bottom, 24)
        .background(Color.ink, in: SlantBottom(drop: 24))
        .onAppear { animateProgress() }
        .onChange(of: value) { animateProgress() }
        .task(id: pool.id) {
            guard pool.isSteps, !done else { return }
            let dayStart = pool.closesAt - pool.closesAt % 86_400
            let since = max(dayStart, entry.committedAt ?? dayStart)
            steps = await Health.shared.steps(since: Date(timeIntervalSince1970: TimeInterval(since)))
            await model.postProgress(pool: pool, meters: 0, steps: steps)
        }
    }

    private func animateProgress() {
        let target = value / Double(pool.goal)
        if reduceMotion { shownProgress = target; return }
        withAnimation(.spring(duration: 1.4, bounce: 0.15).delay(0.15)) { shownProgress = target }
    }

    private func proveSteps() {
        busy = true
        Task {
            do {
                let result = try await model.submitSteps(for: pool)
                message = result.accepted ? "Oath kept." : ServerMessages.text(for: result.reason ?? "")
            } catch {
                message = error.localizedDescription
            }
            busy = false
        }
    }
}

private struct EmptyOath: View {
    @Binding var tab: AppTab
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.ink
            Topo(seed: 6)
            VStack(alignment: .leading, spacing: 14) {
                Mono("Today's oath").foregroundStyle(Color.mutedDark)
                Display("Nothing on\nthe line.", size: 56, rise: true)
                Button("See today's pools") { tab = .pools }
                    .buttonStyle(SlantButtonStyle(background: .white, foreground: .ink))
            }
            .foregroundStyle(.white)
            .padding(20)
            .padding(.bottom, 24)
        }
        .clipShape(SlantBottom(drop: 24))
    }
}
