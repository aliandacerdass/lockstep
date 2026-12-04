package com.lockstep

import java.math.BigInteger

object Hex {
    fun encode(b: ByteArray): String = "0x" + b.joinToString("") { "%02x".format(it) }

    fun decode(s: String): ByteArray {
        var h = s.removePrefix("0x").removePrefix("0X")
        if (h.length % 2 == 1) h = "0$h"
        return ByteArray(h.length / 2) { h.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
    }

    /** Left-pad to 32 bytes (bytes32 / address as an ABI word). */
    fun word(b: ByteArray): ByteArray {
        require(b.size <= 32) { "more than 32 bytes" }
        return ByteArray(32 - b.size) + b
    }

    fun word(v: BigInteger): ByteArray {
        require(v.signum() >= 0) { "negative" }
        val raw = v.toByteArray().let { if (it.size > 1 && it[0] == 0.toByte()) it.copyOfRange(1, it.size) else it }
        return word(raw)
    }

    fun word(v: Long): ByteArray = word(BigInteger.valueOf(v))
}

/** Hand-rolled ABI helpers for the few static calls the app makes. */
object Abi {
    // Computed with `cast sig`.
    const val SEL_DEVICE_VIEW_AT = "f9598c93" // deviceViewAt(bytes32,uint256)
    const val SEL_PAID_UNTIL = "6fb936de" // paidUntil(uint256)
    const val SEL_AMOUNT_DUE = "d6445640" // amountDue(uint256)
    const val SEL_IS_CLOSED = "d5c78a28" // isClosed(uint256)

    fun call(selector: String, vararg args: ByteArray): String =
        "0x" + selector + args.joinToString("") { Hex.encode(Hex.word(it)).removePrefix("0x") }

    fun words(returnData: String): List<BigInteger> {
        val h = returnData.removePrefix("0x")
        require(h.length % 64 == 0) { "bad return length ${h.length}" }
        return (0 until h.length / 64).map { BigInteger(h.substring(it * 64, it * 64 + 64), 16) }
    }

    fun decodeDeviceView(returnData: String): DeviceView {
        val w = words(returnData)
        require(w.size >= 6) { "deviceView returned ${w.size} words" }
        return DeviceView(
            loanId = w[0],
            level = w[1].toInt(),
            paidUntil = w[2].toLong(),
            closed = w[3].signum() != 0,
            disputed = w[4].signum() != 0,
            leaseSeconds = w[5].toLong(),
        )
    }
}

/** `LockRegistry.deviceView(bytes32)` return tuple. */
data class DeviceView(
    val loanId: BigInteger,
    val level: Int,
    val paidUntil: Long,
    val closed: Boolean,
    val disputed: Boolean,
    val leaseSeconds: Long,
)
