package com.lockstep

/**
 * Fail-open lock decision (CLAUDE.md "Fail-open" rules). Pure function, unit-tested.
 *
 * Level 0 if ANY of:
 *  - no loan bound to this device (loanId == 0) or nothing ever read from the device chain;
 *  - the 72 h lease expired: no successful device-chain read for `leaseSeconds`;
 *  - the loan is closed (on either chain) or disputed;
 *  - the money-chain pool says paid (`paidUntil >= now`);
 *  - the device-chain level is 0.
 * Otherwise the device-chain level (1, 2 or 3).
 */
object LockPolicy {
    const val DEFAULT_LEASE_SECONDS = 259_200L

    data class Input(
        val nowSec: Long,
        /** Last successfully read deviceView (cached across failed reads), or null if never read. */
        val view: DeviceView?,
        /** Unix seconds of the last successful deviceView read, or null if never. */
        val lastDeviceReadSec: Long?,
        /** Last successfully read pool `paidUntil`, or null if never read. */
        val poolPaidUntil: Long?,
        /** Money-chain pool says the loan is closed (covers a lost close notification). */
        val poolClosed: Boolean = false,
        /** Money-chain block time, the clock `paidUntil` is compared with; the phone clock if unknown. */
        val chainNowSec: Long = nowSec,
    )

    fun effectiveLevel(i: Input): Int {
        val v = i.view ?: return 0
        val lastRead = i.lastDeviceReadSec ?: return 0
        val lease = if (v.leaseSeconds > 0) v.leaseSeconds else DEFAULT_LEASE_SECONDS
        if (i.nowSec - lastRead >= lease) return 0
        if (v.loanId.signum() == 0) return 0
        if (v.closed || v.disputed || i.poolClosed) return 0
        if (i.poolPaidUntil != null && i.poolPaidUntil >= i.chainNowSec) return 0
        if (v.level <= 0) return 0
        return v.level.coerceAtMost(3)
    }
}
