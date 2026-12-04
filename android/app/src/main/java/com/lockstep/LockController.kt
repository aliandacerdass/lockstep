package com.lockstep

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.UserManager
import android.provider.Telephony
import android.telecom.TelecomManager
import android.util.Log

/**
 * Applies a lock level with Device Owner APIs.
 *
 *  0 OPEN    - nothing restricted, no lock task.
 *  1 NOTICE  - high-priority notification + banner in the app; phone fully usable.
 *  2 PARTIAL - lock task; allowlist = this app, dialer/telecom, SMS, payment app(s).
 *              Status bar notifications, Home and Overview stay available.
 *  3 FULL    - kiosk; same allowlist (dialer and emergency calls, incoming calls/SMS and the payment
 *              app must always work, CLAUDE.md consumer rule 3), only global actions (power menu),
 *              system info and the keyguard (emergency call button) are enabled.
 *
 * Never: data wipe, DISALLOW_DEBUGGING_FEATURES (adb must keep working).
 */
class LockController(private val ctx: Context) {
    private val dpm = ctx.getSystemService(DevicePolicyManager::class.java)
    private val admin = AdminReceiver.component(ctx)
    private val cfg = Config(ctx)

    val isDeviceOwner: Boolean get() = dpm.isDeviceOwnerApp(ctx.packageName)

    /**
     * Called by HeartbeatService on the main thread whenever the effective level or loan state changes.
     * @param loanOpen this device backs an open loan; only then are factory reset and safe boot blocked.
     */
    fun apply(level: Int, loanOpen: Boolean) {
        notifyLevel(level)
        if (!isDeviceOwner) {
            // Development without Device Owner: show the screen only, nothing is enforced.
            if (level >= 2) bringLockScreenToFront()
            return
        }
        grantNotificationPermission()
        setAntiTamper(enabled = loanOpen)
        if (level >= 2) {
            dpm.setLockTaskPackages(admin, allowlist().toTypedArray())
            dpm.setLockTaskFeatures(admin, features(level))
            setPersistentHome(true)
            bringLockScreenToFront() // MainActivity calls startLockTask() in onResume
        } else {
            setPersistentHome(false)
            dpm.setLockTaskFeatures(admin, DevicePolicyManager.LOCK_TASK_FEATURE_NONE)
            // Keep only ourselves permitted; MainActivity.stopLockTask() leaves lock task mode.
            dpm.setLockTaskPackages(admin, arrayOf(ctx.packageName))
        }
    }

    /** Debug escape hatch: leaves every restriction this class can set (lock task is ended by the activity). */
    fun releaseAll() {
        notifyLevel(0)
        if (!isDeviceOwner) return
        setPersistentHome(false)
        dpm.setLockTaskFeatures(admin, DevicePolicyManager.LOCK_TASK_FEATURE_NONE)
        dpm.setLockTaskPackages(admin, arrayOf())
        setAntiTamper(enabled = false)
    }

    fun features(level: Int): Int = if (level >= 3) {
        DevicePolicyManager.LOCK_TASK_FEATURE_GLOBAL_ACTIONS or
            DevicePolicyManager.LOCK_TASK_FEATURE_SYSTEM_INFO or
            DevicePolicyManager.LOCK_TASK_FEATURE_KEYGUARD
    } else {
        DevicePolicyManager.LOCK_TASK_FEATURE_GLOBAL_ACTIONS or
            DevicePolicyManager.LOCK_TASK_FEATURE_SYSTEM_INFO or
            DevicePolicyManager.LOCK_TASK_FEATURE_KEYGUARD or
            DevicePolicyManager.LOCK_TASK_FEATURE_HOME or
            DevicePolicyManager.LOCK_TASK_FEATURE_NOTIFICATIONS or
            DevicePolicyManager.LOCK_TASK_FEATURE_OVERVIEW
    }

    /** This app + every dialer / telecom / in-call UI / SMS package we can find + configured payment apps. */
    fun allowlist(): List<String> {
        val pkgs = linkedSetOf(ctx.packageName)
        runCatching { ctx.getSystemService(TelecomManager::class.java).defaultDialerPackage }.getOrNull()?.let { pkgs += it }
        runCatching { Telephony.Sms.getDefaultSmsPackage(ctx) }.getOrNull()?.let { pkgs += it }
        pkgs += KNOWN_PHONE_PACKAGES
        pkgs += cfg.paymentPackages
        return pkgs.toList()
    }

    private fun setAntiTamper(enabled: Boolean) {
        for (r in listOf(UserManager.DISALLOW_FACTORY_RESET, UserManager.DISALLOW_SAFE_BOOT)) {
            if (enabled) dpm.addUserRestriction(admin, r) else dpm.clearUserRestriction(admin, r)
        }
    }

    private fun setPersistentHome(on: Boolean) {
        if (on) {
            val filter = IntentFilter(Intent.ACTION_MAIN).apply {
                addCategory(Intent.CATEGORY_HOME)
                addCategory(Intent.CATEGORY_DEFAULT)
            }
            dpm.addPersistentPreferredActivity(admin, filter, ComponentName(ctx, MainActivity::class.java))
        } else {
            dpm.clearPackagePersistentPreferredActivities(admin, ctx.packageName)
        }
    }

    private fun grantNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            runCatching {
                dpm.setPermissionGrantState(
                    admin, ctx.packageName, Manifest.permission.POST_NOTIFICATIONS,
                    DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED,
                )
            }.onFailure { Log.w(TAG, "could not grant POST_NOTIFICATIONS", it) }
        }
    }

    private fun bringLockScreenToFront() {
        // Device Owner apps are exempt from background activity start restrictions.
        runCatching {
            ctx.startActivity(Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }.onFailure { Log.w(TAG, "could not start lock screen", it) }
    }

    private fun notifyLevel(level: Int) {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        if (level == 0) {
            nm.cancel(ALERT_ID)
            return
        }
        val text = when (level) {
            1 -> "Payment overdue. Please pay to avoid restrictions. Your phone works normally."
            2 -> "Apps are restricted until payment. Calls, SMS and payment still work."
            else -> "Phone restricted until payment. Emergency calls always work."
        }
        val pi = PendingIntent.getActivity(
            ctx, 0, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val n = Notification.Builder(ctx, LockstepApp.CH_ALERT)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("LOCKSTEP: level $level")
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setOngoing(true)
            .setContentIntent(pi)
            .build()
        runCatching { nm.notify(ALERT_ID, n) }
    }

    companion object {
        private const val TAG = "LockController"
        private const val ALERT_ID = 2

        /** System phone / telecom / in-call / SMS packages kept allowlisted so calls (incl. emergency) always work. */
        val KNOWN_PHONE_PACKAGES = listOf(
            "com.android.phone", // EmergencyDialer lives here
            "com.android.server.telecom",
            "com.android.dialer",
            "com.google.android.dialer",
            "com.android.incallui",
            "com.samsung.android.dialer",
            "com.samsung.android.incallui",
            "com.android.emergency",
            "com.android.messaging",
            "com.google.android.apps.messaging",
            "com.samsung.android.messaging",
            "com.android.cellbroadcastreceiver", // government alerts
            "com.google.android.cellbroadcastreceiver",
        )
    }
}
