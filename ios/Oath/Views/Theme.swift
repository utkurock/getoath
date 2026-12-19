import SwiftUI

extension Color {
    /// Text, strokes and inverted fills: near-black in light mode, paper in dark mode.
    static let ink = Color(light: 0x0E0E0E, dark: 0xF1F0ED)
    /// Page ground.
    static let paper = Color(light: 0xF1F0ED, dark: 0x0A0A0A)
    /// Cards and sheets that sit on the page.
    static let surface = Color(light: 0xFFFFFF, dark: 0x101010)
    static let paper2 = Color(light: 0xE6E5E1, dark: 0x232323)
    static let line = Color(light: 0xD6D5D1, dark: 0x2B2B2B)
    /// The dark slab behind topo headers. It stays dark in both modes, a step above the page in dark mode.
    static let slab = Color(light: 0x0E0E0E, dark: 0x1E1E1E)
    /// Near-black that never changes, for text on white buttons over a slab.
    static let night = Color(hex: 0x0E0E0E)
    static let signal = Color(red: 1, green: 0.29, blue: 0.11)
    /// Money in and money lost, as on the web.
    static let gain = Color(light: 0x12924A, dark: 0x3CCF7A)
    static let loss = Color(light: 0xD92D2D, dark: 0xFF5A5A)
    static let mutedDark = Color(white: 0.55)

    init(hex: UInt32) {
        self.init(uiColor: UIColor(hex: hex))
    }

    init(light: UInt32, dark: UInt32) {
        self.init(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light) })
    }
}

private extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat(hex >> 16 & 0xFF) / 255, green: CGFloat(hex >> 8 & 0xFF) / 255,
                  blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}

extension Font {
    /// Barlow Condensed ExtraBold Italic, the display face of the brand.
    static func display(_ size: CGFloat) -> Font {
        .custom("BarlowCondensed-ExtraBoldItalic", fixedSize: size)
    }

    /// Jeko, the brand's face for everything but display type. It is licensed separately; without its files
    /// the app falls back to Poppins, as the web does.
    static func body(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        .custom(faceName(weight), size: size, relativeTo: .body)
    }

    /// Small uppercase labels and figures, in Jeko like the web's `.mono` labels.
    static func caps(_ size: CGFloat = 12, _ weight: Font.Weight = .regular) -> Font {
        .custom(faceName(weight), size: size, relativeTo: .caption)
    }

    static func faceName(_ weight: Font.Weight) -> String {
        let strong = [.medium, .semibold, .bold, .heavy, .black].contains(weight)
        if hasJeko { return strong ? "Jeko-Bold" : "JekoDEMO-Medium" }
        switch weight {
        case .semibold, .bold, .heavy, .black: return "Poppins-SemiBold"
        case .medium: return "Poppins-Medium"
        default: return "Poppins-Regular"
        }
    }

    private static let hasJeko = UIFont(name: "Jeko-Bold", size: 12) != nil && UIFont(name: "JekoDEMO-Medium", size: 12) != nil
}

struct Display: View {
    let text: String
    var size: CGFloat = 40
    /// Lines rise in one after another when the view appears.
    var rise = false
    init(_ text: String, size: CGFloat = 40, rise: Bool = false) {
        self.text = text
        self.size = size
        self.rise = rise
    }

    var body: some View {
        // One Text per line keeps the tight leading of the reference.
        VStack(alignment: .leading, spacing: -size * 0.3) {
            ForEach(Array(text.uppercased().split(separator: "\n").enumerated()), id: \.offset) { index, line in
                Text(line)
                    .font(.display(size))
                    .minimumScaleFactor(0.5)
                    .lineLimit(1)
                    .rise(rise ? Double(index) * 0.1 : nil)
            }
        }
    }
}

/// A small uppercase label with wide tracking.
struct Caps: View {
    let text: String
    var size: CGFloat = 12
    init(_ text: String, size: CGFloat = 12) {
        self.text = text
        self.size = size
    }

    var body: some View {
        Text(text.uppercased()).font(.caps(size)).tracking(size * 0.12)
    }
}

/// The Stellar Lumens or USDC mark. XLM takes the text colour, USDC keeps its own blue.
struct AssetIcon: View {
    let asset: Asset
    var size: CGFloat = 24

    var body: some View {
        Image(asset.rawValue)
            .resizable()
            .scaledToFit()
            .frame(width: size, height: size)
            .accessibilityLabel(asset.rawValue)
    }
}

/// Parallelogram used for buttons, tabs and badges.
struct Slant: Shape {
    var inset: CGFloat = 12
    func path(in rect: CGRect) -> Path {
        Path { p in
            p.move(to: CGPoint(x: rect.minX + inset, y: rect.minY))
            p.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
            p.addLine(to: CGPoint(x: rect.maxX - inset, y: rect.maxY))
            p.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
            p.closeSubpath()
        }
    }
}

