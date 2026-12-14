import SwiftUI

struct OnboardingView: View {
    @Environment(AppModel.self) private var model
    @State private var step = 1
    @State private var busy = false
    @State private var error: String?
    @State private var importing = false
    @State private var seed = ""

    var body: some View {
        VStack(spacing: 0) {
            switch step {
            case 1: walletStep
            default: dataStep
            }
        }
        .background(Color.white)
        .onAppear { if model.keyPair != nil { step = 2 } }
        .alert("Import secret key", isPresented: $importing) {
            SecureField("S…", text: $seed)
            Button("Import") { run { try await model.importWallet(seed: seed); step = 2 } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Testnet only.")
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
                Color.ink
                Topo()
                VStack(alignment: .leading, spacing: 18) {
                    HStack {
                        Display("Oath", size: 34)
                        Spacer()
                        Mono("On Stellar")
                    }
                    Spacer()
                    Display("Run it\nor\nburn it.", size: 92, rise: true)
                    Text("Stake XLM. Finish or lose it.")
                        .rise(0.4)
                        .font(.inter(18))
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
                    .font(.inter(16, .semibold))
                    .underline()
                    .foregroundStyle(Color.ink)
                if let error { Text(error).font(.inter(13)).foregroundStyle(Color.signal) }
            }
            .padding(24)
        }
        .ignoresSafeArea(edges: .top)
    }

    private var dataStep: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                HStack {
                    if model.keyPair == nil {
                        Button { step = 1 } label: { Image(systemName: "chevron.left").font(.title2) }
                    }
                    Spacer()
                    Mono("Step 02 / 03")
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
                    Text("Your route never leaves this phone.")
                        .font(.inter(15))
                }

                StepBar(step: 2)
                Button(busy ? "Linking…" : "Allow access") {
                    run {
                        try await Health.shared.requestAccess()
                        model.recorder.requestPermission()
                        try await model.linkDevice()
                        model.onboarded = true
                    }
                }
                .buttonStyle(SlantButtonStyle())
                .disabled(busy)
                Button("Not now, just browse pools") { model.onboarded = true }
                    .font(.inter(16, .semibold))
                    .underline()
                    .frame(maxWidth: .infinity)
                    .foregroundStyle(Color.ink)
                if let error { Text(error).font(.inter(13)).foregroundStyle(Color.signal) }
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
                    Mono(String(format: "%02d %@", index + 1, label), size: 11)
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
                .foregroundStyle(.white)
                .frame(width: 44, height: 44)
                .background(Color.ink, in: Slant(inset: 8))
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.inter(17, .semibold))
                Text(detail).font(.inter(15)).foregroundStyle(.secondary)
            }
            Spacer()
            Mono("Required", size: 11).bold()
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
