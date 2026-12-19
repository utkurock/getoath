import Charts
import MapKit
import SwiftUI

/// What happened in OATH, Strava-style: walks recorded here and pool days, with this week's distance
/// and what the pools paid or burned.
struct ActivityHistory: View {
    @Environment(AppModel.self) private var model
    @State private var selected: Activity?

    private enum Item: Identifiable {
        case walk(Activity)
        case pool(Entry)

        var id: String {
            switch self {
            case .walk(let a): return "walk-\(a.id)"
            case .pool(let e): return "pool-\(e.poolId)"
            }
        }

        var date: Date {
            switch self {
            case .walk(let a): return a.startedAt
            case .pool(let e): return Date(timeIntervalSince1970: TimeInterval(e.pool.closesAt))
            }
        }
    }

    private var items: [Item] {
        (model.activities.map(Item.walk) + model.closedEntries.map(Item.pool)).sorted { $0.date > $1.date }
    }

    var body: some View {
        let weekStart = Calendar.current.dateInterval(of: .weekOfYear, for: Date())?.start ?? Date()
        let weekMeters = model.activities.filter { $0.startedAt >= weekStart }.reduce(0) { $0 + $1.meters }
        let xlm = model.totals(in: .XLM)
        VStack(alignment: .leading, spacing: 14) {
            Display("Activities", size: 34)
            HStack(spacing: 0) {
                total(String(format: "%.1f", weekMeters / 1000), "Km this week", .white)
                total("+\(Amount.short(xlm.won))", "XLM won", .gain)
                total("−\(Amount.short(xlm.burned))", "XLM burned", .signal)
            }
            .padding(.vertical, 12)
            .overlay(Rectangle().stroke(Color.white.opacity(0.2), lineWidth: 1))

            if items.isEmpty {
                Text("Walks you record here and your pool days show up here, with what each pool paid or burned.")
                    .font(.body(14))
                    .foregroundStyle(Color.mutedDark)
                    .fixedSize(horizontal: false, vertical: true)
            }
            VStack(spacing: 0) {
                ForEach(items.prefix(50)) { item in
                    switch item {
                    case .walk(let activity):
                        Button { selected = activity } label: { ActivityLine(activity: activity) }
                            .buttonStyle(.plain)
                    case .pool(let entry):
                        PoolDayLine(entry: entry)
                    }
                }
            }
        }
        .sheet(item: $selected) { ActivityDetail(activity: $0) }
    }

    private func total(_ value: String, _ label: String, _ color: Color) -> some View {
        VStack(spacing: 2) {
            Display(value, size: 30).foregroundStyle(color)
            Caps(label, size: 10).foregroundStyle(Color.mutedDark)
        }
        .frame(maxWidth: .infinity)
    }
}

private struct ActivityLine: View {
    let activity: Activity

    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: activity.icon)
                .font(.system(size: 16, weight: .bold))
                .foregroundStyle(Color.night)
                .frame(width: 42, height: 38)
                .background(Color.white, in: Slant(inset: 7))
            VStack(alignment: .leading, spacing: 3) {
                Text(activity.title).font(.body(16, .semibold))
                Caps([activity.startedAt.formatted(.dateTime.month(.abbreviated).day().hour().minute()),
                      "\(activity.steps.formatted()) steps"].joined(separator: " · "), size: 10)
                    .foregroundStyle(Color.mutedDark)
            }
            Spacer()
            VStack(alignment: .trailing, spacing: 2) {
                Display(String(format: "%.2f", activity.meters / 1000) + " km", size: 24)
                Caps([clock(activity.seconds, hours: false), activity.pace.map { "\(clock($0, hours: false)) /km" }]
                    .compactMap { $0 }.joined(separator: " · "), size: 10)
                    .foregroundStyle(Color.mutedDark)
            }
        }
        .padding(.vertical, 12)
        .overlay(alignment: .bottom) { Rectangle().fill(Color.white.opacity(0.12)).frame(height: 1) }
        .contentShape(Rectangle())
    }
}

/// A closed pool day: kept with what it paid, or lost with the burned stake.
private struct PoolDayLine: View {
    let entry: Entry
    private var kept: Bool { entry.state != .committed }
    private var pool: Pool { entry.pool }

    /// What the day added on top of the stake, or the stake it burned.
    private var amount: Decimal {
        guard kept else { return pool.stakeAmount }
        if let paid = entry.paid { return Amount.decimal(paid) - pool.stakeAmount }
        return Amount.decimal(pool.share)
    }

    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: kept ? "checkmark" : "flame.fill")
                .font(.system(size: 15, weight: .bold))
                .foregroundStyle(kept ? Color.white : Color.loss)
                .frame(width: 42, height: 38)
                .background(kept ? Color.gain : Color.white.opacity(0.12), in: Slant(inset: 7))
            VStack(alignment: .leading, spacing: 3) {
                Text(kept ? "Oath kept" : "Day lost").font(.body(16, .semibold))
                Caps([pool.name, Date(timeIntervalSince1970: TimeInterval(pool.closesAt)).formatted(.dateTime.month(.abbreviated).day())]
                    .joined(separator: " · "), size: 10)
                    .foregroundStyle(Color.mutedDark)
            }
            Spacer()
            HStack(spacing: 6) {
                Display("\(kept ? "+" : "−")\(Amount.short(amount))", size: 24)
                AssetIcon(asset: pool.asset, size: 18)
            }
            .foregroundStyle(kept ? Color.gain : Color.loss)
        }
        .padding(.vertical, 12)
        .overlay(alignment: .bottom) { Rectangle().fill(Color.white.opacity(0.12)).frame(height: 1) }
        .accessibilityElement(children: .combine)
    }
}

/// One activity: its route on the map when it was recorded here, the numbers, and the pace per kilometer.
struct ActivityDetail: View {
    let activity: Activity
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if activity.route.count > 1 {
                    Map(initialPosition: .automatic, interactionModes: [.pan, .zoom]) {
                        MapPolyline(coordinates: activity.route).stroke(Color.signal, lineWidth: 4)
                    }
                    .mapStyle(.standard(emphasis: .muted, pointsOfInterest: .excludingAll))
                    .frame(height: 260)
                    .clipShape(SlantBottom(drop: 22))
                }
                VStack(alignment: .leading, spacing: 4) {
                    Caps(activity.startedAt.formatted(date: .abbreviated, time: .shortened), size: 11)
                        .foregroundStyle(.secondary)
                    Display(activity.title, size: 52, rise: true)
                }
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], alignment: .leading, spacing: 16) {
                    stat(String(format: "%.2f", activity.meters / 1000), "Km")
                    stat(clock(activity.seconds, hours: false), "Time")
                    stat(activity.pace.map { clock($0, hours: false) } ?? "—", "Pace / km")
                    stat(activity.steps.formatted(), "Steps")
                }
                if activity.splits.count > 1 {
                    VStack(alignment: .leading, spacing: 6) {
                        Caps("Pace per km", size: 11).foregroundStyle(.secondary)
                        Chart(Array(activity.splits.enumerated()), id: \.offset) { i, split in
                            BarMark(x: .value("Km", "\(i + 1)"), y: .value("Seconds", split.seconds / split.meters * 1000))
                                .foregroundStyle(Color.signal)
                        }
                        .chartYAxis(.hidden)
                        .frame(height: 120)
                    }
                }
                Button("Done") { dismiss() }.buttonStyle(SlantButtonStyle())
            }
            .padding(24)
        }
        .brandSheet([.large])
    }

    private func stat(_ value: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Display(value, size: 40)
            Caps(label, size: 11).foregroundStyle(.secondary)
        }
    }
}
