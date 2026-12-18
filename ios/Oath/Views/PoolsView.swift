import SwiftUI

struct PoolsView: View {
    @Environment(AppModel.self) private var model
    /// Open and upcoming pools, one group per asset like the web app: XLM first, soonest and smallest first.
    private var groups: [(asset: Asset, pools: [Pool])] {
        let open = model.pools.filter { $0.status == .open || $0.status == .upcoming }
        return Asset.allCases
            .map { asset in (asset, open.filter { $0.asset == asset }.sorted { ($0.closesAt, $0.goal) < ($1.closesAt, $1.goal) }) }
            .filter { !$0.pools.isEmpty }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Display("Today's pools", size: 54)
                if groups.isEmpty {
                    Text("No open pools.").foregroundStyle(.secondary)
                }
                ForEach(Array(groups.enumerated()), id: \.element.asset) { section, group in
                    AssetHead(asset: group.asset, pools: group.pools)
                        .padding(.top, section == 0 ? 0 : 18)
                    ForEach(Array(group.pools.enumerated()), id: \.element.id) { index, pool in
                        NavigationLink(value: pool) { PoolCard(pool: pool, entry: model.entry(for: pool), committed: model.isIn(pool)) }
                            .rise(min(Double(section * 4 + index) * 0.06, 0.4))
                            .buttonStyle(.plain)
                    }
                }
            }
            .padding(20)
        }
        .background(Color.surface)
        .navigationDestination(for: Pool.self) { PoolDetailView(pool: $0) }
        .refreshable { await model.refresh() }
    }
}

/// A group's heading: the asset's mark and name, and what its pools hold.
private struct AssetHead: View {
    let asset: Asset
    let pools: [Pool]

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 10) {
                AssetIcon(asset: asset, size: 26)
                Display("\(asset.rawValue) pools", size: 30)
            }
            let entrants = pools.reduce(0) { $0 + $1.committed }
            let pot = pools.reduce(Decimal(0)) { $0 + Amount.decimal($1.pot) }
            Mono("\(pools.count) pools · \(entrants) in · \(Amount.short(pot)) \(asset.rawValue) in pots", size: 11)
                .foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
    }
}

/// One pool: the goal once on the badge, and the stake as the card's headline.
private struct PoolCard: View {
    let pool: Pool
    let entry: Entry?
    let committed: Bool

    private var tomorrow: Bool {
        pool.closesAt / 86_400 > Int(Date().timeIntervalSince1970) / 86_400
    }

    var body: some View {
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                Spacer()
                Display(pool.badge, size: 56)
                Mono(pool.isSteps ? "Steps" : "Km", size: 11)
            }
            .foregroundStyle(committed ? Color.white : Color.paper)
            .padding(14)
            .frame(width: 124, alignment: .leading)
            .frame(maxHeight: .infinity)
            .background(committed ? Color.signal : Color.ink)
            .clipShape(SlantRight())

