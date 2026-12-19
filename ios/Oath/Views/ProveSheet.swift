import SwiftUI

/// Proving a step pool: the count climbs, each check ticks off while the server decides, then the verdict.
struct ProveSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let pool: Pool

    @State private var phase = 0
    @State private var counted = 0.0
    @State private var result: ProofResult?
    @State private var failure: String?

    private let phases = [
        "Reading steps on this iPhone",
        "Signing with this iPhone's key",
        "Checking the proof",
        "Recording it on Stellar",
    ]
    private var finished: Bool { result != nil || failure != nil }
    private var accepted: Bool { result?.accepted == true }

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.slab.ignoresSafeArea()
            Topo(seed: 5, opacity: 0.1).ignoresSafeArea()
            VStack(alignment: .leading, spacing: 20) {
                Caps("\(pool.name) · \(pool.asset.rawValue) · proof").foregroundStyle(Color.mutedDark)

                ZStack {
                    TrackProgress(progress: counted / Double(pool.goal))
                    VStack(spacing: 2) {
                        CountingNumber(value: counted, size: 64)
                        Caps("steps of \(pool.goal.formatted())")
                    }
                }
                .frame(height: 180)

                VStack(alignment: .leading, spacing: 12) {
                    ForEach(phases.indices, id: \.self) { i in
                        HStack(spacing: 12) {
                            mark(i).frame(width: 22, height: 22)
                            Text(phases[i])
                                .font(.body(15, i <= phase ? .semibold : .regular))
                                .foregroundStyle(i <= phase ? Color.white : Color.mutedDark)
                        }
                    }
                }

                if finished {
                    VStack(alignment: .leading, spacing: 8) {
                        Display(accepted ? "Oath kept." : "Not yet.", size: 52, rise: true)
                            .foregroundStyle(accepted ? Color.gain : Color.signal)
                        Text(accepted
                             ? "Your stake comes back with a share of the missed ones after 23:59 UTC."
                             : failure ?? ServerMessages.text(for: result?.reason ?? ""))
                            .font(.body(15))
                            .fixedSize(horizontal: false, vertical: true)
                        if let tx = result?.txHash, let url = URL(string: "\(Config.explorerURL)/tx/\(tx)") {
                            Link("View on explorer", destination: url).font(.caps(13)).underline().foregroundStyle(.white)
                        }
                    }
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                }

                Spacer(minLength: 0)
                Button(finished ? "Done" : "Checking…") { dismiss() }
                    .buttonStyle(SlantButtonStyle(background: .white, foreground: .night))
                    .disabled(!finished)
                    .opacity(finished ? 1 : 0.5)
            }
            .padding(24)
            .foregroundStyle(.white)
        }
        .interactiveDismissDisabled(!finished)
        .sensoryFeedback(trigger: finished) { _, done in done ? (accepted ? .success : .error) : nil }
        .task { await prove() }
    }

    @ViewBuilder
    private func mark(_ i: Int) -> some View {
        if i < phase || (finished && accepted) {
            Image(systemName: "checkmark").font(.system(size: 13, weight: .heavy)).foregroundStyle(Color.signal)
        } else if finished && i == phase {
            Image(systemName: "xmark").font(.system(size: 13, weight: .heavy)).foregroundStyle(Color.signal)
        } else if i == phase {
            ProgressView().tint(.white).controlSize(.small)
        } else {
            Slant(inset: 3).stroke(Color.mutedDark, lineWidth: 1.5).frame(width: 14, height: 10)
        }
    }

    private func prove() async {
        withAnimation(.easeOut(duration: 1.6)) { counted = Double(model.steps ?? 0) }
        let submission = Task { try await model.submitSteps(for: pool) }
        // Each check gets a beat on screen; the last one waits for the server.
        for i in 1..<phases.count {
            try? await Task.sleep(for: .milliseconds(750))
            withAnimation(.snappy) { phase = i }
        }
        do {
            let outcome = try await submission.value
            withAnimation(.spring(duration: 0.5, bounce: 0.3)) { result = outcome }
        } catch {
            withAnimation(.spring(duration: 0.5, bounce: 0.3)) { failure = error.localizedDescription }
        }
    }
}
