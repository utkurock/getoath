import SwiftUI

// OATH's own sheets, dialogs and small controls, used in place of the system's alerts and menus.

/// A bottom sheet on the page ground with square corners and a slanted grabber.
private struct BrandSheet: ViewModifier {
    let detents: Set<PresentationDetent>

    func body(content: Content) -> some View {
        content
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .padding(.top, 14)
            .overlay(alignment: .top) {
                Slant(inset: 3).fill(Color.ink.opacity(0.3)).frame(width: 42, height: 5).padding(.top, 9)
            }
            .foregroundStyle(Color.ink)
            .tint(Color.ink)
            .presentationDetents(detents)
            .presentationDragIndicator(.hidden)
            .presentationBackground(Color.paper)
            .presentationCornerRadius(0)
    }
}

extension View {
    func brandSheet(_ detents: Set<PresentationDetent> = [.medium]) -> some View {
        modifier(BrandSheet(detents: detents))
    }
}

/// The underlined text button that sits under a slanted one.
struct QuietButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body(16, .semibold))
            .underline()
            .foregroundStyle(Color.ink)
            .frame(maxWidth: .infinity, minHeight: 40)
            .contentShape(Rectangle())
            .opacity(configuration.isPressed ? 0.5 : 1)
    }
}

/// A question with one action, in place of a system alert.
struct BrandDialog: View {
    let title: String
    let message: String
    let action: String
    var destructive = false
    var cancel: String? = "Cancel"
    let onAction: () -> Void
    var onCancel: (() -> Void)?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Display(title, size: 56, rise: true)
            Text(message).font(.body(16))
            Spacer(minLength: 12)
            Button(action) {
                dismiss()
                onAction()
            }
            .buttonStyle(SlantButtonStyle(background: destructive ? .signal : .ink, foreground: destructive ? .white : .paper))
            if let cancel {
                Button(cancel) {
                    if let onCancel { onCancel() } else { dismiss() }
                }
                .buttonStyle(QuietButtonStyle())
            }
        }
        .padding(24)
    }
}

/// A row of slanted options, in place of a segmented control.
struct SlantPicker<Value: Hashable>: View {
    let options: [(Value, String)]
    @Binding var selection: Value

    var body: some View {
        HStack(spacing: 6) {
            ForEach(options, id: \.0) { value, label in
                let selected = value == selection
                Button {
                    withAnimation(.snappy) { selection = value }
                } label: {
                    Caps(label, size: 11)
                        .frame(maxWidth: .infinity, minHeight: 38)
                        .foregroundStyle(selected ? Color.paper : Color.ink)
                        .background(selected ? Color.ink : Color.clear, in: Slant(inset: 8))
                        .overlay(Slant(inset: 8).stroke(Color.ink, lineWidth: 1.5))
                        .contentShape(Slant(inset: 8))
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(selected ? .isSelected : [])
            }
        }
        .sensoryFeedback(.selection, trigger: selection)
    }
}

/// Light, dark, or whatever the phone uses.
enum Appearance: String, CaseIterable {
    case system, light, dark

    static let key = "appearance"

    var scheme: ColorScheme? {
        switch self {
        case .system: return nil
        case .light: return .light
        case .dark: return .dark
        }
    }
}

/// Back arrow in the brand's glass chip.
struct BackChip: View {
    var dark = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "arrow.left")
                .font(.system(size: 17, weight: .bold))
                .foregroundStyle(dark ? Color.white : Color.ink)
                .glassChip(dark: dark)
        }
        .accessibilityLabel("Back")
    }
}

/// Full-screen camera with a framed target, for the code shown on the web.
struct ScanSheet: View {
    let onCode: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    /// Whether OATH may use the camera; nil until the system's question is answered.
    @State private var cameraAllowed: Bool?

    var body: some View {
        ZStack {
            Color.night.ignoresSafeArea()
            if cameraAllowed == true { viewfinder }

            VStack(alignment: .leading) {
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
                Spacer()
                if cameraAllowed == false {
                    // Turned down once, the system does not ask again: only Settings can turn it back on.
                    Display("Camera\nis off.", size: 56, rise: true)
                    Text("OATH needs the camera to scan the code on the web. Turn it on in Settings.")
                        .font(.body(15))
                        .fixedSize(horizontal: false, vertical: true)
                    Button("Open Settings") {
                        if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                    }
                    .buttonStyle(SlantButtonStyle(background: .signal, foreground: .white))
                    .padding(.top, 10)
                } else {
                    Display("Scan the\ncode.", size: 56, rise: true)
                    Caps("getoath.run/app · Link iPhone", size: 11).foregroundStyle(Color.mutedDark)
                }
            }
            .foregroundStyle(.white)
            .padding(24)
        }
        .task { cameraAllowed = await ScannerView.cameraAllowed() }
    }

    /// The camera, dimmed outside a framed square.
    private var viewfinder: some View {
        ZStack {
            ScannerView(onCode: onCode).ignoresSafeArea()
            GeometryReader { geo in
                let side = min(geo.size.width - 80, 300)
                let frame = CGRect(x: (geo.size.width - side) / 2, y: (geo.size.height - side) / 2, width: side, height: side)
                ZStack {
                    Color.night.opacity(0.6)
                        .mask {
                            Rectangle()
                                .overlay(Rectangle().frame(width: frame.width, height: frame.height)
                                    .position(x: frame.midX, y: frame.midY).blendMode(.destinationOut))
                                .compositingGroup()
                        }
                    Corners()
                        .stroke(Color.signal, style: StrokeStyle(lineWidth: 4, lineCap: .square))
                        .frame(width: frame.width, height: frame.height)
                        .position(x: frame.midX, y: frame.midY)
                }
            }
            .ignoresSafeArea()
            .allowsHitTesting(false)
        }
    }
}

/// Four corner brackets of a viewfinder.
private struct Corners: Shape {
    func path(in rect: CGRect) -> Path {
        let l = min(rect.width, rect.height) * 0.14
        return Path { p in
            for (corner, dx, dy) in [(CGPoint(x: rect.minX, y: rect.minY), 1.0, 1.0),
                                     (CGPoint(x: rect.maxX, y: rect.minY), -1.0, 1.0),
                                     (CGPoint(x: rect.minX, y: rect.maxY), 1.0, -1.0),
                                     (CGPoint(x: rect.maxX, y: rect.maxY), -1.0, -1.0)] {
                p.move(to: CGPoint(x: corner.x, y: corner.y + dy * l))
                p.addLine(to: corner)
                p.addLine(to: CGPoint(x: corner.x + dx * l, y: corner.y))
            }
        }
    }
}

