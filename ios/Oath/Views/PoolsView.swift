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
                Mono("All close at 23:59 UTC")
                Display("Today's pools", size: 54)
                HStack(spacing: 8) {
                    ForEach(filters, id: \.self) { f in
                        Button { filter = f } label: {
                            Text(f.uppercased())
                                .font(.display(18))
                                .padding(.horizontal, 18)
                                .padding(.vertical, 10)
                                .foregroundStyle(filter == f ? Color.white : Color.ink)
                                .liquidGlass(in: Capsule(), tint: filter == f ? .ink : nil, interactive: true)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .glassGroup()
                if pools.isEmpty {
                    Text("No open pools right now. New pools open every day.").foregroundStyle(.secondary)
                }
                ForEach(pools) { pool in
                    NavigationLink(value: pool) { PoolCard(pool: pool, entry: model.entry(for: pool), committed: model.isIn(pool)) }
                        .buttonStyle(.plain)
                }
            }
            .padding(20)
        }
        .background(Color.white)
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
                Mono("\(day) · \(pool.committed) in · pot \(XLM.short(pool.pot)) XLM", size: 11).foregroundStyle(.secondary)
                if committed {
                    Mono(entry?.state == .finished || entry?.state == .paid ? "Finished" : "You're in", size: 11)
                        .foregroundStyle(.white)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                        .background(Color.ink, in: Slant(inset: 6))
                } else {
                    Mono("Commit →", size: 12).bold()
                }
            }
            .padding(14)
        }
        .frame(height: 130)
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
                                Image(systemName: "chevron.left")
                                    .font(.system(size: 18, weight: .semibold))
                                    .frame(width: 44, height: 44)
                                    .liquidGlass(in: Circle(), interactive: true)
                            }
                                .accessibilityLabel("Back")
                            Spacer()
                            Mono("Pool · \(pool.kindLabel) · closes 23:59")
                        }
                        Display("\(pool.badge)\n\(pool.name.replacingOccurrences(of: pool.badge, with: "").trimmingCharacters(in: .whitespaces))", size: 92)
                            .padding(.top, 24)
                        Mono("\(pool.committed) in · pot \(XLM.short(pool.pot)) XLM")
                    }
                    .foregroundStyle(.white)
                    .padding(24)
                    .padding(.top, 50)
                    .padding(.bottom, 50)
                }
                .clipShape(SlantBottom(drop: 50))

                VStack(alignment: .leading, spacing: 16) {
                    HStack(alignment: .bottom) {
                        VStack(alignment: .leading) {
                            Mono("Your stake")
                            Display("\(XLM.short(pool.stake)) XLM", size: 54)
                        }
                        Spacer()
                        VStack(alignment: .trailing) {
                            Mono("Balance")
                            Mono(model.balance.map { "\(XLM.format($0)) XLM" } ?? "—").bold()
                        }
                    }
                    HStack(spacing: 12) {
                        Outcome(label: "\(pool.kindLabel) \(pool.goalText)", title: "Stake\nback", text: "Plus a share of missed stakes.", dark: true)
                        Outcome(label: "Miss 23:59 UTC", title: "Stake\nburns", text: "Your \(XLM.short(pool.stake)) XLM is split between everyone who finished.", dark: false)
                    }
                    Mono("Verified by this phone · Protocol fee \(pool.feeBps / 100)%", size: 11)

                    if model.isIn(pool) {
                        Text("You're in. Move before 23:59 UTC.").font(.inter(17, .semibold))
                    } else if pool.status != .open {
                        Text("This pool is not open for commits.").foregroundStyle(.secondary)
                    } else if !model.linked {
                        Text("Link this phone first: Wallet → Link this phone.").foregroundStyle(.secondary)
                    } else {
                        Button(busy ? "Committing…" : "Commit \(XLM.short(pool.stake)) XLM") { commit() }
                            .buttonStyle(SlantButtonStyle())
                            .disabled(busy || !enough)
                        if !enough { Text("Not enough XLM for this stake and fees.").font(.inter(13)) }
                    }
                    if let error { Text(error).font(.inter(13)).foregroundStyle(Color.signal) }
                    Text("Locked until settlement. No way out once you commit.")
                        .font(.inter(13))
                        .frame(maxWidth: .infinity)
                }
                .padding(24)
            }
        }
        .ignoresSafeArea(edges: .top)
        .toolbar(.hidden, for: .navigationBar)
        .background(Color.white)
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

private struct Outcome: View {
    let label: String
    let title: String
    let text: String
    let dark: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Mono(label, size: 10)
            Display(title, size: 36)
            Text(text).font(.inter(14))
            Spacer(minLength: 0)
        }
        .padding(14)
        .frame(maxWidth: .infinity, minHeight: 210, alignment: .topLeading)
        .foregroundStyle(dark ? Color.white : Color.ink)
        .background(dark ? Color.ink : Color.white)
        .overlay(Rectangle().stroke(Color.ink, lineWidth: dark ? 0 : 2))
    }
}
