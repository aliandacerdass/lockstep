package com.lockstep

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import java.math.BigDecimal
import java.math.BigInteger
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Tiny view-building helpers: large type, high contrast, no XML layouts. */
object Ui {
    const val INK = 0xFF0F172A.toInt()
    const val MUTED = 0xFF64748B.toInt()
    const val CARD = 0xFFF1F5F9.toInt()
    const val GREEN = 0xFF15803D.toInt()
    const val AMBER = 0xFFB45309.toInt()
    const val RED = 0xFFB91C1C.toInt()
    const val NAVY = 0xFF0B1220.toInt()

    fun dp(ctx: Context, v: Int) = (v * ctx.resources.displayMetrics.density).toInt()

    fun column(ctx: Context, padDp: Int = 20) = LinearLayout(ctx).apply {
        orientation = LinearLayout.VERTICAL
        val p = dp(ctx, padDp)
        setPadding(p, p, p, p)
    }

    fun text(ctx: Context, s: CharSequence, sp: Float = 18f, color: Int = INK, bold: Boolean = false) = TextView(ctx).apply {
        text = s
        textSize = sp
        setTextColor(color)
        if (bold) typeface = Typeface.DEFAULT_BOLD
        setTextIsSelectable(false)
    }

    fun button(ctx: Context, label: String, bg: Int, fg: Int = Color.WHITE, heightDp: Int = 64, onClick: () -> Unit) =
        Button(ctx).apply {
            text = label
            textSize = 20f
            isAllCaps = false
            typeface = Typeface.DEFAULT_BOLD
            setTextColor(fg)
            background = rounded(ctx, bg, 14)
            setOnClickListener { onClick() }
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(ctx, heightDp)).apply {
                topMargin = dp(ctx, 12)
            }
        }

    fun rounded(ctx: Context, color: Int, radiusDp: Int) = GradientDrawable().apply {
        setColor(color)
        cornerRadius = dp(ctx, radiusDp).toFloat()
    }

    fun badge(ctx: Context, label: String, color: Int) = text(ctx, label, 14f, Color.WHITE, true).apply {
        background = rounded(ctx, color, 20)
        setPadding(dp(ctx, 12), dp(ctx, 4), dp(ctx, 12), dp(ctx, 4))
        gravity = Gravity.CENTER
    }

    /** Label / value row inside a card. */
    fun row(ctx: Context, label: String, value: String, valueColor: Int = INK): View = LinearLayout(ctx).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(0, dp(ctx, 6), 0, dp(ctx, 6))
        addView(text(ctx, label, 13f, MUTED))
        addView(text(ctx, value, 19f, valueColor, true).apply { setTextIsSelectable(true) })
    }

    fun card(ctx: Context, vararg children: View) = LinearLayout(ctx).apply {
        orientation = LinearLayout.VERTICAL
        background = rounded(ctx, CARD, 16)
        setPadding(dp(ctx, 16), dp(ctx, 10), dp(ctx, 16), dp(ctx, 10))
        children.forEach { addView(it) }
        layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = dp(ctx, 12)
        }
    }

    fun levelName(level: Int) = when (level) {
        0 -> "0 · Open"
        1 -> "1 · Notice"
        2 -> "2 · Partial (apps restricted)"
        3 -> "3 · Full (kiosk)"
        else -> level.toString()
    }

    fun levelColor(level: Int) = when (level) {
        0 -> GREEN
        1 -> AMBER
        else -> RED
    }

    fun time(sec: Long?): String =
        if (sec == null || sec == 0L) "—" else SimpleDateFormat("d MMM HH:mm:ss", Locale.getDefault()).format(Date(sec * 1000))

    /** USDC has 6 decimals. */
    fun usdc(v: BigInteger?): String =
        if (v == null) "—" else BigDecimal(v, 6).setScale(2, java.math.RoundingMode.UP).toPlainString() + " USDC"

    fun short(hex: String?): String =
        if (hex == null) "—" else if (hex.length <= 18) hex else hex.take(10) + "…" + hex.takeLast(8)
}
