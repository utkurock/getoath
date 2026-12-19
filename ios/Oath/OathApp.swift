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
            // Keep a walk in progress on disk in case the app is closed from the background.
            if phase == .background { model.recorder.saveDraft() }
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

    /// The page colour under the tab, which the fade behind the tab bar blends into.
    var ground: Color {
        switch self {
        case .today, .wallet: return .paper
        case .pools: return .surface
        case .run: return .slab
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
            // Inside a NavigationStack the room for the bar goes on the root screen; on the stack it never reaches the scroll view.
            NavigationStack(path: $model.poolPath) { PoolsView().modifier(TabPage()) }.tag(AppTab.pools)
            RunView().tag(AppTab.run).modifier(TabPage())
            NavigationStack { WalletView().modifier(TabPage()) }.tag(AppTab.wallet)
        }
        .overlay(alignment: .bottom) {
            if !model.tabBarHidden {
                OathTabBar(tab: $tab, overDark: tab == .run)
                    .padding(.bottom, 2)
                    .background(alignment: .bottom) {
                        // Content fades out above the bar instead of running on under its glass.
                        LinearGradient(stops: [.init(color: tab.ground.opacity(0), location: 0),
                                               .init(color: tab.ground, location: 0.45)],
                                       startPoint: .top, endPoint: .bottom)
                            .padding(.top, -32)
                            .ignoresSafeArea(edges: .bottom)
                            .allowsHitTesting(false)
                            .animation(.easeInOut(duration: 0.25), value: tab)
                    }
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