/// A rectangle whose bottom edge rises to the right.
struct SlantBottom: Shape {
    var drop: CGFloat = 40
    func path(in rect: CGRect) -> Path {
        Path { p in
            p.move(to: .zero)
            p.addLine(to: CGPoint(x: rect.maxX, y: 0))
            p.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY - drop))
            p.addLine(to: CGPoint(x: 0, y: rect.maxY))
            p.closeSubpath()
        }
    }
}

struct SlantButtonStyle: ButtonStyle {
    var background: Color = .ink
    var foreground: Color = .paper
    var height: CGFloat = 64

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.display(26))
            .textCase(.uppercase)
            .frame(maxWidth: .infinity, minHeight: height)
            .foregroundStyle(foreground)
            .background(background, in: Slant(inset: 16))
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .offset(x: configuration.isPressed ? 3 : 0)
            .animation(.spring(duration: 0.25, bounce: 0.4), value: configuration.isPressed)
            .sensoryFeedback(.impact(weight: .light), trigger: configuration.isPressed) { _, pressed in pressed }
    }
}

/// Contour lines behind dark headers. They drift slowly while orange runners trace a few of them.
struct Topo: View {
    var seed: Double = 1
    var opacity: Double = 0.14
    var animated = true
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        Group {
            if animated && !reduceMotion {
                TimelineView(.animation(minimumInterval: 1 / 30)) { context in
                    canvas(time: context.date.timeIntervalSinceReferenceDate)
                }
            } else {
                canvas(time: nil)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func canvas(time: Double?) -> some View {
        Canvas { ctx, size in
            let t = time ?? 0
            // Slow drift: a few points of travel and a sliver of rotation.
            if time != nil {
                ctx.translateBy(x: CGFloat(sin(t / 9) * 10), y: CGFloat(cos(t / 11) * 7))
                ctx.rotate(by: .degrees(sin(t / 17) * 1.2))
            }
            var runners: [Path] = []
            let centers = [(size.width * 0.8, size.height * 0.35, 14), (size.width * 0.1, size.height * 0.95, 10)]
            for (n, (cx, cy, rings)) in centers.enumerated() {
                for k in 1...rings {
                    let path = contour(cx: cx, cy: cy, k: k)
                    ctx.stroke(path, with: .color(.white.opacity(opacity)), lineWidth: 1)
                    if time != nil, (n == 0 && (k == 4 || k == 9)) || (n == 1 && k == 6) { runners.append(path) }
                }
            }
            guard time != nil else { return }
            var glow = ctx
            glow.addFilter(.shadow(color: Color.signal.opacity(0.9), radius: 5))
            for (i, path) in runners.enumerated() {
                let head = (t / Double(10 + i * 4) + Double(i) * 0.37).truncatingRemainder(dividingBy: 1)
                let tail = head - 0.05
                let segment = tail >= 0
                    ? path.trimmedPath(from: tail, to: head)
                    : Path { p in
                        p.addPath(path.trimmedPath(from: 1 + tail, to: 1))
                        p.addPath(path.trimmedPath(from: 0, to: head))
                    }
                glow.stroke(segment, with: .color(.signal), style: StrokeStyle(lineWidth: 2.2, lineCap: .round))
            }
        }
    }

    private func contour(cx: CGFloat, cy: CGFloat, k: Int) -> Path {
        let r = Double(k) * 26
        var path = Path()
        for i in 0...72 {
            let a = Double(i) / 72 * .pi * 2
            let rr = r * (1 + 0.16 * sin(3 * a + seed + Double(k) * 0.35) + 0.07 * sin(5 * a + Double(k) * 0.8 + seed * 2))
            let pt = CGPoint(x: cx + rr * cos(a) * 1.35, y: cy + rr * sin(a))
            i == 0 ? path.move(to: pt) : path.addLine(to: pt)
        }
        return path
    }
}

/// A running-track lane whose path starts at the left end of the top straight and runs clockwise.
struct Stadium: Shape {
    var inset: CGFloat = 0
    func path(in rect: CGRect) -> Path {
        let r = rect.insetBy(dx: inset, dy: inset)
        let radius = r.height / 2
        return Path { p in
            p.move(to: CGPoint(x: r.minX + radius, y: r.minY))
            p.addLine(to: CGPoint(x: r.maxX - radius, y: r.minY))
            p.addArc(center: CGPoint(x: r.maxX - radius, y: r.midY), radius: radius,
                     startAngle: .degrees(-90), endAngle: .degrees(90), clockwise: false)
            p.addLine(to: CGPoint(x: r.minX + radius, y: r.maxY))
            p.addArc(center: CGPoint(x: r.minX + radius, y: r.midY), radius: radius,
                     startAngle: .degrees(90), endAngle: .degrees(270), clockwise: false)
        }
    }
}

/// Running-track progress: white laps done, grey to go, orange mark at the start line.
struct TrackProgress: View {
    let progress: Double
    private let lanes: [CGFloat] = [0, 9, 18]

    var body: some View {
        GeometryReader { geo in
            let p = min(max(progress, 0), 1)
            ZStack(alignment: .topLeading) {
                ForEach(lanes, id: \.self) { inset in
                    Stadium(inset: inset).stroke(Color(white: 0.23), lineWidth: 4)
                    Stadium(inset: inset).trim(from: 0, to: p).stroke(Color.white, lineWidth: 4)
                }
                Rectangle()
                    .fill(Color.signal)
                    .frame(width: 5, height: 30)
                    .offset(x: geo.size.height / 2 - 2.5, y: -6)
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .accessibilityLabel("\(Int(progress * 100)) percent of goal")
    }
}

// MARK: Liquid Glass

extension View {
    /// Liquid Glass on iOS 26 and later, a thin material before it.
    @ViewBuilder
    func liquidGlass<S: Shape>(in shape: S, tint: Color? = nil, interactive: Bool = false) -> some View {
        if #available(iOS 26.0, *) {
            glassEffect(Glass.regular.tint(tint).interactive(interactive), in: shape)
        } else {
            background(tint.map { AnyShapeStyle($0) } ?? AnyShapeStyle(.ultraThinMaterial), in: shape)
        }
    }

    /// Glass button on iOS 26 and later; the slanted brand button before it.
    @ViewBuilder
    func glassButton(prominent: Bool = false, tint: Color = .ink, fallback: SlantButtonStyle = SlantButtonStyle()) -> some View {
        if #available(iOS 26.0, *) {
            if prominent {
                buttonStyle(.glassProminent).tint(tint).controlSize(.extraLarge)
            } else {
                buttonStyle(.glass).controlSize(.extraLarge)
            }
        } else {
            buttonStyle(fallback)
        }
    }

    /// Groups nearby glass shapes so they blend and morph together on iOS 26 and later.
    @ViewBuilder
    func glassGroup(spacing: CGFloat = 12) -> some View {
        if #available(iOS 26.0, *) {
            GlassEffectContainer(spacing: spacing) { self }
        } else {
            self
        }
    }
}

// MARK: Motion

/// Fades and slides a view up into place when it first appears.
private struct RiseIn: ViewModifier {
    let delay: Double
    @State private var shown = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .opacity(shown || reduceMotion ? 1 : 0)
            .offset(y: shown || reduceMotion ? 0 : 18)
            .onAppear {
                withAnimation(.spring(duration: 0.7, bounce: 0.25).delay(delay)) { shown = true }
            }
    }
}

