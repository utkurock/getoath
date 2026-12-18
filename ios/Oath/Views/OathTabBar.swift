import SwiftUI

/// OATH's own navigation: a slanted Liquid Glass slab with an ink-tinted glass marker
/// that slides between tabs, mono labels, and a lighter look over dark screens.
struct OathTabBar: View {
    /// Space content keeps free under the bar: the bar itself and a gap above it.
    static let reservedHeight: CGFloat = 92

    @Binding var tab: AppTab
    /// The screen behind is dark (the run screen), so labels turn white.
    var overDark = false
    @Namespace private var marker
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(spacing: 2) {
            ForEach(AppTab.allCases, id: \.self) { item in
                let selected = item == tab
                Button {
                    withAnimation(reduceMotion ? nil : .spring(duration: 0.45, bounce: 0.28)) { tab = item }
                } label: {
                    VStack(spacing: 5) {
                        Image(systemName: selected ? item.selectedIcon : item.icon)
                            .font(.system(size: 18, weight: .semibold))
                            .contentTransition(.symbolEffect(.replace))
                            .symbolEffect(.bounce, value: selected)
                            .frame(height: 22)
                        if selected {
                            Text(item.rawValue.uppercased())
                                .font(.mono(10, .medium))
                                .tracking(1.4)
                                .transition(.opacity.combined(with: .scale(scale: 0.8)))
                        }
                    }
                    .foregroundStyle(overDark ? Color.white : selected ? Color.paper : Color.ink)
                    .frame(maxWidth: .infinity)
                    .frame(height: 54)
                    .background {
                        if selected {
                            Slant(inset: 10)
                                .fill(Color.ink.opacity(0.001))
                                .liquidGlass(in: Slant(inset: 10), tint: overDark ? .signal : .ink, interactive: true)
                                .matchedGeometryEffect(id: "marker", in: marker)
                        }
                    }
                    .contentShape(Slant(inset: 10))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(item.rawValue.capitalized)
                .accessibilityAddTraits(selected ? .isSelected : [])
            }
        }
        .padding(6)
        .liquidGlass(in: Slant(inset: 16), tint: overDark ? Color.night.opacity(0.35) : Color.paper.opacity(0.25))
        .overlay(Slant(inset: 16).stroke(overDark ? Color.white.opacity(0.12) : Color.ink.opacity(0.08), lineWidth: 1))
        .shadow(color: .black.opacity(overDark ? 0.4 : 0.12), radius: 18, y: 8)
        .padding(.horizontal, 14)
        .sensoryFeedback(.selection, trigger: tab)
    }
}
