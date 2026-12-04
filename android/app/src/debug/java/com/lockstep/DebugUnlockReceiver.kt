package com.lockstep

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Debug builds only (src/debug). Escape hatch so a developer never gets stuck in kiosk mode:
 *
 *   adb shell am broadcast -a com.lockstep.DEBUG_UNLOCK -n com.lockstep/.DebugUnlockReceiver
 *   adb shell am broadcast -a com.lockstep.DEBUG_UNLOCK -n com.lockstep/.DebugUnlockReceiver --el minutes 60
 *   adb shell am broadcast -a com.lockstep.DEBUG_UNLOCK -n com.lockstep/.DebugUnlockReceiver --el minutes 0   # resume now
 *
 * Clears lock task, the persistent HOME and the anti-tamper restrictions, and pauses enforcement
 * for `minutes` (default 10) so the service does not immediately re-lock.
 */
class DebugUnlockReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val minutes = intent.getLongExtra("minutes", 10L)
        val until = System.currentTimeMillis() / 1000 + minutes * 60
        Store(context).debugSuspendUntil = if (minutes <= 0) 0 else until
        if (minutes > 0) {
            LockController(context).releaseAll()
            MainActivity.requestStopLockTask()
        }
        Log.i("DebugUnlock", "enforcement paused for $minutes min")
        HeartbeatService.start(context)
    }
}