/// Fades in and out forever, for "live" markers.
private struct Blink: ViewModifier {
    let active: Bool
    @State private var dim = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .opacity(active && dim ? 0.25 : 1)
            .onAppear {
                guard active, !reduceMotion else { return }
                withAnimation(.easeInOut(duration: 0.6).repeatForever()) { dim = true }
            }
    }
}

extension View {
    /// Rises into place after `delay` seconds; nil leaves the view still.
    @ViewBuilder
    func rise(_ delay: Double?) -> some View {
        if let delay { modifier(RiseIn(delay: delay)) } else { self }
    }

    func blinking(_ active: Bool = true) -> some View { modifier(Blink(active: active)) }
}

/// Display number that counts up to its value when the value changes under an animation.
struct CountingNumber: View, Animatable {
    var value: Double
    var decimals = 0
    var prefix = ""
    var suffix = ""
    var size: CGFloat = 40

    var animatableData: Double {
        get { value }
        set { value = newValue }
    }

    var body: some View {
        Text(prefix + String(format: "%.\(decimals)f", value) + suffix)
            .font(.display(size))
            .monospacedDigit()
            .lineLimit(1)
            .minimumScaleFactor(0.5)
    }
}

/// Small slanted Liquid Glass control: back button, balance, menus.
struct GlassChip: ViewModifier {
    var dark = false

    func body(content: Content) -> some View {
        content
            .padding(.horizontal, 18)
            .frame(minWidth: 52, minHeight: 40)
            .liquidGlass(in: Slant(inset: 9), tint: dark ? Color.white.opacity(0.12) : nil, interactive: true)
            .overlay(Slant(inset: 9).stroke(dark ? Color.white.opacity(0.25) : Color.ink.opacity(0.85), lineWidth: 1.5))
    }
}

extension View {
    func glassChip(dark: Bool = false) -> some View { modifier(GlassChip(dark: dark)) }
}
