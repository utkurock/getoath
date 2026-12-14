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
        .task {
            while !Task.isCancelled {
                await model.refresh()
                try? await Task.sleep(for: .seconds(20))
            }
        }
    }
}

enum Tab: String, CaseIterable {
    case today, pools, run, wallet

    var icon: String {
        switch self {
        case .today: return "bolt"
        case .pools: return "square.3.layers.3d"
        case .run: return "play"
        case .wallet: return "wallet.bifold"
        }
    }
}

struct MainTabs: View {
    @Environment(AppModel.self) private var model
    @State private var tab: Tab = .today
    @State private var pairing: URL?

    var body: some View {
        VStack(spacing: 0) {
            Group {
                switch tab {
                case .today: TodayView(tab: $tab)
                case .pools: NavigationStack { PoolsView() }
                case .run: RunView()
                case .wallet: NavigationStack { WalletView() }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)

            HStack(spacing: 0) {
                ForEach(Tab.allCases, id: \.self) { item in
                    Button {
                        tab = item
                    } label: {
                        VStack(spacing: 6) {
                            Image(systemName: item.icon).font(.system(size: 18, weight: .semibold))
                            Mono(item.rawValue, size: 11)
                        }
                        .frame(maxWidth: .infinity, minHeight: 64)
                        .foregroundStyle(tab == item ? Color.white : Color.ink)
                        .background(tab == item ? Color.ink : Color.clear, in: Slant(inset: 10))
                    }
                    .accessibilityLabel(item.rawValue.capitalized)
                    .accessibilityAddTraits(tab == item ? .isSelected : [])
                }
            }
            .padding(.horizontal, 12)
            .padding(.top, 10)
            .background(Color.white.overlay(alignment: .top) { Rectangle().fill(Color.ink).frame(height: 2) })
        }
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
