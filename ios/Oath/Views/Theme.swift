import SwiftUI

extension Color {
    static let ink = Color(red: 0.055, green: 0.055, blue: 0.055)
    static let ink2 = Color(red: 0.11, green: 0.11, blue: 0.11)
    static let paper = Color(red: 0.945, green: 0.941, blue: 0.929)
    static let paper2 = Color(red: 0.9, green: 0.898, blue: 0.882)
    static let line = Color(red: 0.84, green: 0.835, blue: 0.82)
    static let signal = Color(red: 1, green: 0.29, blue: 0.11)
    static let mutedDark = Color(white: 0.55)
}

extension Font {
    /// Barlow Condensed ExtraBold Italic, the display face of the brand.
    static func display(_ size: CGFloat) -> Font {
        .custom("BarlowCondensed-ExtraBoldItalic", fixedSize: size)
    }

    /// Inter, for body copy.
    static func inter(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        let name = switch weight {
        case .semibold, .bold, .heavy, .black: "Inter-SemiBold"
        case .medium: "Inter-Medium"
        default: "Inter-Regular"
        }
        return .custom(name, size: size, relativeTo: .body)
    }

    /// IBM Plex Mono, for labels and numbers.
    static func mono(_ size: CGFloat = 12, _ weight: Font.Weight = .regular) -> Font {
        .custom(weight == .regular ? "IBMPlexMono-Regular" : "IBMPlexMono-Medium", size: size, relativeTo: .caption)
    }
}

struct Display: View {
    let text: String
    var size: CGFloat = 40
    init(_ text: String, size: CGFloat = 40) {
        self.text = text
        self.size = size
    }

    var body: some View {
        // One Text per line keeps the tight leading of the reference.
        VStack(alignment: .leading, spacing: -size * 0.3) {
            ForEach(Array(text.uppercased().split(separator: "\n").enumerated()), id: \.offset) { _, line in
                Text(line).font(.display(size)).minimumScaleFactor(0.5).lineLimit(1)
            }
        }
    }
}

struct Mono: View {
    let text: String
    var size: CGFloat = 12
    init(_ text: String, size: CGFloat = 12) {
        self.text = text
        self.size = size
    }

    var body: some View {
        Text(text.uppercased()).font(.mono(size)).tracking(1.4)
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
    var foreground: Color = .white
    var height: CGFloat = 64

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.display(26))
            .textCase(.uppercase)
            .frame(maxWidth: .infinity, minHeight: height)
            .foregroundStyle(foreground)
            .background(background, in: Slant(inset: 16))
            .opacity(configuration.isPressed ? 0.8 : 1)
            .offset(x: configuration.isPressed ? 2 : 0)
    }
}

/// Contour lines behind dark headers.
struct Topo: View {
    var seed: Double = 1
    var opacity: Double = 0.14

    var body: some View {
        Canvas { ctx, size in
            for (cx, cy, rings) in [(size.width * 0.8, size.height * 0.35, 14), (size.width * 0.1, size.height * 0.95, 10)] {
                for k in 1...rings {
                    let r = Double(k) * 26
                    var path = Path()
                    for i in 0...72 {
                        let a = Double(i) / 72 * .pi * 2
                        let rr = r * (1 + 0.16 * sin(3 * a + seed + Double(k) * 0.35) + 0.07 * sin(5 * a + Double(k) * 0.8 + seed * 2))
                        let pt = CGPoint(x: cx + rr * cos(a) * 1.35, y: cy + rr * sin(a))
                        i == 0 ? path.move(to: pt) : path.addLine(to: pt)
                    }
                    ctx.stroke(path, with: .color(.white.opacity(opacity)), lineWidth: 1)
                }
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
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

    @ViewBuilder
    func minimizingTabBar() -> some View {
        if #available(iOS 26.0, *) {
            tabBarMinimizeBehavior(.onScrollDown)
        } else {
            self
        }
    }
}
