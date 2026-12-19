import SwiftUI
import UniformTypeIdentifiers

struct WalletView: View {
    @Environment(AppModel.self) private var model
    @State private var busy = false
    @State private var message: String?
    @State private var connecting = false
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

                if let error = model.linkError {
                    VStack(alignment: .leading, spacing: 10) {
                        Caps("This iPhone isn't set up yet", size: 10).foregroundStyle(Color.signal)
                        Text(error).font(.body(14))
                        Button(busy ? "…" : "Try again") { run { await model.retryLink() } }
                            .buttonStyle(SlantButtonStyle(background: .signal, foreground: .white, height: 48))
                            .disabled(busy)
                    }
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .overlay(Rectangle().stroke(Color.signal, lineWidth: 1.5))
                }

                if model.stepAccessNeeded { stepAccess }

                ForEach(model.assetsInPlay, id: \.self) { asset in summary(asset).rise(0.15) }

                activity.rise(0.25)

                if let message { Text(message).font(.body(13)) }
            }
            .padding(20)
            .foregroundStyle(Color.ink)
        }
        .background(Color.paper)
        .refreshable { await model.refresh() }
        .fullScreenCover(isPresented: $connecting) {
            ConnectWebView { code in
                connecting = false
                if let url = URL(string: code) { model.pendingPairURL = url }
            }
        }
        .sheet(isPresented: $options) {
            WalletOptions(
                seed: model.keyPair?.secretSeed,
                onRemove: { Task { await model.removeWallet() } }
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
                    Caps("Balance", size: 11).foregroundStyle(Color.mutedDark)
                    Spacer()
                    Caps("Testnet", size: 10)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 4)
                        .background(Color.signal, in: Slant(inset: 4))
                }
                VStack(alignment: .leading, spacing: 0) {
                    Display(model.balances.map { Amount.format($0.xlm) } ?? "—", size: 56)
                        .contentTransition(.numericText())
                        .animation(.snappy, value: model.balances)
                    Caps("XLM", size: 12).foregroundStyle(Color.mutedDark)
                }
                if let usdc = model.balances?.usdc {
                    VStack(alignment: .leading, spacing: 0) {
                        Display(Amount.format(usdc), size: 32)
                            .contentTransition(.numericText())
                        Caps("USDC", size: 12).foregroundStyle(Color.mutedDark)
                    }
                }
                if let address = model.address {
                    Button {
                        UIPasteboard.general.string = address
                        message = "Address copied."
                    } label: {
                        HStack(spacing: 8) {
                            Caps("\(address.prefix(6))…\(address.suffix(6))", size: 13)
                            Image(systemName: "doc.on.doc").font(.system(size: 12, weight: .semibold))
                        }
                        .foregroundStyle(.white)
                    }
                    .accessibilityLabel("Copy address")
                }
                // Everyday money moves side by side; connecting the web gets a full-width row of its own.
                HStack(spacing: 10) {
                    Button(busy ? "…" : "Get XLM") { run { try await model.fund(); message = "Funded." } }
                        .buttonStyle(SlantButtonStyle(background: .white, foreground: .night, height: 52))
                    if let balances = model.balances {
                        if balances.usdc == nil {
                            Button(busy ? "…" : "Add USDC") {
                                run { try await model.addUSDC(); message = "USDC added. Get some from the faucet." }
                            }
                            .buttonStyle(SlantButtonStyle(background: Color(white: 0.2), foreground: .white, height: 52))
                        } else {
                            Link("Get USDC", destination: Config.usdcFaucetURL)
                                .buttonStyle(SlantButtonStyle(background: Color(white: 0.2), foreground: .white, height: 52))
                        }
                    }
                }
                Button { connecting = true } label: {
                    Label("Connect web", systemImage: "qrcode.viewfinder")
                }
                .buttonStyle(SlantButtonStyle(background: .signal, foreground: .white, height: 60))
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
            Caps(label, size: 10).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
    }

    /// Shown only while steps cannot be read: Motion & Fitness off, or Apple Health never asked.
    private var stepAccess: some View {
        HStack(spacing: 14) {
            Image(systemName: "figure.walk")
                .font(.system(size: 15, weight: .bold))
                .foregroundStyle(Color.white)
                .frame(width: 40, height: 36)
                .background(Color.signal, in: Slant(inset: 7))
            VStack(alignment: .leading, spacing: 2) {
                Text("Steps are off").font(.body(15, .semibold))
                Caps("Motion & Fitness · Apple Health", size: 10).foregroundStyle(.secondary)
            }
            Spacer()
            Button("Allow") {
                Task {
                    await model.allowSteps()
                    // Asked before and turned down: only Settings can turn it back on.
                    if model.stepAccessNeeded, let url = URL(string: UIApplication.openSettingsURLString) {
                        await UIApplication.shared.open(url)
                    }
                }
            }
            .font(.display(20))
            .textCase(.uppercase)
            .foregroundStyle(Color.paper)
            .padding(.horizontal, 16)
            .frame(height: 38)
            .background(Color.ink, in: Slant(inset: 8))
            .buttonStyle(.plain)
        }
        .padding(12)
        .overlay(Rectangle().stroke(Color.ink, lineWidth: 2))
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

    private func run(_ action: @escaping () async throws -> Void) {
        busy = true
        message = nil
        Task {
            do { try await action() } catch { message = error.localizedDescription }
            busy = false
        }
    }
}

