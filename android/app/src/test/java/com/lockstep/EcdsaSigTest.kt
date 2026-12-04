package com.lockstep

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test
import java.math.BigInteger

class EcdsaSigTest {
    private fun hexInt(s: String) = BigInteger(s, 16)

    @Test
    fun parsesDerWithSignBytePaddingAndShortIntegers() {
        // r has a 0x00 sign byte (33 bytes); s is only 31 bytes long.
        val r = hexInt("80" + "11".repeat(31))
        val s = hexInt("22".repeat(31))
        val der = EcdsaSig.toDer(r, s)
        assertEquals(33, der[3].toInt()) // r length incl. sign byte
        val (pr, ps) = EcdsaSig.parseDer(der)
        assertEquals(r, pr)
        assertEquals(s, ps)
        val (rw, sw) = EcdsaSig.toRsLowS(der)
        assertEquals(32, rw.size)
        assertEquals(32, sw.size)
        assertEquals(0, sw[0].toInt()) // left-padded
        assertArrayEquals(Hex.word(s), sw)
    }

    @Test
    fun highSIsNormalised() {
        val n = EcdsaSig.N
        val high = n - BigInteger.valueOf(5)
        assertEquals(BigInteger.valueOf(5), EcdsaSig.lowS(high))
        val half = n.shiftRight(1)
        assertEquals(half, EcdsaSig.lowS(half)) // exactly N/2 is already low
        assertEquals(n - (half + BigInteger.ONE), EcdsaSig.lowS(half + BigInteger.ONE))
        val (_, s) = EcdsaSig.toRsLowS(EcdsaSig.toDer(BigInteger.TEN, high))
        assertEquals(BigInteger.valueOf(5), BigInteger(1, s))
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsNonDer() {
        EcdsaSig.parseDer(byteArrayOf(0x31, 0x00))
    }
}
