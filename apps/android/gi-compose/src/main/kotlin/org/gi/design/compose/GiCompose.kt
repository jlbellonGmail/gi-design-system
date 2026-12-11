// Jetpack Compose binding of the GI tokens. Values come only from the generated GiTheme object: this file maps
// them to Compose types and never restates a color, size or duration.
package org.gi.design.compose

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.gi.design.tokens.GiTheme
import org.gi.design.tokens.GiThemeColors

/** Context axes of the GI themes (the same as data-gi-scheme / data-gi-contrast / data-gi-motion on the web). */
data class GiContext(val dark: Boolean = false, val highContrast: Boolean = false, val reducedMotion: Boolean = false)

fun giColors(c: GiContext): GiThemeColors = when {
    c.dark && c.highContrast -> GiTheme.darkHigh
    c.dark -> GiTheme.dark
    c.highContrast -> GiTheme.lightHigh
    else -> GiTheme.light
}

/** 0xAARRGGBB as generated → Compose Color. */
fun giColor(argb: Long): Color = Color(argb.toInt())

val LocalGiColors = staticCompositionLocalOf { GiTheme.light }
val LocalGiContext = staticCompositionLocalOf { GiContext() }

@Composable
fun GiComposeTheme(context: GiContext = GiContext(), content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalGiColors provides giColors(context), LocalGiContext provides context, content = content)
}

private val base = GiTheme.Base

/** Control transition of the theme; the reduced-motion layer (0 ms) when the user or the OS asked for it. */
fun giControlTransitionMs(c: GiContext): Int = (if (c.reducedMotion) GiTheme.ReducedMotion.compButtonTransition else base.compButtonTransition).durationMs.toInt()

/**
 * Primary action: approved fill and label, delimited by its own border token (>= 3:1 against the surfaces, WCAG
 * 1.4.11), at least the control height. The label carries the meaning; color never does it alone.
 */
@Composable
fun GiPrimaryButton(label: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val colors = LocalGiColors.current
    val ctx = LocalGiContext.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val e = base.compButtonTransition.easing
    val background by animateColorAsState(
        giColor(if (pressed) colors.sysColorActionPrimaryBackgroundPressed else colors.sysColorActionPrimaryBackground),
        tween(giControlTransitionMs(ctx), easing = CubicBezierEasing(e[0], e[1], e[2], e[3])),
        label = "gi-primary-background",
    )
    val shape = RoundedCornerShape(base.compButtonRadius.dp)
    val text = base.compButtonLabel
    Box(
        modifier
            .defaultMinSize(minHeight = base.sysSizeControlHeight.dp)
            .background(background, shape)
            .border(BorderStroke(1.dp, giColor(colors.sysColorActionPrimaryBorder)), shape)
            .clickable(interaction, indication = null, role = Role.Button, onClick = onClick)
            .padding(horizontal = base.compButtonPaddingInline.dp),
        contentAlignment = Alignment.Center,
    ) {
        BasicText(label, style = TextStyle(color = giColor(colors.sysColorActionPrimaryForeground), fontSize = text.fontSize.sp, fontWeight = FontWeight(text.fontWeight), lineHeight = text.lineHeight.sp))
    }
}

/** Surface for a screen or card in the current context. */
@Composable
fun GiSurface(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Box(modifier.background(giColor(LocalGiColors.current.sysColorSurfaceDefault))) { content() }
}
