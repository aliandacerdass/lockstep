package com.lockstep

import org.junit.Assert.assertEquals
import org.junit.Test
import java.math.BigInteger

class LockPolicyTest {
    private val now = 1_800_000_000L
    private fun view(level: Int, closed: Boolean = false, disputed: Boolean = false, loan: Long = 1, lease: Long = 259_200) =
        DeviceView(BigInteger.valueOf(loan), level, now - 1000, closed, disputed, lease)

    private fun lvl(v: DeviceView?, readAt: Long? = now, pool: Long? = now - 1) =
        LockPolicy.effectiveLevel(LockPolicy.Input(now, v, readAt, pool))

    @Test fun usesDeviceChainLevelWhenNothingSaysPaid() {
        assertEquals(1, lvl(view(1)))
        assertEquals(2, lvl(view(2)))
        assertEquals(3, lvl(view(3)))
    }

    @Test fun poolPaidUntilInFutureOrNowUnlocks() {
        assertEquals(0, lvl(view(3), pool = now + 60))
        assertEquals(0, lvl(view(3), pool = now)) // paidUntil >= now
    }

    @Test fun deviceChainLevelZeroUnlocksEvenIfPoolLooksLate() {
        assertEquals(0, lvl(view(0), pool = now - 10_000))
    }

    @Test fun closedOrDisputedUnlocks() {
        assertEquals(0, lvl(view(3, closed = true)))
        assertEquals(0, lvl(view(3, disputed = true)))
    }

    @Test fun poolClosedUnlocksEvenIfDeviceChainMissedTheCloseMessage() {
        assertEquals(3, LockPolicy.effectiveLevel(LockPolicy.Input(now, view(3), now, now - 1, poolClosed = false)))
        assertEquals(0, LockPolicy.effectiveLevel(LockPolicy.Input(now, view(3), now, now - 1, poolClosed = true)))
    }

    @Test fun poolPaidUntilIsComparedWithChainTimeNotThePhoneClock() {
        // Phone clock one hour behind: the pool's paidUntil looks "in the future" to the phone only.
        val paidUntil = now + 600
        assertEquals(0, LockPolicy.effectiveLevel(LockPolicy.Input(now, view(3), now, paidUntil)))
        assertEquals(3, LockPolicy.effectiveLevel(LockPolicy.Input(now, view(3), now, paidUntil, chainNowSec = now + 3600)))
    }

    @Test fun noLoanOrNeverReadIsOpen() {
        assertEquals(0, lvl(view(3, loan = 0)))
        assertEquals(0, lvl(null))
        assertEquals(0, lvl(view(3), readAt = null))
    }

    @Test fun leaseExpiresAfterLeaseSecondsWithoutChainContact() {
        assertEquals(3, lvl(view(3), readAt = now - 259_199))
        assertEquals(0, lvl(view(3), readAt = now - 259_200))
        // Lease value comes from deviceView; 0 falls back to the 72 h default.
        assertEquals(0, lvl(view(3, lease = 60), readAt = now - 61))
        assertEquals(3, lvl(view(3, lease = 0), readAt = now - 259_000))
        assertEquals(0, lvl(view(3, lease = 0), readAt = now - 259_200))
    }

    @Test fun unknownPoolStateFallsBackToDeviceLevel() {
        assertEquals(2, lvl(view(2), pool = null))
    }

    @Test fun levelIsCappedAtFull() {
        assertEquals(3, lvl(view(7)))
    }
}
