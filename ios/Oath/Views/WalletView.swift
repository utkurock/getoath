import SwiftUI

struct WalletView: View {
    @Environment(AppModel.self) private var model
    @State private var busy = false
    @State private var message: String?
    @State private var scanning = false
    @State private var showSecret = false
    @State private var confirmSignOut = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack {
                    Mono("Balance · testnet")
                    Spacer()
                    menu
                }
                Display(model.balance.map { "\(XLM.format($0)) XLM" } ?? "Not funded", size: 56)
                    .contentTransition(.numericText())
                    .animation(.snappy, value: model.balance)
                if let address = model.address {
                    Text(address).font(.mono(13)).foregroundStyle(.secondary).textSelection(.enabled)
                }
                HStack(spacing: 12) {
                    Button(busy ? "…" : "Get XLM") { run { try await model.fund(); message = "Funded." } }
                        .buttonStyle(SlantButtonStyle(height: 52))
                    Button { UIPasteboard.general.string = model.address } label: {
                        Text("COPY").font(.display(22)).frame(maxWidth: .infinity)
                    }
                    .glassButton(fallback: SlantButtonStyle(background: .paper2, foreground: .ink, height: 52))
                }
                if !model.linked {
                    Button("Link this phone") { linkPhone() }
                        .buttonStyle(SlantButtonStyle(background: .signal, height: 52))
                }
                if showSecret, let seed = model.keyPair?.secretSeed {
                    VStack(alignment: .leading, spacing: 6) {
                        Mono("Secret key · keep it private", size: 11).foregroundStyle(Color.signal)
                        Text(seed).font(.mono(12)).textSelection(.enabled)
                    }
                    .transition(.opacity)
                }
                if let message { Text(message).font(.inter(13)) }
            }
            .padding(20)
            .foregroundStyle(Color.ink)
            .animation(.snappy, value: showSecret)
        }
        .background(Color.white)
        .sheet(isPresented: $scanning) {
            ScannerView { code in
                scanning = false
                if let url = URL(string: code) { model.pendingPairURL = url }
            }
        }
        .confirmationDialog("Remove wallet?", isPresented: $confirmSignOut, titleVisibility: .visible) {
            Button("Remove", role: .destructive) { model.signOut() }
        } message: {
            Text("Without a copy of the key, the account is lost.")
        }
    }

    private var menu: some View {
        Menu {
            Button("Link web app", systemImage: "qrcode.viewfinder") { scanning = true }
            if model.linked {
                Button("Unlink this phone", systemImage: "iphone.slash", role: .destructive) {
                    run { try await model.unlinkDevice() }
                }
            }
            Button(showSecret ? "Hide secret key" : "Show secret key", systemImage: "key") { showSecret.toggle() }
            Divider()
            Button("Remove wallet", systemImage: "trash", role: .destructive) { confirmSignOut = true }
        } label: {
            Image(systemName: "ellipsis")
                .font(.system(size: 17, weight: .semibold))
                .frame(width: 40, height: 40)
                .liquidGlass(in: Circle(), interactive: true)
        }
        .accessibilityLabel("Wallet options")
    }

    private func linkPhone() {
        run {
            try await Health.shared.requestAccess()
            model.recorder.requestPermission()
            try await model.linkDevice()
        }
    }

    private func run(_ action: @escaping () async throws -> Void) {
        busy = true
        message = nil
        Task {
            do { try await action() } catch { message = error.localizedDescription }
            busy = false
        }
    }
}

struct PairConfirmView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let url: URL
    @State private var state: String?
    @State private var busy = false

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Display("Link\nweb app?", size: 64)
            if let state { Text(state).font(.inter(13)) }
            Spacer()
            Button(busy ? "Linking…" : "Link") {
                busy = true
                Task {
                    do {
                        try await model.pair(with: url)
                        dismiss()
                    } catch {
                        state = error.localizedDescription
                    }
                    busy = false
                }
            }
            .buttonStyle(SlantButtonStyle())
            .disabled(busy || model.address == nil)
            Button("Cancel") { dismiss() }.frame(maxWidth: .infinity)
        }
        .padding(24)
        .presentationDetents([.medium])
    }
}
