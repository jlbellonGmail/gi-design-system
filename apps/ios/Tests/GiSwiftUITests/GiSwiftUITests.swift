import XCTest
import GiTokens
@testable import GiSwiftUI

final class GiSwiftUITests: XCTestCase {
    private func luminance(_ c: GiColor) -> Double {
        func ch(_ v: Double) -> Double { v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
        return 0.2126 * ch(c.red) + 0.7152 * ch(c.green) + 0.0722 * ch(c.blue)
    }
    private func contrast(_ a: GiColor, _ b: GiColor) -> Double { let (x, y) = (max(luminance(a), luminance(b)), min(luminance(a), luminance(b))); return (x + 0.05) / (y + 0.05) }

    func testFourColorContextsMapToTheGeneratedThemes() {
        XCTAssertEqual(giColors(GiContext()), GiTheme.light)
        XCTAssertEqual(giColors(GiContext(highContrast: true)), GiTheme.lightHigh)
        XCTAssertEqual(giColors(GiContext(dark: true)), GiTheme.dark)
        XCTAssertEqual(giColors(GiContext(dark: true, highContrast: true)), GiTheme.darkHigh)
    }

    func testPrimaryActionPairsMeetWCAGInEveryContext() {
        for ctx in [GiContext(), GiContext(highContrast: true), GiContext(dark: true), GiContext(dark: true, highContrast: true)] {
            let c = giColors(ctx)
            XCTAssertGreaterThanOrEqual(contrast(c.sysColorActionPrimaryForeground, c.sysColorActionPrimaryBackground), 4.5)
            XCTAssertGreaterThanOrEqual(contrast(c.sysColorActionPrimaryBorder, c.sysColorSurfaceDefault), 3.0)
        }
    }

    func testApprovedIdentityAndMotion() {
        XCTAssertEqual(GiTheme.light.sysColorActionPrimaryBackground, GiColor(argb: 0xFFC8102E)) // GI Crimson (DESIGN-02)
        XCTAssertEqual(giControlTransitionSeconds(GiContext()), 0.15, accuracy: 1e-9)
        XCTAssertEqual(giControlTransitionSeconds(GiContext(reducedMotion: true)), 0)
        XCTAssertGreaterThanOrEqual(GiTheme.Base.sysSizeControlHeight, 44)
    }
}
