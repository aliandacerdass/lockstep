package com.lockstep

import android.Manifest
import android.app.Activity
import android.app.ActivityManager
import android.app.admin.DevicePolicyManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Telephony
import android.telecom.TelecomManager
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.ScrollView
import java.lang.ref.WeakReference

/** Status screen (levels 0-1) and lock screen (levels 2-3). Also the HOME activity while locked. */
class MainActivity : Activity() {
    private lateinit var scroll: ScrollView
    private val listener: (Snapshot) -> Unit = { render(it) }
    private var lastKey: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        scroll = ScrollView(this).apply { isFillViewport = true }
        setContentView(scroll)
        HeartbeatService.start(this)
        val isOwner = getSystemService(DevicePolicyManager::class.java).isDeviceOwnerApp(packageName)
        if (!isOwner && Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
        }
    }

    override fun onResume() {
        super.onResume()
        current = WeakReference(this)
        lastKey = null
        AppState.observe(listener)
    }

    override fun onPause() {
        AppState.remove(listener)
        super.onPause()
    }

    @Deprecated("Back is disabled while locked")
    override fun onBackPressed() {
        if (AppState.current.effectiveLevel < 2) @Suppress("DEPRECATION") super.onBackPressed()
    }

    private fun render(s: Snapshot) {
        syncLockTask(s.effectiveLevel)
        // Avoid rebuilding views when nothing visible changed (keeps text selection / scroll stable).
        val key = s.copy(lastDeviceReadSec = null).toString() + (s.lastDeviceReadSec?.let { it / 5 })
        if (key == lastKey) return
        lastKey = key
        val content = if (s.effectiveLevel >= 2) lockView(s) else statusView(s)
        scroll.removeAllViews()
        scroll.addView(content)
        scroll.setBackgroundColor(if (s.effectiveLevel >= 2) Ui.NAVY else Color.WHITE)
    }

    private fun syncLockTask(level: Int) {
        val am = getSystemService(ActivityManager::class.java)
        val inLockTask = am.lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE
        val dpm = getSystemService(DevicePolicyManager::class.java)
        if (level >= 2 && !inLockTask && dpm.isLockTaskPermitted(packageName)) {
            runCatching { startLockTask() }
        } else if (level < 2 && inLockTask) {
            runCatching { stopLockTask() }
        }
    }

    // ------------------------------------------------------------------ status (0-1)

    private fun statusView(s: Snapshot): View = Ui.column(this).apply {
        addView(LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            addView(Ui.text(context, "LOCKSTEP", 28f, Ui.INK, true), LinearLayout.LayoutParams(0, -2, 1f))
            addView(if (s.fresh) Ui.badge(context, "Fresh", Ui.GREEN) else Ui.badge(context, "Syncing", Ui.AMBER))
        })
        if (s.debugSuspended) addView(banner("DEBUG: enforcement paused", Ui.MUTED))
        if (s.effectiveLevel == 1) {
            addView(banner("Payment overdue. Please pay ${Ui.usdc(s.amountDue)} to avoid restrictions. Your phone works normally.", Ui.AMBER))
        }
        val v = s.view
        addView(
            Ui.card(
                context,
                Ui.row(context, "Lock level (applied)", Ui.levelName(s.effectiveLevel), Ui.levelColor(s.effectiveLevel)),
                Ui.row(context, "Loan", v?.loanId?.takeIf { it.signum() != 0 }?.let { "#$it" } ?: "No loan bound"),
                Ui.row(context, "Paid until (pool, C-Chain)", Ui.time(s.poolPaidUntil)),
                Ui.row(context, "Amount due", Ui.usdc(s.amountDue)),
            ),
        )
        addView(
            Ui.card(
                context,
                Ui.row(context, "Device-chain level", v?.let { Ui.levelName(it.level) } ?: "—"),
                Ui.row(context, "Paid until (device chain)", Ui.time(v?.paidUntil)),
                Ui.row(context, "Closed / disputed", v?.let { "${it.closed} / ${it.disputed}" } ?: "—"),
                Ui.row(context, "Last chain read", Ui.time(s.lastDeviceReadSec)),
            ),
        )
        addView(
            Ui.card(
                context,
                Ui.row(context, if (s.watching) "Device ID (watch mode, no heartbeats)" else "Device ID", s.deviceId ?: "Not enrolled"),
                Ui.row(context, "Last heartbeat", Ui.time(s.lastHeartbeatAt)),
                Ui.row(context, "Heartbeat tx", s.lastHeartbeatTx ?: "—"),
            ),
        )
        val errs = listOfNotNull(s.lastError, s.lastHeartbeatError?.let { "heartbeat: $it" })
        if (errs.isNotEmpty()) addView(Ui.text(context, errs.joinToString("\n"), 13f, Ui.RED).apply { setPadding(0, Ui.dp(context, 12), 0, 0) })
        val owner = getSystemService(DevicePolicyManager::class.java).isDeviceOwnerApp(packageName)
        addView(Ui.text(context, if (owner) "Device Owner: yes" else "Device Owner: NO (lock not enforced)", 13f, Ui.MUTED).apply {
            setPadding(0, Ui.dp(context, 12), 0, 0)
        })
        if ((s.amountDue?.signum() ?: 0) > 0) addView(Ui.button(context, "Pay now", Ui.GREEN) { openPay() })
        addView(Ui.button(context, "Enroll device", Ui.INK) { startActivity(Intent(context, EnrollActivity::class.java)) })
        addView(Ui.button(context, "Settings", Ui.CARD, Ui.INK) { startActivity(Intent(context, SettingsActivity::class.java)) })
    }

    private fun banner(msg: String, color: Int) = Ui.text(this, msg, 17f, Color.WHITE, true).apply {
        background = Ui.rounded(context, color, 14)
        val p = Ui.dp(context, 14)
        setPadding(p, p, p, p)
        layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = Ui.dp(context, 12) }
    }

    // ------------------------------------------------------------------ lock (2-3)

    private fun lockView(s: Snapshot): View = Ui.column(this, 24).apply {
        gravity = Gravity.CENTER_HORIZONTAL
        val full = s.effectiveLevel >= 3
        addView(Ui.text(context, if (full) "Phone restricted" else "Apps restricted", 34f, Color.WHITE, true).apply {
            setPadding(0, Ui.dp(context, 24), 0, Ui.dp(context, 8))
        })
        addView(Ui.text(context, "Simu hii imezuiliwa hadi malipo yajayo", 15f, 0xFF94A3B8.toInt()).apply {
            setPadding(0, 0, 0, Ui.dp(context, 10))
        })
        addView(Ui.text(context, "Your phone loan payment is overdue. Pay to unlock. It unlocks within seconds of payment.", 18f, 0xFFCBD5E1.toInt()))
        addView(Ui.text(context, "Amount due", 15f, 0xFF94A3B8.toInt()).apply { setPadding(0, Ui.dp(context, 28), 0, 0) })
        addView(Ui.text(context, Ui.usdc(s.amountDue), 44f, Color.WHITE, true))
        addView(Ui.button(context, "Pay now", Ui.GREEN, heightDp = 76) { openPay() })
        addView(Ui.button(context, "Emergency call", Ui.RED, heightDp = 76) { emergencyDial() })
        if (!full) addView(Ui.button(context, "Phone", 0xFF1E293B.toInt()) { dial(null) })
        // Incoming SMS (e.g. a mobile-money confirmation) must stay readable at every level.
        addView(Ui.button(context, "Messages", 0xFF1E293B.toInt()) { openSms() })
        addView(Ui.text(context, "Emergency calls, incoming calls and SMS always work.", 15f, 0xFF94A3B8.toInt()).apply {
            setPadding(0, Ui.dp(context, 24), 0, 0)
        })
        addView(Ui.text(
            context,
            "Loan #${s.view?.loanId ?: "—"} · level ${s.effectiveLevel} · ${if (s.fresh) "Fresh" else "Syncing"}",
            13f, 0xFF64748B.toInt(),
        ).apply { setPadding(0, Ui.dp(context, 8), 0, 0) })
    }

    /** Opens the configured payment app when one is installed, otherwise the declared mock screen. */
    private fun openPay() {
        val app = Config(this).paymentPackages.firstNotNullOfOrNull { packageManager.getLaunchIntentForPackage(it) }
        startActivity(app ?: Intent(this, PayMockActivity::class.java))
    }

    /** ACTION_DIAL only: opens the dialer with 112 prefilled; the app never places a call itself. */
    private fun emergencyDial() = dial("tel:112")

    /**
     * Targets the default dialer directly: with two dialers installed the system chooser would be
     * shown, and the chooser is not on the lock-task allowlist.
     */
    private fun dial(uri: String?) {
        val i = if (uri != null) Intent(Intent.ACTION_DIAL, Uri.parse(uri)) else Intent(Intent.ACTION_DIAL)
        val dialer = runCatching { getSystemService(TelecomManager::class.java).defaultDialerPackage }.getOrNull()
        if (dialer != null && runCatching { startActivity(Intent(i).setPackage(dialer)) }.isSuccess) return
        safeStart(i)
    }

    private fun openSms() {
        val pkg = runCatching { Telephony.Sms.getDefaultSmsPackage(this) }.getOrNull()
        val launch = pkg?.let { packageManager.getLaunchIntentForPackage(it) }
        safeStart(launch ?: Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:")))
    }

    private fun safeStart(i: Intent) {
        runCatching { startActivity(i) }
    }

    companion object {
        private var current: WeakReference<MainActivity>? = null

        /** Used by the debug unlock receiver. */
        fun requestStopLockTask() {
            current?.get()?.runOnUiThread { runCatching { current?.get()?.stopLockTask() } }
        }
    }
}
