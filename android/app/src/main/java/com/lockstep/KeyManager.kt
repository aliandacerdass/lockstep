package com.lockstep

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.ProviderException
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec

/**
 * Hardware-backed P-256 device key in Android Keystore (StrongBox first, TEE fallback).
 * No user authentication is required: disabling the screen lock must not invalidate the key.
 */
object KeyManager {
    private const val TAG = "KeyManager"
    private const val ALIAS = "lockstep_device_key_v1"
    private const val PROVIDER = "AndroidKeyStore"

    data class Generated(val strongBox: Boolean, val attested: Boolean)

    private fun keyStore() = KeyStore.getInstance(PROVIDER).apply { load(null) }

    fun hasKey(): Boolean = keyStore().containsAlias(ALIAS)

    fun delete() = keyStore().deleteEntry(ALIAS)

    /** @param challenge attestation challenge (<= 128 bytes) */
    fun generate(challenge: ByteArray): Generated {
        if (hasKey()) delete()
        try {
            gen(challenge, strongBox = true)
            return Generated(strongBox = true, attested = true)
        } catch (e: ProviderException) {
            // StrongBoxUnavailableException is a ProviderException; some devices throw the parent type.
            Log.i(TAG, "StrongBox unavailable, using TEE", e)
        }
        try {
            gen(challenge, strongBox = false)
            return Generated(strongBox = false, attested = true)
        } catch (e: ProviderException) {
            // Some emulators / old devices cannot attest; the relayer then sees a 1-cert chain.
            Log.w(TAG, "attestation failed, generating without challenge", e)
        }
        gen(null, strongBox = false)
        return Generated(strongBox = false, attested = false)
    }

    private fun gen(challenge: ByteArray?, strongBox: Boolean) {
        val spec = KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN)
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .apply {
                if (challenge != null) setAttestationChallenge(challenge)
                if (strongBox) setIsStrongBoxBacked(true)
            }
            .build()
        KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, PROVIDER).apply {
            initialize(spec)
            generateKeyPair()
        }
    }

    /** Public key as (X, Y), 32 bytes each. */
    fun publicXY(): Pair<ByteArray, ByteArray> {
        val pub = keyStore().getCertificate(ALIAS).publicKey as ECPublicKey
        return Hex.word(pub.w.affineX) to Hex.word(pub.w.affineY)
    }

    fun deviceId(): ByteArray = publicXY().let { (x, y) -> HeartbeatSigner.deviceId(x, y) }

    /** Attestation certificate chain, leaf first, each DER cert base64 (NO_WRAP). */
    fun attestationChain(): List<String> =
        keyStore().getCertificateChain(ALIAS).map { Base64.encodeToString(it.encoded, Base64.NO_WRAP) }

    /** SHA256withECDSA over the payload -> (r, s) 32-byte words, low-s. */
    fun sign(payload: ByteArray): Pair<ByteArray, ByteArray> {
        val key = keyStore().getKey(ALIAS, null) as PrivateKey
        val der = Signature.getInstance("SHA256withECDSA").run {
            initSign(key)
            update(payload)
            sign()
        }
        return EcdsaSig.toRsLowS(der)
    }
}
