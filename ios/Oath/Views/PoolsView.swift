import SwiftUI

struct PoolsView: View {
    @Environment(AppModel.self) private var model
    @State private var filter = "all"
    private let filters = ["all", "run", "walk", "steps"]

    private var pools: [Pool] {
        model.pools.filter { $0.status == .open || $0.status == .upcoming }.filter {
            switch filter {
            case "run": return $0.kind == .run || $0.kind == .run_walk
            case "walk": return $0.kind == .walk || $0.kind == .run_walk
            case "steps": return $0.kind == .steps
            default: return true
            }
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Display("Today's pools", size: 54)
                HStack(spacing: 8) {
                    ForEach(filters, id: \.self) { f in
                        Button { filter = f } label: {
                            Text(f.uppercased())
                                .font(.display(18))
                                .padding(.horizontal, 18)
                                .padding(.vertical, 10)
                                .foregroundStyle(filter == f ? Color.white : Color.ink)
                                .liquidGlass(in: Slant(inset: 8), tint: filter == f ? .ink : nil, interactive: true)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .glassGroup()
                if pools.isEmpty {
                    Text("No open pools.").foregroundStyle(.secondary)
                }
                ForEach(Array(pools.enumerated()), id: \.element.id) { index, pool in
                    NavigationLink(value: pool) { PoolCard(pool: pool, entry: model.entry(for: pool), committed: model.isIn(pool)) }
                        .rise(min(Double(index) * 0.06, 0.4))
                        .buttonStyle(.plain)
                }
            }
            .padding(20)
        }
        .background(Color.white)
        .animation(.snappy, value: filter)
        .navigationDestination(for: Pool.self) { PoolDetailView(pool: $0) }
        .refreshable { await model.refresh() }
    }
}

private struct PoolCard: View {
    let pool: Pool
    let entry: Entry?
    let committed: Bool

    private var day: String {
        let now = Int(Date().timeIntervalSince1970)
        return pool.closesAt / 86_400 > now / 86_400 ? "Tomorrow" : "Today"
    }

    var body: some View {
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 4) {
                Spacer()
                Display(pool.badge, size: 56)
                Mono(pool.kindLabel, size: 11)
            }
            .foregroundStyle(.white)
            .padding(14)
            .frame(width: 140, alignment: .leading)
            .frame(maxHeight: .infinity)
            .background(committed ? Color.signal : Color.ink)
            .clipShape(SlantRight())

            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Display(pool.name, size: 26)
                    Spacer()
                    Mono("\(XLM.short(pool.stake)) XLM", size: 13).bold()
                }
                if day == "Tomorrow" {
                    Mono(day, size: 11).foregroundStyle(.secondary)
                }
                if committed {
                    Mono(entry?.state == .finished || entry?.state == .paid ? "Finished" : "You're in", size: 11)
                        .foregroundStyle(.white)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(Color.ink, in: Slant(inset: 6))
                }
            }
            .padding(14)
        }
        .frame(height: 112)
        .overlay(Rectangle().stroke(Color.ink, lineWidth: 2))
    }
}

/// Rectangle with a slanted right edge, for the pool badge.
private struct SlantRight: Shape {
    func path(in rect: CGRect) -> Path {
        Path { p in
            p.move(to: .zero)
            p.addLine(to: CGPoint(x: rect.maxX, y: 0))
            p.addLine(to: CGPoint(x: rect.maxX - 30, y: rect.maxY))
            p.addLine(to: CGPoint(x: 0, y: rect.maxY))
            p.closeSubpath()
        }
    }
}

