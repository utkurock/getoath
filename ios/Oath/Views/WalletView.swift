import SwiftUI
import UniformTypeIdentifiers

struct WalletView: View {
    @Environment(AppModel.self) private var model
    @State private var busy = false
    @State private var message: String?
    @State private var scanning = false
    @State private var options = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                HStack(alignment: .center) {
                    Display("Wallet", size: 54)
                    Spacer()
                    menu
                }

                balanceCard.rise(0.05)

                if !model.linked {
                    Button("Link this phone") { linkPhone() }
                        .buttonStyle(SlantButtonStyle(background: .signal, height: 52))
                }

                ForEach(model.assetsInPlay, id: \.self) { asset in summary(asset).rise(0.15) }

                activity.rise(0.25)

                if let message { Text(message).font(.body(13)) }
            }
            .padding(20)
            .foregroundStyle(Color.ink)
        }
        .background(Color.paper)
        .refreshable { await model.refresh() }
        .fullScreenCover(isPresented: $scanning) {
            ScanSheet { code in
                scanning = false
                if let url = URL(string: code) { model.pendingPairURL = url }
            }
        }
        .sheet(isPresented: $options) {
            WalletOptions(
                linked: model.linked,
                seed: model.keyPair?.secretSeed,
                onUnlink: { run { try await model.unlinkDevice() } },
                onRemove: { model.signOut() }
            )
        }
    }

    /// Balance, address and the two everyday actions, on the brand's dark card.
    private var balanceCard: some View {
        ZStack(alignment: .topLeading) {
            Color.slab
            Topo(seed: 7, opacity: 0.1)
            VStack(alignment: .leading, spacing: 16) {
                HStack {
                    Mono("Balance", size: 11).foregroundStyle(Color.mutedDark)
                    Spacer()
                    Mono("Testnet", size: 10)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 4)
                        .background(Color.signal, in: Slant(inset: 4))
                }
                VStack(alignment: .leading, spacing: 0) {
                    Display(model.balances.map { Amount.format($0.xlm) } ?? "—", size: 56)
                        .contentTransition(.numericText())
                        .animation(.snappy, value: model.balances)
                    Mono("XLM", size: 12).foregroundStyle(Color.mutedDark)
                }
                if let usdc = model.balances?.usdc {
                    VStack(alignment: .leading, spacing: 0) {
                        Display(Amount.format(usdc), size: 32)
                            .contentTransition(.numericText())
                        Mono("USDC", size: 12).foregroundStyle(Color.mutedDark)
                    }
                }
                if let address = model.address {
                    Button {
                        UIPasteboard.general.string = address
                        message = "Address copied."
                    } label: {
                        HStack(spacing: 8) {
                            Mono("\(address.prefix(6))…\(address.suffix(6))", size: 13)
                            Image(systemName: "doc.on.doc").font(.system(size: 12, weight: .semibold))
                        }
                        .foregroundStyle(.white)
                    }
                    .accessibilityLabel("Copy address")
                }
                HStack(spacing: 10) {
                    Button(busy ? "…" : "Get XLM") { run { try await model.fund(); message = "Funded." } }
                        .buttonStyle(SlantButtonStyle(background: .white, foreground: .night, height: 48))
                    Button("Link web") { scanning = true }
                        .buttonStyle(SlantButtonStyle(background: Color(white: 0.2), foreground: .white, height: 48))
                }
                if let balances = model.balances {
                    if balances.usdc == nil {
                        Button(busy ? "…" : "Add USDC") {
                            run { try await model.addUSDC(); message = "USDC added. Get some from the faucet." }
                        }
                        .buttonStyle(SlantButtonStyle(background: Color(white: 0.2), foreground: .white, height: 48))
                    } else {
                        Link("Get USDC", destination: Config.usdcFaucetURL)
                            .buttonStyle(SlantButtonStyle(background: Color(white: 0.2), foreground: .white, height: 48))
                    }
                }
            }
            .foregroundStyle(.white)
            .padding(20)
            .padding(.bottom, 14)
        }
        .clipShape(SlantBottom(drop: 18))
    }

    /// What is riding, won and lost across the pools of one asset.
    private func summary(_ asset: Asset) -> some View {
        let t = model.totals(in: asset)
        let unit = asset == .XLM ? "" : " · \(asset.rawValue)"
        return HStack(spacing: 0) {
            stat("In play\(unit)", t.inPlay, color: .ink)
            rule
            stat("Won\(unit)", t.won, color: .signal, sign: "+")
            rule
            stat("Burned\(unit)", t.burned, color: .ink, sign: t.burned > 0 ? "−" : "")
        }
        .padding(.vertical, 14)
        .background(Color.surface)
        .overlay(Rectangle().stroke(Color.ink, lineWidth: 2))
    }

    private var rule: some View {
        Rectangle().fill(Color.line).frame(width: 1, height: 40)
    }

    private func stat(_ label: String, _ value: Decimal, color: Color, sign: String = "") -> some View {
        VStack(spacing: 4) {
            Display("\(sign)\(Amount.format(value, decimals: value == value.rounded(0) ? 0 : 2))", size: 26)
                .foregroundStyle(color)
            Mono(label, size: 10).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
    }

    private var activity: some View {
        VStack(alignment: .leading, spacing: 0) {
            Display("Activity", size: 30).padding(.bottom, 8)
            if model.activity.isEmpty {
                Text("No activity yet.").font(.body(14)).foregroundStyle(.secondary).padding(.vertical, 12)
            }
            ForEach(model.activity.prefix(25)) { item in
                ActivityRow(item: item)
            }
        }
    }

    private var menu: some View {
        Button { options = true } label: {
            Image(systemName: "ellipsis")
                .font(.system(size: 17, weight: .bold))
                .foregroundStyle(Color.ink)
                .glassChip()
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
            Display("Link\nweb app?", size: 64, rise: true)
            Mono(state ?? "The web follows this phone's pools", size: 10)
                .foregroundStyle(state == nil ? Color.mutedDark : Color.signal)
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
            Button("Cancel") { dismiss() }.buttonStyle(QuietButtonStyle())
        }
        .padding(24)
        .brandSheet()
    }
}

