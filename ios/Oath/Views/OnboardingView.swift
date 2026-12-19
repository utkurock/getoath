import SwiftUI

struct OnboardingView: View {
    @Environment(AppModel.self) private var model
    @State private var step = 1
    @State private var busy = false
    @State private var error: String?
    @State private var importing = false

    var body: some View {
        VStack(spacing: 0) {
            switch step {
            case 1: walletStep
            default: dataStep
            }
        }
        .background(Color.surface)
        .onAppear { if model.keyPair != nil { step = 2 } }
        .sheet(isPresented: $importing) {
            ImportKeySheet { seed in
                try await model.importWallet(seed: seed)
                step = 2
            }
        }
    }

    private func run(_ action: @escaping () async throws -> Void) {
        busy = true
        error = nil
        Task {
            do { try await action() } catch { self.error = error.localizedDescription }
            busy = false
        }
    }

    private var walletStep: some View {
        VStack(spacing: 0) {
            ZStack(alignment: .topLeading) {
                Color.slab
                Topo()
                VStack(alignment: .leading, spacing: 18) {
                    HStack {
                        Display("Oath", size: 34)
                        Spacer()
                        Caps("On Stellar")
                    }
                    Spacer()
                    Display("Run it\nor\nburn it.", size: 92, rise: true)
                    Text("Stake XLM or USDC. Finish or lose it.")
                        .rise(0.4)
                        .font(.body(18))
                        .padding(.bottom, 64)
                }
                .foregroundStyle(.white)
                .padding(24)
                .padding(.top, 40)
            }
            .clipShape(SlantBottom(drop: 50))
            .background { BurnStripe() }

            VStack(spacing: 16) {
                StepBar(step: 1)
                Button(busy ? "Creating…" : "Create testnet wallet") {
                    run { try await model.createWallet(); step = 2 }
                }
                .buttonStyle(SlantButtonStyle())
                .disabled(busy)
                .rise(0.5)
                Button("Import secret key") { importing = true }
                    .buttonStyle(QuietButtonStyle())
                if let error { Text(error).font(.body(13)).foregroundStyle(Color.signal) }
            }
            .padding(24)
        }
        .ignoresSafeArea(edges: .top)
        .statusBarHidden()
    }

    private var dataStep: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                HStack {
                    if model.keyPair == nil {
                        BackChip { step = 1 }
                    }
                    Spacer()
                    Caps("Step 02 / 03")
                }
                Display("No data.\nNo pool.", size: 72, rise: true)

                VStack(spacing: 0) {
                    PermissionRow(icon: "heart", title: "Apple Health", detail: "Steps, distance, workouts")
                        .rise(0.2)
                    PermissionRow(icon: "waveform.path.ecg", title: "Motion & Fitness", detail: "Tells walking from riding")
                        .rise(0.3)
                    PermissionRow(icon: "mappin.and.ellipse", title: "Location during activity", detail: "GPS route for runs and walks", last: true)
                        .rise(0.4)
                }
                .overlay(alignment: .top) { Rectangle().fill(Color.ink).frame(height: 2) }
                .overlay(alignment: .bottom) { Rectangle().fill(Color.ink).frame(height: 2) }

                HStack(alignment: .top, spacing: 12) {
                    Rectangle().fill(Color.signal).frame(width: 5, height: 44).rotationEffect(.degrees(12))
                    Text("Your route never goes to OATH's servers.")
                        .font(.body(15))
                }

                StepBar(step: 2)
                Button(busy ? "Setting up…" : "Allow access") {
                    run {
                        try await Health.shared.requestAccess()
                        model.recorder.requestPermission()
                        model.onboarded = true
                        await model.ensureLinked()
                    }
                }
                .buttonStyle(SlantButtonStyle())
                .disabled(busy)
                Button("Not now, just browse pools") { model.onboarded = true }
                    .buttonStyle(QuietButtonStyle())
                if let error { Text(error).font(.body(13)).foregroundStyle(Color.signal) }
            }
            .padding(24)
        }
    }
}

private struct StepBar: View {
    let step: Int
    var body: some View {
        HStack(spacing: 12) {
            ForEach(Array(["Wallet", "Data", "First pool"].enumerated()), id: \.offset) { index, label in
                VStack(alignment: .leading, spacing: 8) {
                    Rectangle().fill(index < step ? Color.ink : Color.line).frame(height: 4)
                    Caps(String(format: "%02d %@", index + 1, label), size: 11)
                        .foregroundStyle(index < step ? Color.ink : Color.mutedDark)
                }
            }
        }
    }
}

private struct PermissionRow: View {
    let icon: String
    let title: String
    let detail: String
    var last = false

    var body: some View {
        HStack(spacing: 16) {
            Image(systemName: icon)
                .foregroundStyle(Color.paper)
                .frame(width: 44, height: 44)
                .background(Color.ink, in: Slant(inset: 8))
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.body(17, .semibold))
                Text(detail).font(.body(15)).foregroundStyle(.secondary)
            }
            Spacer()
            Caps("Required", size: 11).bold()
        }
        .padding(.vertical, 14)
        .overlay(alignment: .bottom) { if !last { Rectangle().fill(Color.line).frame(height: 1) } }
    }
}

/// The orange edge under the hero, swept in from the left.
private struct BurnStripe: View {
    @State private var lit = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        SlantBottom(drop: 50)
            .fill(Color.signal)
            .offset(y: 12)
            .mask(alignment: .leading) {
                Rectangle().scaleEffect(x: lit || reduceMotion ? 1 : 0, anchor: .leading)
            }
            .onAppear {
                withAnimation(.easeInOut(duration: 0.8).delay(0.45)) { lit = true }
            }
    }
}

/// Paste a testnet secret key to bring an existing account.
private struct ImportKeySheet: View {
    let onImport: (String) async throws -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var seed = ""
    @State private var busy = false
    @State private var error: String?
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Display("Import\nkey", size: 56, rise: true)
            SecureField("S…", text: $seed)
                .font(.caps(15))
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($focused)
                .padding(.horizontal, 14)
                .frame(minHeight: 52)
                .background(Color.surface)
                .overlay(Rectangle().stroke(focused ? Color.signal : Color.ink, lineWidth: 2))
            Caps(error ?? "Testnet only · stays on this phone", size: 10)
                .foregroundStyle(error == nil ? Color.mutedDark : Color.signal)
            Spacer(minLength: 8)
            Button(busy ? "Importing…" : "Import") {
                busy = true
                error = nil
                Task {
                    do {
                        try await onImport(seed.trimmingCharacters(in: .whitespacesAndNewlines))
                        dismiss()
                    } catch {
                        self.error = error.localizedDescription
                    }
                    busy = false
                }
            }
            .buttonStyle(SlantButtonStyle())
            .disabled(busy || seed.isEmpty)
            .opacity(seed.isEmpty ? 0.4 : 1)
            Button("Cancel") { dismiss() }.buttonStyle(QuietButtonStyle())
        }
        .padding(24)
        .onAppear { focused = true }
        .brandSheet([.large])
    }
}
