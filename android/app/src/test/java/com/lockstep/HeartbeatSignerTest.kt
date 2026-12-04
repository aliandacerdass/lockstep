package com.lockstep

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec

/**
 * Known vector generated with contracts/script/p256/lockstep_sign.py:
 *
 *   python lockstep_sign.py --key 0xc9afa9d845ba75166b5c215767b1d6934e50c3db36e89b127b8a622b120f6721 \
 *     --chain-id 43113 --hub 0xf66731e18D5bee5213F08D6a6bD8884ADc928571 \
 *     --id 0x9e1f7028a589abc77bf7ace839d28d67c4c3c197a7670b9e57ef4612cb05cda5 --loan-id 1 --seq 7 \
 *     --anchor-hash 0x5c6b0f4a9e0c3b8d2a1f7e6d5c4b3a29181716151413121110f0e0d0c0b0a090 --value 3
 */
class HeartbeatSignerTest {
    private val hub = "0xf66731e18D5bee5213F08D6a6bD8884ADc928571"
    private val deviceId = Hex.decode("0x9e1f7028a589abc77bf7ace839d28d67c4c3c197a7670b9e57ef4612cb05cda5")
    private val anchor = Hex.decode("0x5c6b0f4a9e0c3b8d2a1f7e6d5c4b3a29181716151413121110f0e0d0c0b0a090")
    private val expectedPayload =
        "0x7f00352be5248f9b5c482750798131d57a8de0309adfeff10c801fe39fba4a02" +
            "000000000000000000000000000000000000000000000000000000000000a869" +
            "000000000000000000000000f66731e18d5bee5213f08d6a6bd8884adc928571" +
            "9e1f7028a589abc77bf7ace839d28d67c4c3c197a7670b9e57ef4612cb05cda5" +
            "0000000000000000000000000000000000000000000000000000000000000001" +
            "0000000000000000000000000000000000000000000000000000000000000007" +
            "5c6b0f4a9e0c3b8d2a1f7e6d5c4b3a29181716151413121110f0e0d0c0b0a090" +
            "0000000000000000000000000000000000000000000000000000000000000003"
    private val expectedDigest = "0x22ad71c611ff5dd562d41f9c6389ffcd42b182ba2c7b60fff4994c5c7cf4d896"
    private val pyPubX = "0x60fed4ba255a9d31c961eb74c6356d68c049b8923b61fa6ce669622e60f29fb6"
    private val pyPubY = "0x7903fe1008b8bc99a41ae9e95628bc64f2f1b20c2d7e9f5177a3c294d4462299"
    private val pyR = "0xcc36f8f045b5c494647fe654733f7acca3af9b76298b71587a730796348fdfd1"
    private val pyS = "0x2749572f2b112fa03516fc5cbd2c545c12183edbfc97ee03034413960f9232de"

    private fun payload() = HeartbeatSigner.payload(43113, hub, deviceId, BigInteger.ONE, 7, anchor, 3)

    @Test
    fun payloadMatchesPythonReferenceByteForByte() {
        val p = payload()
        assertEquals(256, p.size)
        assertEquals(expectedPayload, Hex.encode(p))
    }

    @Test
    fun digestMatchesPythonReference() {
        assertEquals(expectedDigest, Hex.encode(HeartbeatSigner.digest(payload())))
    }

    @Test
    fun typehashIsKeccakOfName() {
        assertArrayEquals(HeartbeatSigner.HB_TYPEHASH, Keccak.hash256("LOCKSTEP_HEARTBEAT_V1".toByteArray()))
        assertArrayEquals(HeartbeatSigner.LR_TYPEHASH, Keccak.hash256("LOCKSTEP_LOCK_RECEIPT_V1".toByteArray()))
    }

    @Test
    fun deviceIdIsKeccakOfPubXY() {
        // cast keccak 0x<pubX><pubY>
        assertEquals(
            "0x1547e66da415404f4d702182db1cf7c2c5375aea1b363bd4a67803c7f704051b",
            Hex.encode(HeartbeatSigner.deviceId(Hex.decode(pyPubX), Hex.decode(pyPubY))),
        )
    }

    @Test
    fun pythonSignatureVerifiesAgainstPrecomputedDigest() {
        val pub = p256Public(BigInteger(1, Hex.decode(pyPubX)), BigInteger(1, Hex.decode(pyPubY)))
        val der = EcdsaSig.toDer(BigInteger(1, Hex.decode(pyR)), BigInteger(1, Hex.decode(pyS)))
        val v = Signature.getInstance("NONEwithECDSA").apply { initVerify(pub); update(Hex.decode(expectedDigest)) }
        assertTrue(v.verify(der))
    }

    @Test
    fun softwareKeySignatureNormalisedToLowSVerifiesAgainstDigest() {
        val kp = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
        repeat(20) {
            // Same API the phone uses: SHA256withECDSA over the raw payload.
            val der = Signature.getInstance("SHA256withECDSA").run { initSign(kp.private); update(payload()); sign() }
            val (r, s) = EcdsaSig.toRsLowS(der)
            assertEquals(32, r.size)
            assertEquals(32, s.size)
            val sInt = BigInteger(1, s)
            assertTrue("low-s", sInt <= EcdsaSig.N.shiftRight(1))
            // What the contract does: P256.verify(sha256(payload), r, s, x, y).
            val v = Signature.getInstance("NONEwithECDSA").apply { initVerify(kp.public); update(Hex.decode(expectedDigest)) }
            assertTrue(v.verify(EcdsaSig.toDer(BigInteger(1, r), sInt)))
        }
    }

    private fun p256Public(x: BigInteger, y: BigInteger): java.security.PublicKey {
        val params = AlgorithmParameters.getInstance("EC").apply { init(ECGenParameterSpec("secp256r1")) }
            .getParameterSpec(ECParameterSpec::class.java)
        return KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(x, y), params))
    }
}