private struct ActivityRow: View {
    let item: WalletActivity

    private var icon: String {
        switch item.kind {
        case .funded: return "drop.fill"
        case .received: return "arrow.down.left"
        case .sent: return "arrow.up.right"
        case .staked: return "lock.fill"
        case .payout: return "checkmark"
        case .burned: return "flame.fill"
        }
    }

    /// Gains in green and burns in red, as on the web.
    private var tone: Color {
        switch item.kind {
        case .funded, .received, .payout: return .gain
        case .burned: return .loss
        default: return .ink
        }
    }

    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: icon)
                .font(.system(size: 14, weight: .bold))
                .foregroundStyle(item.kind == .payout ? Color.white : tone)
                .frame(width: 40, height: 36)
                .background(item.kind == .payout ? Color.gain : Color.paper2, in: Slant(inset: 7))
            VStack(alignment: .leading, spacing: 2) {
                Text(item.title).font(.body(15, .semibold))
                Mono([item.detail, item.date.formatted(.dateTime.month(.abbreviated).day().hour().minute())]
                    .compactMap { $0 }.joined(separator: " · "), size: 10)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            // Amounts in the display face, like the balance and the totals.
            Text(amountText)
                .font(.display(24))
                .lineLimit(1)
                .fixedSize()
                .foregroundStyle(tone)
        }
        .padding(.vertical, 12)
        .overlay(alignment: .bottom) { Rectangle().fill(Color.line).frame(height: 1) }
    }

    private var amountText: String {
        if item.kind == .burned { return "Lost" }
        let sign = item.amount > 0 ? "+" : "−"
        return "\(sign)\(Amount.format(abs(item.amount)))\(item.asset == .XLM ? "" : " \(item.asset.rawValue)")"
    }
}

