// Instrumented on an Android emulator (scripts/native/android.mjs): the binding renders the generated token values
// in the four color contexts. Pixels are read back from the screen, not from the token objects.
package org.gi.design.compose

import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.gi.design.tokens.GiTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import kotlin.math.abs
import kotlin.math.pow

@RunWith(AndroidJUnit4::class)
class GiComposeTest {
    @get:Rule val rule = createComposeRule()

    private val contexts = listOf(GiContext(), GiContext(highContrast = true), GiContext(dark = true), GiContext(dark = true, highContrast = true))

    private fun luminance(c: Color): Double {
        fun ch(v: Float) = if (v <= 0.04045f) v / 12.92 else ((v + 0.055) / 1.055).pow(2.4)
        return 0.2126 * ch(c.red) + 0.7152 * ch(c.green) + 0.0722 * ch(c.blue)
    }
    private fun contrast(a: Color, b: Color): Double { val (x, y) = listOf(luminance(a), luminance(b)).sortedDescending(); return (x + 0.05) / (y + 0.05) }
    private fun close(a: Color, b: Color, ctx: String) = assertTrue("$ctx: rendered $a, token $b", abs(a.red - b.red) < 0.02f && abs(a.green - b.green) < 0.02f && abs(a.blue - b.blue) < 0.02f)

    @Test
    fun primaryButtonRendersTheTokensInTheFourColorContexts() {
        var ctx by mutableStateOf(contexts[0])
        var clicks = 0
        rule.setContent {
            GiComposeTheme(ctx) { GiSurface(Modifier.testTag("surface")) { GiPrimaryButton("Registrar cobro", Modifier.padding(24.dp).testTag("primary")) { clicks++ } } }
        }
        for (c in contexts) {
            ctx = c
            rule.waitForIdle()
            val name = "dark=${c.dark} high=${c.highContrast}"
            val colors = giColors(c)
            val node = rule.onNodeWithTag("primary")
            node.assertHasClickAction().assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button))
            rule.onNodeWithText("Registrar cobro").assertExists() // the meaning is in the label
            val b = node.getBoundsInRoot()
            assertTrue("$name: height ${b.bottom - b.top} >= control height", (b.bottom - b.top) >= GiTheme.Base.sysSizeControlHeight.dp - 0.5.dp)
            val px = node.captureToImage().toPixelMap()
            val y = px.height / 2
            // Fill between the border and the label, and the border itself; surface just outside the button.
            close(px[px.width / 12, y / 2], giColor(colors.sysColorActionPrimaryBackground), "$name fill")
            close(px[0, y], giColor(colors.sysColorActionPrimaryBorder), "$name border")
            // Surface sampled in the 24 dp margin right of the button, mid-height: the top rows of a capture can sit
            // under the test activity's bar shadow (seen on API 31: #EEEEEE-#F4F4F4 at y = 2..4).
            val surfaceMap = rule.onNodeWithTag("surface").captureToImage().toPixelMap()
            val surfacePx = surfaceMap[surfaceMap.width - 6, surfaceMap.height / 2]
            close(surfacePx, giColor(colors.sysColorSurfaceDefault), "$name surface")
            // The rendered pairs meet WCAG: label 4.5:1 on the fill, border 3:1 on the surface (1.4.11).
            assertTrue("$name label", contrast(giColor(colors.sysColorActionPrimaryForeground), px[px.width / 12, y / 2]) >= 4.5)
            assertTrue("$name border", contrast(px[0, y], surfacePx) >= 3.0)
        }
        rule.onNodeWithTag("primary").performClick()
        rule.waitForIdle()
        assertEquals(1, clicks)
    }

    @Test
    fun approvedIdentityValuesReachTheDevice() {
        // GI Crimson #C8102E with white label in light (DESIGN-02, approved 10/12/2026).
        assertEquals(0xFFC8102EL, GiTheme.light.sysColorActionPrimaryBackground)
        assertEquals(0xFFFFFFFFL, GiTheme.light.sysColorActionPrimaryForeground)
        assertEquals(listOf("Inter Variable", "Inter"), GiTheme.Base.compButtonLabel.fontFamily)
    }

    @Test
    fun reducedMotionMakesControlTransitionsInstant() {
        assertEquals(150, giControlTransitionMs(GiContext()))
        assertEquals(0, giControlTransitionMs(GiContext(reducedMotion = true)))
    }
}
