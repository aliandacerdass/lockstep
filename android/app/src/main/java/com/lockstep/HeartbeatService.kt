package com.lockstep

import android.app.ActivityManager
import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

/**
 * Foreground service: polls both chains every `pollSeconds`, runs LockPolicy, applies the level, and
 * sends a signed heartbeat through the relayer every 30 s (demo) / 24 h (production).
 */
class HeartbeatService : Service() {
    private lateinit var cfg: Config
    private lateinit var store: Store
    private lateinit var lock: LockController
    private val chain = ChainClient()
    private val main = Handler(Looper.getMainLooper())
    private var poller: ScheduledExecutorService? = null
    private val hbExecutor = Executors.newSingleThreadExecutor()
    @Volatile private var hbInFlight = false

    private var appliedLevel = -1
    private var appliedLoanOpen: Boolean? = null
    private var lastError: String? = null
    private var lastHbError: String? = null
    private var poolPaidUntil: Long? = null
    private var poolClosed = false
    private var amountDue: java.math.BigInteger? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        cfg = Config(this)
        store = Store(this)
        lock = LockController(this)
        poolPaidUntil = store.poolPaidUntil
        poolClosed = store.poolClosed
        goForeground("Starting…")
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Restart the poll loop so a changed poll interval / settings take effect, and re-apply the
        // lock (the payment-app allowlist may have changed).
        poller?.shutdownNow()
        main.post { appliedLevel = -1 }
        poller = Executors.newSingleThreadScheduledExecutor().also {
            it.scheduleWithFixedDelay({ safeTick() }, 0, cfg.pollSeconds.toLong(), TimeUnit.SECONDS)
        }
        return START_STICKY
    }

    override fun onDestroy() {
        poller?.shutdownNow()
        hbExecutor.shutdownNow()
        super.onDestroy()
    }

    private fun safeTick() {
        try {
            tick()
        } catch (t: Throwable) {
            Log.e(TAG, "tick failed", t)
        }
    }

    private fun tick() {
        val now = System.currentTimeMillis() / 1000
        val watch = cfg.watchDeviceId.takeIf { it.isNotBlank() }
        val deviceId: ByteArray? = when {
            watch != null -> runCatching { Hex.word(Hex.decode(watch)) }.getOrNull()
            KeyManager.hasKey() -> KeyManager.deviceId()
            else -> null
        }
        if (deviceId != null) store.deviceId = Hex.encode(deviceId)

        // Chain time: the money chain's latest block time decides "late" for both chains, so a wrong
        // phone clock or an idle device chain cannot shift the lock. The phone clock is the fallback
        // and still runs the lease.
        val chainNow = runCatching { chain.latestTimestamp(cfg.moneyRpcUrl) }.getOrDefault(now)

        // 1. Device chain: lock level (the lock source). Failures keep the cached view; the lease still runs.
        if (deviceId != null) {
            try {
                val v = chain.deviceViewAt(cfg.deviceRpcUrl, cfg.lockRegistry, deviceId, chainNow)
                store.saveView(v, now)
                lastError = null
            } catch (e: Exception) {
                lastError = "device chain: ${e.message}"
            }
        }
        val cached = store.loadView()
        val view = cached?.first
        var readAt = cached?.second
        if (readAt != null && readAt > now) {
            // The wall clock went backwards: restart the lease from now, so the lock still ends
            // within `leaseSeconds` instead of outliving it by the size of the rollback.
            store.rebaseReadAt(now)
            readAt = now
        }

        // Pool reads cached for another loan (or another device) must not carry over.
        val loanKey = view?.loanId?.takeIf { it.signum() != 0 }?.toString()
        if (loanKey != store.poolLoanId) {
            poolPaidUntil = null
            poolClosed = false
            amountDue = null
            store.poolPaidUntil = null
            store.poolClosed = false
            store.poolLoanId = loanKey
        }

        // 2. Money chain: pool paidUntil / isClosed (either chain saying "paid" or "closed" unlocks)
        //    and amount due for the UI.
        if (view != null && view.loanId.signum() != 0) {
            try {
                poolPaidUntil = chain.poolPaidUntil(cfg.moneyRpcUrl, cfg.pool, view.loanId)
                store.poolPaidUntil = poolPaidUntil
                poolClosed = chain.poolIsClosed(cfg.moneyRpcUrl, cfg.pool, view.loanId)
                store.poolClosed = poolClosed
                amountDue = chain.amountDue(cfg.moneyRpcUrl, cfg.pool, view.loanId)
            } catch (e: Exception) {
                lastError = (lastError?.let { "$it; " } ?: "") + "money chain: ${e.message}"
            }
        }

        // 3. Decide.
        val suspended = store.debugSuspendUntil > now
        val decided = LockPolicy.effectiveLevel(LockPolicy.Input(now, view, readAt, poolPaidUntil, poolClosed, chainNow))
        val level = if (suspended) 0 else decided
        val closed = view?.closed == true || poolClosed
        // Device restrictions (factory-reset / safe-boot blocks) are only justified while this
        // device backs an open loan (consumer rules 1 and 7).
        val loanOpen = view != null && view.loanId.signum() != 0 && !closed && !suspended
        val fresh = readAt != null && now - readAt <= maxOf(10L, cfg.pollSeconds * 3L)

        main.post {
            if (level != appliedLevel || loanOpen != appliedLoanOpen) {
                Log.i(TAG, "apply level $level (chain=${view?.level}, closed=$closed, suspended=$suspended)")
                lock.apply(level, loanOpen)
                appliedLevel = level
                appliedLoanOpen = loanOpen
            }
            // Lock task can only be ended by the resumed MainActivity. If another screen is on top
            // (the pay screen, the dialer) when the lock lifts, bring MainActivity forward so the
            // phone leaves kiosk mode by itself.
            if (level < 2 && lock.isDeviceOwner &&
                getSystemService(ActivityManager::class.java).lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE
            ) {
                runCatching {
                    startActivity(Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }.onFailure { Log.w(TAG, "could not bring MainActivity forward", it) }
            }
            goForeground("Level $level · ${if (fresh) "Fresh" else "Syncing"}")
        }

        // 4. Heartbeat (only for our own enrolled key with a bound, open loan: once the loan closes
        //    the device is released on chain and a heartbeat signed for that loan is rejected).
        if (watch == null && deviceId != null && view != null && view.loanId.signum() != 0 && !closed &&
            now - store.lastHeartbeatAttemptAt >= cfg.heartbeatIntervalSec && !hbInFlight
        ) {
            store.lastHeartbeatAttemptAt = now
            hbInFlight = true
            hbExecutor.execute {
                try {
                    sendHeartbeat(deviceId, view.loanId, level)
                } finally {
                    hbInFlight = false
                }
            }
        }

        AppState.publish(
            Snapshot(
                deviceId = deviceId?.let { Hex.encode(it) },
                watching = watch != null,
                view = view,
                lastDeviceReadSec = readAt,
                poolPaidUntil = poolPaidUntil,
                amountDue = amountDue,
                effectiveLevel = level,
                fresh = fresh,
                lastError = lastError,
                lastHeartbeatAt = store.lastHeartbeatAt,
                lastHeartbeatTx = store.lastHeartbeatTx,
                lastHeartbeatError = lastHbError,
                debugSuspended = suspended,
            ),
        )
    }

    private fun sendHeartbeat(deviceId: ByteArray, loanId: java.math.BigInteger, state: Int) {
        try {
            val anchor = chain.anchorBlock(cfg.deviceRpcUrl)
            val seq = store.nextSeq()
            val payload = HeartbeatSigner.payload(cfg.deviceChainId, cfg.heartbeatHub, deviceId, loanId, seq, anchor.hash, state)
            val (r, s) = KeyManager.sign(payload)
            val tx = RelayerClient(cfg.relayerUrl).heartbeat(deviceId, loanId, seq, anchor.number, state, r, s)
            store.lastHeartbeatTx = tx
            store.lastHeartbeatAt = System.currentTimeMillis() / 1000
            lastHbError = null
            Log.i(TAG, "heartbeat seq=$seq tx=$tx")
        } catch (e: Exception) {
            lastHbError = e.message
            Log.w(TAG, "heartbeat failed", e)
        }
    }

    private fun goForeground(text: String) {
        val pi = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val n = Notification.Builder(this, LockstepApp.CH_STATUS)
            .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
            .setContentTitle("LOCKSTEP")
            .setContentText(text)
            .setOngoing(true)
            .setContentIntent(pi)
            .build()
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                val isOwner = getSystemService(DevicePolicyManager::class.java).isDeviceOwnerApp(packageName)
                val type = if (isOwner && Build.VERSION.SDK_INT >= 34) {
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED
                } else {
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                }
                startForeground(NOTIF_ID, n, type)
            } else {
                startForeground(NOTIF_ID, n)
            }
        } catch (e: RuntimeException) {
            // Without Device Owner the system may refuse a foreground start from the background
            // (for example at boot); the service must not crash-loop because of it.
            Log.w(TAG, "startForeground refused", e)
        }
    }

    companion object {
        private const val TAG = "HeartbeatService"
        private const val NOTIF_ID = 1

        fun start(ctx: Context) {
            ctx.startForegroundService(Intent(ctx, HeartbeatService::class.java))
        }
    }
}
