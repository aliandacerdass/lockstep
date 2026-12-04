package com.lockstep

import java.math.BigInteger
import java.security.MessageDigest

/**
 * Builds the exact bytes HeartbeatHub verifies (mirrors contracts/script/p256/lockstep_sign.py):
 *
 *   payload = typehash || chainId || hub || deviceId || loanId || seq || anchorBlockHash || state
 *             (8 x 32-byte big-endian words = abi.encode(...), 256 bytes)
 *   digest  = sha256(payload)   // SHA256withECDSA hashes the payload itself
 */
object HeartbeatSigner {
    /** keccak256("LOCKSTEP_HEARTBEAT_V1") */
    val HB_TYPEHASH: ByteArray = Hex.decode("7f00352be5248f9b5c482750798131d57a8de0309adfeff10c801fe39fba4a02")

    /** keccak256("LOCKSTEP_LOCK_RECEIPT_V1") */
    val LR_TYPEHASH: ByteArray = Hex.decode("8804e4bcd726804de44145994cffe8893c1440c487125849b73861b6d02a3fa8")

    fun payload(
        chainId: Long,
        hub: String,
        deviceId: ByteArray,
        loanId: BigInteger,
        seq: Long,
        anchorBlockHash: ByteArray,
        state: Int,
        typehash: ByteArray = HB_TYPEHASH,
    ): ByteArray {
        require(state in 0..255) { "state is a uint8" }
        return typehash +
            Hex.word(chainId) +
            Hex.word(Hex.decode(hub)) +
            Hex.word(deviceId) +
            Hex.word(loanId) +
            Hex.word(seq) +
            Hex.word(anchorBlockHash) +
            Hex.word(state.toLong())
    }

    fun digest(payload: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(payload)

    /** deviceId = keccak256(pubX || pubY), both 32-byte big-endian. */
    fun deviceId(pubX: ByteArray, pubY: ByteArray): ByteArray = Keccak.hash256(Hex.word(pubX) + Hex.word(pubY))
}