/// How the web app joins this account, then the camera for the code it shows.
struct ConnectWebView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let onCode: (String) -> Void
    @State private var scanning = false
    @State private var copied = false

    var body: some View {
        if scanning {
            ScanSheet(onCode: onCode)
        } else {
            explainer
        }
    }

    private var explainer: some View {
        ZStack(alignment: .topLeading) {
            Color.slab.ignoresSafeArea()
            Topo(seed: 4, opacity: 0.1).ignoresSafeArea()
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    HStack {
                        Caps("Connect web")
                        Spacer()
                        Button { dismiss() } label: {
                            Image(systemName: "xmark")
                                .font(.system(size: 16, weight: .bold))
                                .glassChip(dark: true)
                        }
                        .accessibilityLabel("Close")
                    }
                    Display("Same account,\non the web.", size: 52, rise: true)
                    Text("getoath.run follows this iPhone: your pools, today's steps and payouts. It needs the same Stellar account as this phone.")
                        .font(.body(15))
                        .fixedSize(horizontal: false, vertical: true)

                    VStack(alignment: .leading, spacing: 0) {
                        step("01", "On your computer, open getoath.run/app.")
                        step("02", "Connect a wallet that holds this account.") {
                            if let address = model.address {
                                Button {
                                    UIPasteboard.general.string = address
                                    withAnimation(.snappy) { copied = true }
                                } label: {
                                    HStack(spacing: 8) {
                                        Caps(copied ? "Address copied" : "\(address.prefix(6))…\(address.suffix(6))", size: 12)
                                        Image(systemName: copied ? "checkmark" : "doc.on.doc").font(.system(size: 11, weight: .semibold))
                                    }
                                    .foregroundStyle(.white)
                                }
                                .accessibilityLabel("Copy address")
                            }
                            Text("Not in a wallet yet? Import this phone's secret key there: Wallet → ⋯ → Show secret key.")
                                .font(.body(13))
                                .foregroundStyle(Color.mutedDark)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        step("03", "Open Link iPhone and scan the code it shows.", last: true)
                    }
                    .overlay(alignment: .top) { Rectangle().fill(Color.white.opacity(0.25)).frame(height: 1) }

                    Button("Scan the code") { scanning = true }
                        .buttonStyle(SlantButtonStyle(background: .signal, foreground: .white))
                        .padding(.top, 6)
                }
                .padding(24)
            }
        }
        .foregroundStyle(.white)
    }

    private func step(_ number: String, _ text: String, last: Bool = false) -> some View {
        step(number, text, last: last) { EmptyView() }
    }

    private func step<Extra: View>(_ number: String, _ text: String, last: Bool = false, @ViewBuilder extra: () -> Extra) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 14) {
            Caps(number, size: 12).foregroundStyle(Color.signal)
            VStack(alignment: .leading, spacing: 8) {
                Text(text).font(.body(16, .semibold)).fixedSize(horizontal: false, vertical: true)
                extra()
            }
        }
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .bottom) { if !last { Rectangle().fill(Color.white.opacity(0.15)).frame(height: 1) } }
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
            Display("Connect\nthe web?", size: 64, rise: true)
            Text("getoath.run will show this account's pools and today's steps, live.")
                .font(.body(15))
            Caps(state ?? "Only the totals · your route stays here", size: 10)
                .foregroundStyle(state == nil ? Color.mutedDark : Color.signal)
            Spacer()
            Button(busy ? "Connecting…" : "Connect") {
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
                Caps([item.detail, item.date.formatted(.dateTime.month(.abbreviated).day().hour().minute())]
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
    let seed: String?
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
                    message: "This also disconnects the web. Without a copy of the key, the account is lost.",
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
            row("Remove wallet", icon: "trash.fill", danger: true) {
                withAnimation(.snappy) { confirmRemove = true }
            }
            Caps("Appearance", size: 10)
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
                .font(.caps(14))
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
