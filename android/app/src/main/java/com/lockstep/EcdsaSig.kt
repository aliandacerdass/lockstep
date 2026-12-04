package com.lockstep

import java.math.BigInteger

/** ECDSA-P256 signature helpers: DER -> (r, s), low-s normalisation, 32-byte words. */
object EcdsaSig {
    val N = BigInteger("FFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551", 16)
    private val HALF_N: BigInteger = N.shiftRight(1)

    /** Parse `SEQUENCE { INTEGER r, INTEGER s }` as produced by `SHA256withECDSA`. */
    fun parseDer(der: ByteArray): Pair<BigInteger, BigInteger> {
        var i = 0
        require(der[i++] == 0x30.toByte()) { "not a DER sequence" }
        val seqLen = readLen(der, i).also { i = it.second }.first
        require(i + seqLen == der.size) { "bad DER sequence length" }
        fun readInt(): BigInteger {
            require(der[i++] == 0x02.toByte()) { "expected DER integer" }
            val (len, next) = readLen(der, i)
            i = next
            val v = BigInteger(1, der.copyOfRange(i, i + len))
            i += len
            return v
        }
        val r = readInt()
        val s = readInt()
        require(i == der.size) { "trailing DER bytes" }
        return r to s
    }

    private fun readLen(b: ByteArray, at: Int): Pair<Int, Int> {
        val first = b[at].toInt() and 0xff
        if (first < 0x80) return first to at + 1
        val n = first and 0x7f
        require(n in 1..2) { "unsupported DER length" }
        var len = 0
        for (k in 0 until n) len = (len shl 8) or (b[at + 1 + k].toInt() and 0xff)
        return len to at + 1 + n
    }

    /** OpenZeppelin `P256.verify` rejects s > N/2. */
    fun lowS(s: BigInteger): BigInteger = if (s > HALF_N) N - s else s

    /** DER signature -> (r, s) as 32-byte big-endian words, s normalised to low-s. */
    fun toRsLowS(der: ByteArray): Pair<ByteArray, ByteArray> {
        val (r, s) = parseDer(der)
        return Hex.word(r) to Hex.word(lowS(s))
    }

    /** (r, s) -> DER, used by tests to re-verify a normalised signature with the JCA. */
    fun toDer(r: BigInteger, s: BigInteger): ByteArray {
        fun int(v: BigInteger): ByteArray {
            val b = v.toByteArray() // minimal two's complement, keeps a 0x00 sign byte when needed
            return byteArrayOf(0x02, b.size.toByte()) + b
        }
        val body = int(r) + int(s)
        return byteArrayOf(0x30, body.size.toByte()) + body
    }
}
