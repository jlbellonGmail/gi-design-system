// Linux check of the SwiftUI binding mapping (apps/ios/Sources/GiSwiftUI; SwiftUI itself is excluded by canImport):
// apps/ios/Tests, without XCTest. Built by scripts/native/run.mjs; iOS/SwiftUI stays BLOCKED without macOS.
#if canImport(Glibc)
import Glibc
#endif
var failures = 0
func check(_ ok: Bool, _ what: String) { if !ok { failures += 1; print("FAIL \(what)") } }
func lum(_ c: GiColor) -> Double { func ch(_ v: Double) -> Double { v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * ch(c.red) + 0.7152 * ch(c.green) + 0.0722 * ch(c.blue) }
func contrast(_ a: GiColor, _ b: GiColor) -> Double { (max(lum(a), lum(b)) + 0.05) / (min(lum(a), lum(b)) + 0.05) }
check(giColors(GiContext()) == GiTheme.light, "light")
check(giColors(GiContext(highContrast: true)) == GiTheme.lightHigh, "lightHigh")
check(giColors(GiContext(dark: true)) == GiTheme.dark, "dark")
check(giColors(GiContext(dark: true, highContrast: true)) == GiTheme.darkHigh, "darkHigh")
for ctx in [GiContext(), GiContext(highContrast: true), GiContext(dark: true), GiContext(dark: true, highContrast: true)] {
  let c = giColors(ctx)
  check(contrast(c.sysColorActionPrimaryForeground, c.sysColorActionPrimaryBackground) >= 4.5, "label \(ctx)")
  check(contrast(c.sysColorActionPrimaryBorder, c.sysColorSurfaceDefault) >= 3.0, "border \(ctx)")
}
check(GiTheme.light.sysColorActionPrimaryBackground == GiColor(argb: 0xFFC8102E), "GI Crimson")
check(abs(giControlTransitionSeconds(GiContext()) - 0.15) < 1e-9, "motion standard")
check(giControlTransitionSeconds(GiContext(reducedMotion: true)) == 0, "motion reduced")
print("swiftui-binding mapping: checks=13 failures=\(failures)")
exit(failures == 0 ? 0 : 1)
