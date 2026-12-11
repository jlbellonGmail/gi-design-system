// SwiftUI binding of the GI tokens. Values come only from the generated GiTheme enum: this file maps them to
// SwiftUI types and never restates a color, size or duration. The mapping (no SwiftUI) also builds on Linux.
import GiTokens

/// Context axes of the GI themes (the same as data-gi-scheme / data-gi-contrast / data-gi-motion on the web).
public struct GiContext: Equatable, Sendable {
    public var dark: Bool, highContrast: Bool, reducedMotion: Bool
    public init(dark: Bool = false, highContrast: Bool = false, reducedMotion: Bool = false) { self.dark = dark; self.highContrast = highContrast; self.reducedMotion = reducedMotion }
}

public func giColors(_ c: GiContext) -> GiThemeColors {
    switch (c.dark, c.highContrast) {
    case (true, true): return GiTheme.darkHigh
    case (true, false): return GiTheme.dark
    case (false, true): return GiTheme.lightHigh
    case (false, false): return GiTheme.light
    }
}

/// Control transition in seconds; the reduced-motion layer (0) when the user or the OS asked for it.
public func giControlTransitionSeconds(_ c: GiContext) -> Double {
    (c.reducedMotion ? GiTheme.ReducedMotion.compButtonTransition : GiTheme.Base.compButtonTransition).durationMs / 1000
}

#if canImport(SwiftUI)
import SwiftUI

public extension Color {
    init(gi: GiColor) { self.init(.sRGB, red: gi.red, green: gi.green, blue: gi.blue, opacity: gi.alpha) }
}

/// Context from the environment: color scheme, Increase Contrast and Reduce Motion of the OS.
public struct GiThemeReader<Content: View>: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.colorSchemeContrast) private var contrast
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private let content: (GiContext) -> Content
    public init(@ViewBuilder content: @escaping (GiContext) -> Content) { self.content = content }
    public var body: some View { content(GiContext(dark: scheme == .dark, highContrast: contrast == .increased, reducedMotion: reduceMotion)) }
}

/// Primary action: approved fill and label, its own border token (>= 3:1 on the surfaces), at least the control
/// height. The label carries the meaning; color never does it alone.
public struct GiPrimaryButtonStyle: ButtonStyle {
    let context: GiContext
    public init(_ context: GiContext) { self.context = context }
    public func makeBody(configuration: Configuration) -> some View {
        let c = giColors(context)
        let shape = RoundedRectangle(cornerRadius: GiTheme.Base.compButtonRadius)
        configuration.label
            .font(.system(size: GiTheme.Base.compButtonLabel.fontSize, weight: .medium))
            .foregroundStyle(Color(gi: c.sysColorActionPrimaryForeground))
            .padding(.horizontal, GiTheme.Base.compButtonPaddingInline)
            .frame(minHeight: GiTheme.Base.sysSizeControlHeight)
            .background(shape.fill(Color(gi: configuration.isPressed ? c.sysColorActionPrimaryBackgroundPressed : c.sysColorActionPrimaryBackground)))
            .overlay(shape.stroke(Color(gi: c.sysColorActionPrimaryBorder), lineWidth: 1))
            .animation(.easeOut(duration: giControlTransitionSeconds(context)), value: configuration.isPressed)
    }
}
#endif
