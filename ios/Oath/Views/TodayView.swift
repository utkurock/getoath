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
                    Mono(model.balances.map { "\(Amount.format($0.xlm)) XLM" } ?? "—", size: 14)
                        .contentTransition(.numericText())
                        .animation(.snappy, value: model.balances)
                        .bold()
                        .glassChip()
                }

                if let entry = model.activeEntry {
                    OathCard(entry: entry, tab: $tab)
                } else {
                    EmptyOath(tab: $tab)
                }

                if let entry = model.activeEntry {
                    PoolPulse(entry: entry).rise(0.2)
                }

                if let settled = model.lastSettled {
                    ResultSummary(entry: settled)
                }

                UpNext(tab: $tab).rise(0.3)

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
    @State private var busy = false
    @State private var message: String?
    @State private var shownProgress = 0.0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var pool: Pool { entry.pool }
    private var done: Bool { entry.state != .committed }

    private var value: Double {
        if done { return Double(pool.goal) }
        if pool.isSteps { return Double(model.steps ?? 0) }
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
                    if pool.isSteps && !done {
                        // Steps count from the commit, so say when that was.
                        Mono("since you committed · \(model.stepsStart.formatted(date: .omitted, time: .shortened))", size: 10)
                            .foregroundStyle(Color.mutedDark)
                    }
                }
            }
            .frame(height: 190)

            VStack(alignment: .leading, spacing: 2) {
                Countdown(until: pool.closesAt)
                Mono(done ? "Left · stake coming back" : "Left · \(pool.stakeText) at risk")
                    .foregroundStyle(Color.mutedDark)
            }

            if !done {
                if pool.isSteps {
                    Button(busy ? "Checking…" : "Prove steps") { proveSteps() }
                        .buttonStyle(SlantButtonStyle(background: .white, foreground: .night))
                        .disabled(busy || (model.steps ?? 0) < pool.goal)
                    if model.steps == 0 { NoStepsHint().foregroundStyle(Color.mutedDark) }
                } else {
                    Button(model.recorder.startedAt == nil ? "Start run" : "Resume run") { tab = .run }
                        .buttonStyle(SlantButtonStyle(background: .white, foreground: .night))
                }
            }
            if let message { Text(message).font(.body(13)) }
        }
        .foregroundStyle(.white)
        .padding(20)
        .padding(.bottom, 24)
        .background(Color.slab, in: SlantBottom(drop: 24))
        .onAppear { animateProgress() }
        .onChange(of: value) { animateProgress() }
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
    @Environment(AppModel.self) private var model
    @Binding var tab: AppTab
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.slab
            Topo(seed: 6)
            VStack(alignment: .leading, spacing: 14) {
                Mono("Today's oath").foregroundStyle(Color.mutedDark)
                Display("Nothing on\nthe line.", size: 56, rise: true)
                if let steps = model.steps {
                    VStack(alignment: .leading, spacing: 2) {
                        Display(steps.formatted(), size: 44)
                            .contentTransition(.numericText(value: Double(steps)))
                            .animation(.snappy, value: steps)
                        Mono("Steps since 00:00 UTC", size: 11).foregroundStyle(Color.mutedDark)
                    }
                    if steps == 0 { NoStepsHint().foregroundStyle(Color.mutedDark) }
                }
                Button("See today's pools") { tab = .pools }
                    .buttonStyle(SlantButtonStyle(background: .white, foreground: .night))
            }
            .foregroundStyle(.white)
            .padding(20)
            .padding(.bottom, 24)
        }
        .clipShape(SlantBottom(drop: 24))
    }
}

/// Apple Health hides a denied read as zero steps, so say where to allow it.
private struct NoStepsHint: View {
    var body: some View {
        Text("No steps from Apple Health? Allow it in Settings → Privacy & Security → Health → OATH.")
            .font(.body(13))
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// The pool at a glance: one cell per entrant, filled when they finished, and what finishing pays now.
private struct PoolPulse: View {
    let entry: Entry
    private var pool: Pool { entry.pool }
    private let shown = 96

    /// Share of missed stakes if the day ended now and you had finished.
    private var share: Decimal {
        let finishers = pool.finished + (entry.state == .committed ? 1 : 0)
        let missed = max(pool.committed - finishers, 0)
        guard finishers > 0 else { return 0 }
        let burned = pool.stakeAmount * Decimal(missed)
        let afterFee = burned - burned * Decimal(pool.feeBps) / 10_000
        return (afterFee / Decimal(finishers)).rounded(2)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Display("\(pool.finished)/\(pool.committed)", size: 40)
                    Mono("Finished", size: 11).foregroundStyle(.secondary)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 2) {
                    Display("+\(Amount.format(share))", size: 40).foregroundStyle(Color.signal)
                    Mono(entry.state == .committed ? "If you finish" : "Your share", size: 11).foregroundStyle(.secondary)
                }
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 16), spacing: 4) {
                ForEach(0..<min(pool.committed, shown), id: \.self) { i in
                    let done = i < pool.finished
                    Slant(inset: 2.5)
                        .fill(done ? Color.ink : Color.clear)
                        .overlay(Slant(inset: 2.5).stroke(Color.ink, lineWidth: 1.2))
                        .frame(height: 9)
                }
            }
            if pool.committed > shown {
                Mono("+\(pool.committed - shown) more", size: 10).foregroundStyle(.secondary)
            }
        }
    }
}

/// Other open pools, swiped sideways. A tap opens the pool.
private struct UpNext: View {
    @Environment(AppModel.self) private var model
    @Binding var tab: AppTab

    private var pools: [Pool] {
        model.pools.filter { ($0.status == .open || $0.status == .upcoming) && !model.isIn($0) }
    }

    var body: some View {
        if !pools.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                Mono("Up next", size: 11).foregroundStyle(.secondary)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 10) {
                        ForEach(pools) { pool in
                            Button {
                                model.poolPath = [pool]
                                tab = .pools
                            } label: {
                                card(pool)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(.horizontal, 20)
                }
                .padding(.horizontal, -20)
                .scrollClipDisabled()
            }
        }
    }

    private func card(_ pool: Pool) -> some View {
        let tomorrow = pool.closesAt / 86_400 > Int(Date().timeIntervalSince1970) / 86_400
        return VStack(alignment: .leading, spacing: 6) {
            Display(pool.badge, size: 38)
            Text(pool.name.replacingOccurrences(of: pool.badge, with: "").trimmingCharacters(in: .whitespaces).uppercased())
                .font(.display(18))
            Spacer(minLength: 0)
            HStack {
                Mono(pool.stakeText, size: 11)
                Spacer()
                if tomorrow { Mono("Tmrw", size: 10).foregroundStyle(.secondary) }
            }
        }
        .padding(14)
        .frame(width: 140, height: 140, alignment: .topLeading)
        .background(Color.surface)
        .overlay(Rectangle().stroke(Color.ink, lineWidth: 2))
    }
}