            VStack(alignment: .leading, spacing: 2) {
                HStack {
                    Mono(tomorrow ? "Stake · tomorrow" : "Stake", size: 10).foregroundStyle(.secondary)
                    Spacer()
                    if committed {
                        Mono(entry?.state == .finished || entry?.state == .paid ? "Finished" : "You're in", size: 10)
                            .foregroundStyle(Color.paper)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 4)
                            .background(Color.ink, in: Slant(inset: 5))
                    }
                }
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Display(Amount.short(pool.stake), size: 48)
                    Display(pool.asset.rawValue, size: 22)
                }
                Mono("\(pool.committed) in · pot \(Amount.short(pool.pot)) \(pool.asset.rawValue)", size: 10)
                    .foregroundStyle(.secondary)
            }
            .padding(.leading, 4)
            .padding(14)
        }
        .frame(height: 120)
        .overlay(Rectangle().stroke(Color.ink, lineWidth: 2))
        .accessibilityElement(children: .combine)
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
    /// The stake, plus one XLM kept back for network fees.
    private var enough: Bool {
        guard let balances = model.balances, let held = balances.of(pool.asset) else { return false }
        return held >= pool.stakeAmount + (pool.asset == .XLM ? 1 : 0) && balances.xlm >= 1
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                ZStack(alignment: .topLeading) {
                    Color.slab
                    Topo(seed: 2)
                    VStack(alignment: .leading, spacing: 12) {
                        HStack {
                            BackChip(dark: true) { dismiss() }
                            Spacer()
                            Mono("Closes 23:59")
                        }
                        Display("\(pool.badge)\n\(pool.name.replacingOccurrences(of: pool.badge, with: "").trimmingCharacters(in: .whitespaces))", size: 70, rise: true)
                            .padding(.top, 8)
                        Mono("\(pool.committed) in · pot \(Amount.short(pool.pot)) \(pool.asset.rawValue)")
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
                            Display(pool.stakeText, size: 54)
                        }
                        Spacer()
                        VStack(alignment: .trailing, spacing: 2) {
                            Mono("Balance", size: 11)
                            Mono(model.balances?.of(pool.asset).map { "\(Amount.format($0)) \(pool.asset.rawValue)" } ?? "—").bold()
                        }
                    }
                    HStack(spacing: 10) {
                        OutcomeCard(
                            label: pool.goalText,
                            title: "Stake\nback",
                            text: "Plus a share of missed stakes.",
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
                    if let error { Text(error).font(.body(13)).foregroundStyle(Color.signal) }
                }
                .padding(24)
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { commitBar }
        .ignoresSafeArea(edges: .top)
        .toolbar(.hidden, for: .navigationBar)
        // Full-bleed dark header: the status bar would sit unreadable on it in light mode.
        .statusBarHidden()
        .onAppear { model.tabBarHidden = true }
        .onDisappear { model.tabBarHidden = false }
        .animation(.spring(duration: 0.5, bounce: 0.35), value: model.isIn(pool))
        .sensoryFeedback(.success, trigger: model.isIn(pool)) { was, now in !was && now }
        .background(Color.surface)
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
            } else if let other = model.otherPoolSameDay(as: pool) {
                Text("IN \(other.name.uppercased()) · \(other.asset.rawValue) TODAY").font(.display(22))
                    .frame(maxWidth: .infinity, minHeight: 64)
                    .background(Color.paper2, in: Slant(inset: 16))
            } else if !model.linked {
                Text("SETTING UP THIS IPHONE").font(.display(22)).frame(maxWidth: .infinity, minHeight: 64)
                    .background(Color.paper2, in: Slant(inset: 16))
            } else {
                Button(busy ? "Committing…" : "Commit \(pool.stakeText)") { commit() }
                    .buttonStyle(SlantButtonStyle())
                    .disabled(busy || !enough)
                    .opacity(enough ? 1 : 0.4)
            }
            Mono(!model.linked && !model.isIn(pool) && pool.status == .open
                 ? (model.linkError.map { "\($0) Try again in Wallet." } ?? "Registering this iPhone with your account")
                 : model.otherPoolSameDay(as: pool) != nil && !model.isIn(pool)
                 ? "One pool a day"
                 : !enough && !model.isIn(pool) && pool.status == .open && model.linked
                 ? (model.balances != nil && model.balances?.of(pool.asset) == nil
                    ? "Add USDC in Wallet first"
                    : "Not enough \(pool.asset.rawValue)")
                 : "Locked until settlement · no way out", size: 10)
                .foregroundStyle(.secondary)
        }
        .padding(.horizontal, 24)
        .padding(.top, 14)
        .padding(.bottom, 4)
        .background(alignment: .top) {
            LinearGradient(colors: [Color.surface.opacity(0), Color.surface], startPoint: .top, endPoint: .center)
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
            Text(text)
                .font(.body(15, .semibold))
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(14)
        .frame(maxWidth: .infinity, minHeight: 168, alignment: .topLeading)
        .foregroundStyle(dark ? Color.paper : Color.ink)
        .background {
            if dark {
                Color.ink
            } else {
                Hatch().background(Color.surface)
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
