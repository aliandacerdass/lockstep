package com.lockstep

import android.os.Handler
import android.os.Looper
import java.math.BigInteger

/** Latest snapshot published by HeartbeatService, observed by the UI on the main thread. */
data class Snapshot(
    val deviceId: String? = null,
    val watching: Boolean = false,
    val view: DeviceView? = null,
    val lastDeviceReadSec: Long? = null,
    val poolPaidUntil: Long? = null,
    val amountDue: BigInteger? = null,
    val effectiveLevel: Int = 0,
    val fresh: Boolean = false,
    val lastError: String? = null,
    val lastHeartbeatAt: Long = 0,
    val lastHeartbeatTx: String? = null,
    val lastHeartbeatError: String? = null,
    val debugSuspended: Boolean = false,
)

object AppState {
    private val main = Handler(Looper.getMainLooper())
    private val listeners = mutableSetOf<(Snapshot) -> Unit>()

    @Volatile
    var current = Snapshot()
        private set

    fun publish(s: Snapshot) {
        current = s
        main.post { listeners.toList().forEach { it(s) } }
    }

    fun observe(l: (Snapshot) -> Unit) {
        listeners += l
        l(current)
    }

    fun remove(l: (Snapshot) -> Unit) {
        listeners -= l
    }
}