/// Wallet settings in the brand's own sheet, with the remove step inside it.
private struct WalletOptions: View {
    let linked: Bool
    let seed: String?
    let onUnlink: () -> Void
    let onRemove: () -> Void
    @Environment(\.dismiss) private var dismiss
    @AppStorage(Appearance.key) private var appearance = Appearance.system
    @State private var confirmRemove = false
    @State private var showSeed = false

    var body: some View {
        Group {
            if showSeed, let seed {
                SecretKeyPanel(seed: seed)
                    .transition(.move(edge: .trailing).combined(with: .opacity))
            } else if confirmRemove {
                BrandDialog(
                    title: "Remove\nwallet?",
                    message: "Without a copy of the key, the account is lost.",
                    action: "Remove",
                    destructive: true,
                    onAction: onRemove,
                    onCancel: { withAnimation(.snappy) { confirmRemove = false } }
                )
                .transition(.move(edge: .trailing).combined(with: .opacity))
            } else {
                list.transition(.move(edge: .leading).combined(with: .opacity))
            }
        }
        .brandSheet([.height(540)])
    }

    private var list: some View {
        VStack(alignment: .leading, spacing: 0) {
            Display("Options", size: 44).padding(.bottom, 12)
            if seed != nil {
                row("Show secret key", icon: "key.fill") {
                    withAnimation(.snappy) { showSeed = true }
                }
            }
            if linked {
                row("Unlink this phone", icon: "iphone.slash") {
                    onUnlink()
                    dismiss()
                }
            }
            row("Remove wallet", icon: "trash.fill", danger: true) {
                withAnimation(.snappy) { confirmRemove = true }
            }
            Mono("Appearance", size: 10)
                .foregroundStyle(.secondary)
                .padding(.top, 20)
                .padding(.bottom, 8)
            SlantPicker(options: Appearance.allCases.map { ($0, $0.rawValue) }, selection: $appearance)
        }
        .padding(24)
    }

    private func row(_ title: String, icon: String, danger: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 14) {
                Image(systemName: icon)
                    .font(.system(size: 14, weight: .bold))
                    .foregroundStyle(danger ? Color.white : Color.ink)
                    .frame(width: 40, height: 36)
                    .background(danger ? Color.signal : Color.paper2, in: Slant(inset: 7))
                Text(title).font(.body(16, .semibold))
                    .foregroundStyle(danger ? Color.signal : Color.ink)
                Spacer()
                Image(systemName: "arrow.right").font(.system(size: 13, weight: .bold)).foregroundStyle(.secondary)
            }
            .padding(.vertical, 12)
            .overlay(alignment: .bottom) { Rectangle().fill(Color.line).frame(height: 1) }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// The account's secret key, shown in the options sheet until it closes, with a copy that clears itself.
private struct SecretKeyPanel: View {
    let seed: String
    @Environment(\.dismiss) private var dismiss
    @State private var copied = false

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Display("Secret\nkey", size: 56, rise: true)
            Text("Anyone with this key controls the account. Import it into a web wallet to use the same account on getoath.run.")
                .font(.body(15))
                .fixedSize(horizontal: false, vertical: true)
            Text(seed)
                .font(.mono(14))
                .textSelection(.enabled)
                .privacySensitive()
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .overlay(Rectangle().stroke(Color.signal, lineWidth: 1.5))
            Spacer(minLength: 8)
            Button(copied ? "Copied · clears in 2 min" : "Copy key") { copy() }
                .buttonStyle(SlantButtonStyle(background: copied ? .signal : .ink, foreground: copied ? .white : .paper))
            Button("Done") { dismiss() }.buttonStyle(QuietButtonStyle())
        }
        .padding(24)
        .sensoryFeedback(.success, trigger: copied) { _, now in now }
    }

    private func copy() {
        UIPasteboard.general.setItems(
            [[UTType.plainText.identifier: seed]],
            options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(120)]
        )
        withAnimation(.snappy) { copied = true }
    }
}
