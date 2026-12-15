import SwiftUI

/// Settlement of the most recent pool: "Oath kept." with the payout, or the burned stake.
struct ResultSummary: View {
    let entry: Entry

    private var kept: Bool { entry.result == .kept }
    @State private var shown = 0.0
    private var bonus: Decimal {
        if let paid = entry.paid { return XLM.decimal(paid) - entry.pool.stakeXLM }
        return XLM.decimal(entry.pool.share)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ZStack(alignment: .topLeading) {
                Color.slab
                Topo(seed: 3)
                VStack(alignment: .leading, spacing: 6) {
                    Mono("\(entry.pool.name) · settled")
                    Display(kept ? "Oath kept." : "Stake burned.", size: 48, rise: true)
                    CountingNumber(value: shown, decimals: 2, prefix: kept ? "+" : "−", size: 76)
                        .foregroundStyle(Color.signal)
                    Mono(kept ? "XLM on top of your \(XLM.short(entry.pool.stake))" : "XLM split between the finishers")
                }
                .foregroundStyle(.white)
                .padding(20)
                .padding(.bottom, 30)
            }
            .clipShape(SlantBottom(drop: 30))

            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 14) {
                    Mono("■ \(entry.pool.finished) finished", size: 11)
                    Mono("□ \(entry.pool.committed - entry.pool.finished) burned", size: 11)
                }
                if kept {
                    Row(label: "Stake returned", value: "\(XLM.format(entry.pool.stakeXLM)) XLM")
                    Row(label: "Share of missed stakes", value: "+\(XLM.format(bonus)) XLM")
                    Row(label: "Paid to your wallet", value: entry.paid.map { "\(XLM.format(XLM.decimal($0))) XLM" } ?? "Paying…", bold: true)
                }
            }
            .padding(16)
        }
        .background(Color.surface)
        .overlay(Rectangle().stroke(Color.ink, lineWidth: 2))
        .onAppear {
            let target = NSDecimalNumber(decimal: kept ? bonus : entry.pool.stakeXLM).doubleValue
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
            Text(value).font(.mono(14)).fontWeight(.bold)
        }
        .padding(.vertical, 6)
        .overlay(alignment: .bottom) { Rectangle().fill(Color.line).frame(height: 1) }
    }
}
