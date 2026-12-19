import Charts
import MapKit
import SwiftUI

/// Walks and runs, Strava-style: this week's totals, then each activity, newest first.
struct ActivityHistory: View {
    @Environment(AppModel.self) private var model
    @State private var selected: Activity?

    private var thisWeek: [Activity] {
        let start = Calendar.current.dateInterval(of: .weekOfYear, for: Date())?.start ?? Date()
        return model.activities.filter { $0.startedAt >= start }
    }

    var body: some View {
        let week = thisWeek
        VStack(alignment: .leading, spacing: 14) {
            Display("Activities", size: 34)
            HStack(spacing: 0) {
                total(String(format: "%.1f", week.reduce(0) { $0 + $1.meters } / 1000), "Km this week")
                total("\(week.count)", week.count == 1 ? "Activity" : "Activities")
                total(clock(week.reduce(0) { $0 + $1.seconds }, hours: true).dropLast(3).description, "Time")
            }
            .padding(.vertical, 12)
            .overlay(Rectangle().stroke(Color.white.opacity(0.2), lineWidth: 1))

            if model.activities.isEmpty {
                Text("Walks you record here show up with their route, along with walks and runs from Apple Health.")
                    .font(.body(14))
                    .foregroundStyle(Color.mutedDark)
                    .fixedSize(horizontal: false, vertical: true)
            }
            VStack(spacing: 0) {
                ForEach(model.activities.prefix(40)) { activity in
                    Button { selected = activity } label: { ActivityLine(activity: activity) }
                        .buttonStyle(.plain)
                }
            }
        }
        .sheet(item: $selected) { ActivityDetail(activity: $0) }
    }

    private func total(_ value: String, _ label: String) -> some View {
        VStack(spacing: 2) {
            Display(value, size: 30)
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
                Caps([activity.startedAt.formatted(.dateTime.month(.abbreviated).day().hour().minute()), activity.source]
                    .joined(separator: " · "), size: 10)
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
                    Caps([activity.startedAt.formatted(date: .abbreviated, time: .shortened), activity.source].joined(separator: " · "), size: 11)
                        .foregroundStyle(.secondary)
                    Display(activity.title, size: 52, rise: true)
                }
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], alignment: .leading, spacing: 16) {
                    stat(String(format: "%.2f", activity.meters / 1000), "Km")
                    stat(clock(activity.seconds, hours: false), "Time")
                    stat(activity.pace.map { clock($0, hours: false) } ?? "—", "Pace / km")
                    stat(activity.steps.map { $0.formatted() } ?? "—", "Steps")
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
