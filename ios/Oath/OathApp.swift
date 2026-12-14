import SwiftUI

@main
struct OathApp: App {
    @State private var model = AppModel()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .onOpenURL { model.pendingPairURL = $0 }
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Group {
            if model.onboarded {
                MainTabs()
            } else {
                OnboardingView()
            }
        }
        .font(.inter(16))
        .task {
            while !Task.isCancelled {
                await model.refresh()
                try? await Task.sleep(for: .seconds(20))
            }
        }
    }
}

enum AppTab: String, CaseIterable {
    case today, pools, run, wallet

    var icon: String {
        switch self {
        case .today: return "bolt.fill"
        case .pools: return "square.3.layers.3d"
        case .run: return "figure.run"
        case .wallet: return "wallet.bifold.fill"
        }
    }
}

struct MainTabs: View {
    @Environment(AppModel.self) private var model
    @State private var tab: AppTab = .today
    @State private var pairing: URL?

    var body: some View {
        // The system tab bar picks up Liquid Glass on iOS 26 and later.
        TabView(selection: $tab) {
            TodayView(tab: $tab)
                .tabItem { Label("Today", systemImage: AppTab.today.icon) }
                .tag(AppTab.today)
            NavigationStack { PoolsView() }
                .tabItem { Label("Pools", systemImage: AppTab.pools.icon) }
                .tag(AppTab.pools)
            RunView()
                .tabItem { Label("Run", systemImage: AppTab.run.icon) }
                .tag(AppTab.run)
            NavigationStack { WalletView() }
                .tabItem { Label("Wallet", systemImage: AppTab.wallet.icon) }
                .tag(AppTab.wallet)
        }
        .tint(.signal)
        .minimizingTabBar()
        .onChange(of: model.pendingPairURL, initial: true) { _, url in
            if let url {
                pairing = url
                model.pendingPairURL = nil
            }
        }
        .sheet(item: $pairing) { url in PairConfirmView(url: url) }
    }
}

extension URL: @retroactive Identifiable {
    public var id: String { absoluteString }
}
