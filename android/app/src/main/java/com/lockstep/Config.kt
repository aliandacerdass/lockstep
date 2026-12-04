package com.lockstep

import android.content.Context
import android.content.SharedPreferences

/** Runtime settings (Settings screen), defaulting to BuildConfig values taken from deployments/fuji.json. */
class Config(ctx: Context) {
    private val p: SharedPreferences = ctx.getSharedPreferences("lockstep_config", Context.MODE_PRIVATE)

    var relayerUrl: String
        get() = p.getString("relayerUrl", null) ?: BuildConfig.DEFAULT_RELAYER_URL
        set(v) = p.edit().putString("relayerUrl", v.trim().trimEnd('/')).apply()

    /** Device chain (LockRegistry + HeartbeatHub). Fuji C-Chain until the LOCKSTEP L1 is live. */
    var deviceRpcUrl: String
        get() = p.getString("deviceRpcUrl", null) ?: BuildConfig.DEFAULT_RPC_URL
        set(v) = p.edit().putString("deviceRpcUrl", v.trim()).apply()

    /** Money chain (LockstepPool) on C-Chain. */
    var moneyRpcUrl: String
        get() = p.getString("moneyRpcUrl", null) ?: BuildConfig.DEFAULT_RPC_URL
        set(v) = p.edit().putString("moneyRpcUrl", v.trim()).apply()

    /** EVM chainId of the device chain (goes into the signed heartbeat payload). */
    var deviceChainId: Long
        get() = p.getLong("deviceChainId", BuildConfig.DEFAULT_CHAIN_ID)
        set(v) = p.edit().putLong("deviceChainId", v).apply()

    var lockRegistry: String
        get() = p.getString("lockRegistry", null) ?: BuildConfig.DEFAULT_LOCK_REGISTRY
        set(v) = p.edit().putString("lockRegistry", v.trim()).apply()

    var heartbeatHub: String
        get() = p.getString("heartbeatHub", null) ?: BuildConfig.DEFAULT_HEARTBEAT_HUB
        set(v) = p.edit().putString("heartbeatHub", v.trim()).apply()

    var deviceRegistry: String
        get() = p.getString("deviceRegistry", null) ?: BuildConfig.DEFAULT_DEVICE_REGISTRY
        set(v) = p.edit().putString("deviceRegistry", v.trim()).apply()

    var pool: String
        get() = p.getString("pool", null) ?: BuildConfig.DEFAULT_POOL
        set(v) = p.edit().putString("pool", v.trim()).apply()

    /** Demo: heartbeat every 30 s. Production: every 24 h. */
    var demoMode: Boolean
        get() = p.getBoolean("demoMode", true)
        set(v) = p.edit().putBoolean("demoMode", v).apply()

    var pollSeconds: Int
        get() = p.getInt("pollSeconds", 2)
        set(v) = p.edit().putInt("pollSeconds", v.coerceAtLeast(1)).apply()

    /** Extra packages allowed in lock task (mobile-money / payment app), comma separated. */
    var paymentPackages: List<String>
        get() = (p.getString("paymentPackages", null) ?: "").split(',').map { it.trim() }.filter { it.isNotEmpty() }
        set(v) = p.edit().putString("paymentPackages", v.joinToString(",")).apply()

    /**
     * Debug/demo: read chain state for this deviceId instead of this phone's own key. No heartbeats
     * are sent in this mode (the phone cannot sign for another key). Blank = use own key.
     */
    var watchDeviceId: String
        get() = p.getString("watchDeviceId", null) ?: ""
        set(v) = p.edit().putString("watchDeviceId", v.trim()).apply()

    val heartbeatIntervalSec: Long get() = if (demoMode) 30L else 86_400L
}

/** Persistent app state that must survive restarts: heartbeat seq and cached chain reads. */
class Store(ctx: Context) {
    private val p: SharedPreferences = ctx.getSharedPreferences("lockstep_state", Context.MODE_PRIVATE)

    /** Returns the next heartbeat seq and persists it before use (gaps are fine, reuse is not). */
    @Synchronized
    fun nextSeq(): Long {
        val next = p.getLong("seq", 0L) + 1
        p.edit().putLong("seq", next).commit()
        return next
    }

    val lastSeq: Long get() = p.getLong("seq", 0L)

    var deviceId: String?
        get() = p.getString("deviceId", null)
        set(v) = p.edit().putString("deviceId", v).apply()

    var enrollTxHash: String?
        get() = p.getString("enrollTx", null)
        set(v) = p.edit().putString("enrollTx", v).apply()

    var lastHeartbeatTx: String?
        get() = p.getString("hbTx", null)
        set(v) = p.edit().putString("hbTx", v).apply()

    var lastHeartbeatAt: Long
        get() = p.getLong("hbAt", 0L)
        set(v) = p.edit().putLong("hbAt", v).apply()

    var lastHeartbeatAttemptAt: Long
        get() = p.getLong("hbAttemptAt", 0L)
        set(v) = p.edit().putLong("hbAttemptAt", v).apply()

    /** Cached deviceView so the lease and last-known level survive a restart while offline. */
    fun saveView(v: DeviceView, readAt: Long) {
        p.edit()
            .putString("v_loanId", v.loanId.toString())
            .putInt("v_level", v.level)
            .putLong("v_paidUntil", v.paidUntil)
            .putBoolean("v_closed", v.closed)
            .putBoolean("v_disputed", v.disputed)
            .putLong("v_lease", v.leaseSeconds)
            .putLong("v_readAt", readAt)
            .apply()
    }

    fun loadView(): Pair<DeviceView, Long>? {
        val loan = p.getString("v_loanId", null) ?: return null
        return DeviceView(
            java.math.BigInteger(loan), p.getInt("v_level", 0), p.getLong("v_paidUntil", 0),
            p.getBoolean("v_closed", false), p.getBoolean("v_disputed", false),
            p.getLong("v_lease", LockPolicy.DEFAULT_LEASE_SECONDS),
        ) to p.getLong("v_readAt", 0)
    }

    var poolPaidUntil: Long?
        get() = if (p.contains("poolPaidUntil")) p.getLong("poolPaidUntil", 0) else null
        set(v) = p.edit().apply { if (v == null) remove("poolPaidUntil") else putLong("poolPaidUntil", v) }.apply()

    /** Debug unlock: enforcement paused until this unix time. */
    var debugSuspendUntil: Long
        get() = p.getLong("debugSuspendUntil", 0L)
        set(v) = p.edit().putLong("debugSuspendUntil", v).apply()
}
