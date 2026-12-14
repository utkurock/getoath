import SwiftUI

struct TodayView: View {
    @Environment(AppModel.self) private var model
    @Binding var tab: Tab

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack {
                    Display("Oath", size: 34)
                    Spacer()
                    Mono(model.balance.map { "\(XLM.format($0)) XLM" } ?? "—", size: 14)
                        .bold()
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .overlay(Rectangle().stroke(Color.ink, lineWidth: 2))
                }

                if let entry = model.activeEntry {
                    OathCard(entry: entry, tab: $tab)
                } else {
                    EmptyOath(tab: $tab)
                }

                if let settled = model.lastSettled {
                    ResultSummary(entry: settled)
                }

                WeekStrip(entries: model.entries)

                if let entry = model.activeEntry {
                    Text("\(entry.pool.finished) of \(entry.pool.committed) have finished. Miss 23:59 UTC and your \(XLM.short(entry.pool.stake)) XLM is split between them.")
                        .font(.system(size: 16))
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
    @Binding var tab: Tab
    @State private var steps = 0
    @State private var busy = false
    @State private var message: String?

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
                Mono("Today's oath · \(pool.name)").foregroundStyle(Color.mutedDark)
                Spacer()
                HStack(spacing: 6) {
                    Rectangle().fill(Color.signal).frame(width: 12, height: 9).clipShape(Slant(inset: 3))
                    Mono(done ? "Kept" : "Live")
                }
                .foregroundStyle(Color.signal)
            }

            ZStack {
                TrackProgress(progress: value / Double(pool.goal))
                VStack(spacing: 2) {
                    Display(pool.isSteps ? Int(value).formatted() : String(format: "%.2f", value / 1000), size: 72)
                    Mono(pool.isSteps ? "steps of \(pool.goal.formatted())" : "km of \(String(format: "%.2f", Double(pool.goal) / 1000))")
                }
            }
            .frame(height: 190)

            HStack(alignment: .top) {
                VStack(alignment: .leading) {
                    Countdown(until: pool.closesAt)
                    Mono("Left today").foregroundStyle(Color.mutedDark)
                }
                Spacer()
                VStack(alignment: .leading) {
                    Display("\(XLM.short(pool.stake)) XLM", size: 40)
                    Mono(done ? "Coming back" : "At risk").foregroundStyle(Color.mutedDark)
                }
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
            if let message { Text(message).font(.footnote) }
        }
        .foregroundStyle(.white)
        .padding(20)
        .padding(.bottom, 24)
        .background(Color.ink, in: SlantBottom(drop: 24))
        .task(id: pool.id) {
            guard pool.isSteps, !done else { return }
            let dayStart = pool.closesAt - pool.closesAt % 86_400
            let since = max(dayStart, entry.committedAt ?? dayStart)
            steps = await Health.shared.steps(since: Date(timeIntervalSince1970: TimeInterval(since)))
            await model.postProgress(pool: pool, meters: 0, steps: steps)
        }
    }

    private func proveSteps() {
        busy = true
        Task {
            do {
                let result = try await model.submitSteps(for: pool)
                message = result.accepted ? "Oath kept. Settles after 23:59 UTC." : ServerMessages.text(for: result.reason ?? "")
            } catch {
                message = error.localizedDescription
            }
            busy = false
        }
    }
}

private struct EmptyOath: View {
    @Binding var tab: Tab
    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.ink
            Topo(seed: 6)
            VStack(alignment: .leading, spacing: 14) {
                Mono("Today's oath").foregroundStyle(Color.mutedDark)
                Display("Nothing on\nthe line.", size: 56)
                Text("Pick a pool, stake XLM, and move before 23:59 UTC.")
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

struct WeekStrip: View {
    let entries: [Entry]
    private let labels = ["S", "M", "T", "W", "T", "F", "S"]

    var body: some View {
        let now = Int(Date().timeIntervalSince1970)
        let today = now - now % 86_400
        let days = (0..<7).map { today - (6 - $0) * 86_400 }
        let mine = { (day: Int) in entries.filter { $0.pool.closesAt >= day && $0.pool.closesAt < day + 86_400 } }
        let kept = entries.filter { $0.result == .kept }.count
        let burned = entries.filter { $0.result == .burned }.count

        VStack(spacing: 10) {
            HStack {
                Mono("This week")
                Spacer()
                Mono("\(kept) kept · \(burned) burned")
            }
            HStack(spacing: 6) {
                ForEach(days, id: \.self) { day in
                    let list = mine(day)
                    VStack(spacing: 6) {
                        cell(list)
                            .frame(height: 48)
                        Mono(labels[Calendar(identifier: .gregorian).component(.weekday, from: Date(timeIntervalSince1970: TimeInterval(day))) - 1], size: 11)
                    }
                }
            }
        }
    }

    @ViewBuilder private func cell(_ list: [Entry]) -> some View {
        if list.contains(where: { $0.result == .burned }) {
            Slant(inset: 8).stroke(Color.ink, lineWidth: 2)
                .background(Slant(inset: 8).fill(Color.white))
                .overlay(Image(systemName: "xmark").foregroundStyle(Color.ink))
        } else if list.contains(where: { $0.result == .pending }) {
            Slant(inset: 8).fill(Color.signal).overlay(Slant(inset: 8).stroke(Color.ink, lineWidth: 2))
        } else if !list.isEmpty {
            Slant(inset: 8).fill(Color.ink)
        } else {
            Slant(inset: 8).stroke(Color.line, lineWidth: 2)
        }
    }
}
