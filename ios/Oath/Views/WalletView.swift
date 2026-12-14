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
                Mono("Balance · testnet")
                Display(model.balance.map { "\(XLM.format($0)) XLM" } ?? "Not funded", size: 56)
                if let address = model.address {
                    Text(address).font(.mono(13)).textSelection(.enabled)
                }
                HStack(spacing: 12) {
                    Button(busy ? "…" : "Get XLM") { run { try await model.fund(); message = "Funded with testnet XLM." } }
                        .buttonStyle(SlantButtonStyle(height: 52))
                    Button { UIPasteboard.general.string = model.address } label: {
                        Text("COPY").font(.display(22)).frame(maxWidth: .infinity)
                    }
                    .glassButton(fallback: SlantButtonStyle(background: .paper2, foreground: .ink, height: 52))
                }

                section("This phone") {
                    if model.linked {
                        Text("Linked. This phone records and proves your oaths.")
                        Button("Unlink this phone", role: .destructive) { run { try await model.unlinkDevice() } }
                            .foregroundStyle(Color.signal)
                    } else {
                        Text("Not linked yet. Pools open once this phone shares its data.")
                        Button("Link this phone") {
                            run {
                                try await Health.shared.requestAccess()
                                model.recorder.requestPermission()
                                try await model.linkDevice()
                            }
                        }
                        .buttonStyle(SlantButtonStyle(height: 52))
                    }
                }

                section("Web app") {
                    Text("Open getoath.run/app on a computer, connect the same wallet, and scan the code it shows.")
                    Button("Link web app") { scanning = true }.buttonStyle(SlantButtonStyle(height: 52))
                }

                section("Secret key") {
                    Text("Import this key into Freighter to use the same account on the web. Anyone with it controls the wallet.")
                    if showSecret, let seed = model.keyPair?.secretSeed {
                        Text(seed).font(.mono(12)).textSelection(.enabled)
                    } else {
                        Button("Reveal secret key") { showSecret = true }.underline()
                    }
                }

                if let message { Text(message).font(.inter(13)) }

                Button("Remove wallet from this phone", role: .destructive) { confirmSignOut = true }
                    .foregroundStyle(Color.signal)
                    .padding(.top, 12)
            }
            .padding(20)
            .foregroundStyle(Color.ink)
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
            Text("The secret key is deleted from this phone. Without a copy you lose this account.")
        }
    }

    private func section<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Mono(title).foregroundStyle(.secondary)
            content()
        }
        .padding(.top, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .top) { Rectangle().fill(Color.ink).frame(height: 2) }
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
            Text("The browser that shows this code will follow your progress live. It can't record activity.")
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
