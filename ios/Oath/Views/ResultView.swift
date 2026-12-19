import SwiftUI

/// How the latest closed oath ended: kept, with the payout, or lost, with the burned stake.
/// It stays on Today until closed.
struct ResultSummary: View {
    let entry: Entry
    let onClose: () -> Void

    /// Finished before 23:59. The server marks a miss as burned only at settlement, so a closed,
    /// unfinished entry is already lost.
    private var kept: Bool { entry.state != .committed }
    private var pool: Pool { entry.pool }
    @State private var shown = 0.0
    private var bonus: Decimal {
        if let paid = entry.paid { return Amount.decimal(paid) - pool.stakeAmount }
        return Amount.decimal(pool.share)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Plain slab: Today's card above already carries the contour lines.
            ZStack(alignment: .topLeading) {
                Color.slab
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Caps("\(pool.name) · \(pool.asset.rawValue) · closed")
                        Spacer()
                        Button(action: onClose) {
                            Image(systemName: "xmark")
                                .font(.system(size: 14, weight: .bold))
                                .glassChip(dark: true)
                        }
                        .accessibilityLabel("Close")
                    }
                    Display(kept ? "Oath kept." : "Day lost.", size: 48, rise: true)
                    CountingNumber(value: shown, decimals: 2, prefix: kept ? "+" : "−", size: 76)
                        .foregroundStyle(kept ? Color.gain : Color.signal)
                    Caps(kept
                         ? "\(pool.asset.rawValue) on top of your \(Amount.short(pool.stake))"
                         : "\(pool.asset.rawValue) burned · split between the finishers")
                }
                .foregroundStyle(.white)
                .padding(20)
                .padding(.bottom, 30)
            }
            .clipShape(SlantBottom(drop: 30))

            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 14) {
                    Caps("■ \(pool.finished) finished", size: 11)
                    Caps("□ \(pool.committed - pool.finished) burned", size: 11)
                }
                if kept {
                    Row(label: "Stake returned", value: "\(Amount.format(pool.stakeAmount)) \(pool.asset.rawValue)")
                    Row(label: "Share of missed stakes", value: "+\(Amount.format(bonus)) \(pool.asset.rawValue)")
                    Row(label: "Paid to your wallet", value: entry.paid.map { "\(Amount.format(Amount.decimal($0))) \(pool.asset.rawValue)" } ?? "Paying…", bold: true)
                } else {
                    Text("The goal wasn't proven before 23:59 UTC. A new day of pools is open.")
                        .font(.body(14))
                        .foregroundStyle(.secondary)
                }
            }
            .padding(16)
        }
        .background(Color.surface)
        .overlay(Rectangle().stroke(Color.ink, lineWidth: 2))
        .onAppear {
            let target = NSDecimalNumber(decimal: kept ? bonus : pool.stakeAmount).doubleValue
            withAnimation(.easeOut(duration: 1.4).delay(0.3)) { shown = target }
        }
    }
}

private struct Row: View {
    let label: String
    let value: String
    var bold = false
    var body: some View {
        HStack {
            Text(label).fontWeight(bold ? .bold : .regular)
            Spacer()
            Text(value).font(.caps(14)).fontWeight(.bold)
        }
        .padding(.vertical, 6)
        .overlay(alignment: .bottom) { Rectangle().fill(Color.line).frame(height: 1) }
    }
}
