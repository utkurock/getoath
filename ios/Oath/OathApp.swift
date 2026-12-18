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
    @AppStorage(Appearance.key) private var appearance = Appearance.system
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            if model.onboarded {
                MainTabs()
            } else {
                OnboardingView()
            }
        }
        .font(.body(16))
        .tint(Color.ink)
        .preferredColorScheme(appearance.scheme)
        .task {
            while !Task.isCancelled {
                await model.refresh()
                try? await Task.sleep(for: .seconds(20))
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await model.refresh() } }
        }
    }
}

enum AppTab: String, CaseIterable {
    case today, pools, run, wallet

    var icon: String {
        switch self {
        case .today: return "bolt"
        case .pools: return "square.3.layers.3d"
        case .run: return "play"
        case .wallet: return "wallet.bifold"
        }
    }

    var selectedIcon: String {
        switch self {
        case .pools: return "square.3.layers.3d.top.filled"
        default: return icon + ".fill"
        }
    }
}

struct MainTabs: View {
    @Environment(AppModel.self) private var model
    @State private var tab: AppTab = .today
    @State private var pairing: URL?

    var body: some View {
        @Bindable var model = model
        // The system tab bar stays hidden; OathTabBar floats over the tabs, which keep room for it.
        TabView(selection: $tab) {
            TodayView(tab: $tab).tag(AppTab.today).modifier(TabPage())
            NavigationStack(path: $model.poolPath) { PoolsView() }.tag(AppTab.pools).modifier(TabPage())
            RunView().tag(AppTab.run).modifier(TabPage())
            NavigationStack { WalletView() }.tag(AppTab.wallet).modifier(TabPage())
        }
        .overlay(alignment: .bottom) {
            if !model.tabBarHidden {
                OathTabBar(tab: $tab, overDark: tab == .run)
                    .padding(.bottom, 2)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.spring(duration: 0.4, bounce: 0.2), value: model.tabBarHidden)
        .onChange(of: model.pendingPairURL, initial: true) { _, url in
            if let url {
                pairing = url
                model.pendingPairURL = nil
            }
        }
        .sheet(item: $pairing) { url in PairConfirmView(url: url) }
        .task {
            // Apple Health asks once; afterwards this returns at once.
            try? await Health.shared.requestAccess()
            await model.refreshSteps()
        }
    }
}

/// Hides the system tab bar and keeps room at the bottom for OathTabBar.
private struct TabPage: ViewModifier {
    @Environment(AppModel.self) private var model

    func body(content: Content) -> some View {
        content
            .toolbar(.hidden, for: .tabBar)
            .safeAreaInset(edge: .bottom, spacing: 0) {
                Color.clear.frame(height: model.tabBarHidden ? 0 : OathTabBar.reservedHeight)
            }
    }
}

extension URL: @retroactive Identifiable {
    public var id: String { absoluteString }
}