struct PoolDetailView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let initial: Pool

    init(pool: Pool) { initial = pool }

    private var pool: Pool { model.current(initial) }
    @State private var busy = false
    @State private var error: String?

    private var entry: Entry? { model.entry(for: pool) }
    private var enough: Bool { (model.balance ?? 0) >= pool.stakeXLM + 1 }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                ZStack(alignment: .topLeading) {
                    Color.ink
                    Topo(seed: 2)
                    VStack(alignment: .leading, spacing: 12) {
                        HStack {
                            Button { dismiss() } label: {
                                Image(systemName: "arrow.left")
                                    .font(.system(size: 17, weight: .bold))
                                    .foregroundStyle(.white)
                                    .glassChip(dark: true)
                            }
                                .accessibilityLabel("Back")
                            Spacer()
                            Mono("\(pool.kindLabel) · closes 23:59")
                        }
                        Display("\(pool.badge)\n\(pool.name.replacingOccurrences(of: pool.badge, with: "").trimmingCharacters(in: .whitespaces))", size: 70, rise: true)
                            .padding(.top, 8)
                        Mono("\(pool.committed) in · pot \(XLM.short(pool.pot)) XLM")
                    }
                    .foregroundStyle(.white)
                    .padding(24)
                    .padding(.top, 50)
                    .padding(.bottom, 36)
                }
                .clipShape(SlantBottom(drop: 50))

                VStack(alignment: .leading, spacing: 16) {
                    HStack(alignment: .bottom) {
                        VStack(alignment: .leading, spacing: 2) {
                            Mono("Your stake", size: 11)
                            Display("\(XLM.short(pool.stake)) XLM", size: 54)
                        }
                        Spacer()
                        VStack(alignment: .trailing, spacing: 2) {
                            Mono("Balance", size: 11)
                            Mono(model.balance.map { "\(XLM.format($0)) XLM" } ?? "—").bold()
                        }
                    }
                    HStack(spacing: 10) {
                        OutcomeCard(
                            label: pool.goalText,
                            title: "Stake\nback",
                            text: shareNow > 0 ? "Plus a share. Now +\(XLM.format(shareNow)) XLM." : "Plus a share of missed stakes.",
                            dark: true
                        )
                        .rise(0.2)
                        OutcomeCard(
                            label: "Miss 23:59",
                            title: "Stake\nburns",
                            text: "Split between everyone who finished.",
                            dark: false
                        )
                        .rise(0.3)
                    }
                    Mono("Verified by this phone · fee \(pool.feeBps / 100)%", size: 10).foregroundStyle(.secondary)
                    if let error { Text(error).font(.inter(13)).foregroundStyle(Color.signal) }
                }
                .padding(24)
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { commitBar }
        .ignoresSafeArea(edges: .top)
        .toolbar(.hidden, for: .navigationBar)
        .onAppear { model.tabBarHidden = true }
        .onDisappear { model.tabBarHidden = false }
        .animation(.spring(duration: 0.5, bounce: 0.35), value: model.isIn(pool))
        .sensoryFeedback(.success, trigger: model.isIn(pool)) { was, now in !was && now }
        .background(Color.white)
    }

    /// Share of missed stakes you would get if the day ended now with you finished.
    private var shareNow: Decimal {
        let inPool = model.isIn(pool)
        let finishers = pool.finished + 1
        let missed = max(pool.committed + (inPool ? 0 : 1) - finishers, 0)
        let burned = pool.stakeXLM * Decimal(missed)
        let afterFee = burned - burned * Decimal(pool.feeBps) / 10_000
        return (afterFee / Decimal(finishers)).rounded(2)
    }

    private var commitBar: some View {
        VStack(spacing: 10) {
            if model.isIn(pool) {
                Label("You're in", systemImage: "checkmark.seal.fill")
                    .font(.display(26))
                    .frame(maxWidth: .infinity, minHeight: 64)
                    .foregroundStyle(Color.white)
                    .background(Color.signal, in: Slant(inset: 16))
                    .symbolEffect(.bounce, value: model.isIn(pool))
                    .transition(.scale(scale: 0.9).combined(with: .opacity))
            } else if pool.status != .open {
                Text("CLOSED").font(.display(26)).frame(maxWidth: .infinity, minHeight: 64)
                    .background(Color.paper2, in: Slant(inset: 16))
            } else if !model.linked {
                Text("LINK THIS PHONE FIRST").font(.display(22)).frame(maxWidth: .infinity, minHeight: 64)
                    .background(Color.paper2, in: Slant(inset: 16))
            } else {
                Button(busy ? "Committing…" : "Commit \(XLM.short(pool.stake)) XLM") { commit() }
                    .buttonStyle(SlantButtonStyle())
                    .disabled(busy || !enough)
                    .opacity(enough ? 1 : 0.4)
            }
            Text(!enough && !model.isIn(pool) && pool.status == .open && model.linked
                 ? "Not enough XLM."
                 : "Locked until settlement. No way out once you commit.")
                .font(.inter(13))
                .foregroundStyle(.secondary)
        }
        .padding(.horizontal, 24)
        .padding(.top, 14)
        .padding(.bottom, 4)
        .background(alignment: .top) {
            LinearGradient(colors: [.white.opacity(0), .white], startPoint: .top, endPoint: .center)
                .padding(.top, -24)
                .ignoresSafeArea(edges: .bottom)
        }
    }

    private func commit() {
        busy = true
        error = nil
        Task {
            do { try await model.commit(to: pool) } catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}

/// One of the two ways the day ends. The burn side is hatched, like the reference.
private struct OutcomeCard: View {
    let label: String
    let title: String
    let text: String
    let dark: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Mono(label, size: 10)
            Display(title, size: 38)
            Spacer(minLength: 0)
            Text(text).font(.inter(14)).fixedSize(horizontal: false, vertical: true)
        }
        .padding(14)
        .frame(maxWidth: .infinity, minHeight: 168, alignment: .topLeading)
        .foregroundStyle(dark ? Color.white : Color.ink)
        .background {
            if dark {
                Color.ink
            } else {
                Hatch().background(Color.white)
            }
        }
        .overlay(Rectangle().stroke(Color.ink, lineWidth: dark ? 0 : 2))
    }
}

/// Thin diagonal lines.
private struct Hatch: View {
    var body: some View {
        Canvas { ctx, size in
            var path = Path()
            let step: CGFloat = 9
            var x = -size.height
            while x < size.width {
                path.move(to: CGPoint(x: x, y: size.height))
                path.addLine(to: CGPoint(x: x + size.height * 0.7, y: 0))
                x += step
            }
            ctx.stroke(path, with: .color(Color.ink.opacity(0.14)), lineWidth: 1)
        }
        .accessibilityHidden(true)
    }
}
