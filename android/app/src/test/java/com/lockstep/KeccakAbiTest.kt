package com.lockstep

import org.junit.Assert.assertEquals
import org.junit.Test
import java.math.BigInteger

class KeccakAbiTest {
    @Test
    fun keccakVectors() {
        assertEquals("0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470", Hex.encode(Keccak.hash256(ByteArray(0))))
        assertEquals("0x4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45", Hex.encode(Keccak.hash256("abc".toByteArray())))
        // Multi-block input (> 136-byte rate).
        val long = ByteArray(300) { (it % 251).toByte() }
        assertEquals("0x4699841dafd5e26cca72b05a41d38c96b4b468e5a6cbf694cbebe77dacdf6528", Hex.encode(Keccak.hash256(long))) // cast keccak
    }

    @Test
    fun selectorsMatchKeccak() {
        fun sel(sig: String) = Hex.encode(Keccak.hash256(sig.toByteArray())).substring(2, 10)
        assertEquals(Abi.SEL_DEVICE_VIEW_AT, sel("deviceViewAt(bytes32,uint256)"))
        assertEquals(Abi.SEL_IS_CLOSED, sel("isClosed(uint256)"))
        assertEquals(Abi.SEL_PAID_UNTIL, sel("paidUntil(uint256)"))
        assertEquals(Abi.SEL_AMOUNT_DUE, sel("amountDue(uint256)"))
    }

    @Test
    fun encodesCall() {
        val data = Abi.call(Abi.SEL_PAID_UNTIL, Hex.word(BigInteger.ONE))
        assertEquals("0x6fb936de" + "0".repeat(63) + "1", data)
    }

    @Test
    fun decodesLiveDeviceView() {
        // Real `cast call LockRegistry 0x7785338c<deviceId>` result from Fuji (2026-12-04).
        val raw = "0x" +
            "0000000000000000000000000000000000000000000000000000000000000001" +
            "0000000000000000000000000000000000000000000000000000000000000003" +
            "000000000000000000000000000000000000000000000000000000006b120b0d" +
            "0000000000000000000000000000000000000000000000000000000000000000" +
            "0000000000000000000000000000000000000000000000000000000000000000" +
            "000000000000000000000000000000000000000000000000000000000003f480"
        val v = Abi.decodeDeviceView(raw)
        assertEquals(DeviceView(BigInteger.ONE, 3, 1796344589L, false, false, 259200L), v)
    }
}
