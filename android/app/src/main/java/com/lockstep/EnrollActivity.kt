package com.lockstep

import android.app.Activity
import android.app.AlertDialog
import android.graphics.Color
import android.os.Bundle
import android.widget.ScrollView
import android.widget.TextView
import java.security.MessageDigest
import java.security.SecureRandom
import kotlin.concurrent.thread

/** Generates the hardware P-256 key and asks the relayer to enroll it in DeviceRegistry. */
class EnrollActivity : Activity() {
    private lateinit var status: TextView
    private lateinit var idView: TextView
    private val cfg by lazy { Config(this) }
    private val store by lazy { Store(this) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        idView = Ui.text(this, "", 16f, Ui.INK, true).apply { setTextIsSelectable(true) }
        status = Ui.text(this, "", 16f, Ui.MUTED).apply { setTextIsSelectable(true) }
        val col = Ui.column(this, 24).apply {
            addView(Ui.text(context, "Enroll device", 30f, Ui.INK, true))
            addView(Ui.text(
                context,
                "Creates a P-256 key inside this phone's secure hardware (StrongBox, or TEE) and registers its " +
                    "public key on chain through the relayer. deviceId = keccak256(pubX || pubY).",
                16f, Ui.MUTED,
            ).apply { setPadding(0, Ui.dp(context, 8), 0, 0) })
            addView(Ui.card(context, Ui.text(context, "Device ID", 13f, Ui.MUTED), idView))
            addView(Ui.button(context, "Generate key & enroll", Ui.INK) { confirmGenerate() })
            addView(Ui.button(context, "Retry enroll (keep key)", Ui.CARD, Ui.INK) { run(generate = false) })
            addView(status.apply { setPadding(0, Ui.dp(context, 16), 0, 0) })
            addView(Ui.button(context, "Back", Ui.CARD, Ui.INK) { finish() })
        }
        setContentView(ScrollView(this).apply { setBackgroundColor(Color.WHITE); addView(col) })
        refreshId()
        store.enrollTxHash?.let { status.text = "Last enroll tx: $it" }
    }

    private fun refreshId() {
        idView.text = if (KeyManager.hasKey()) Hex.encode(KeyManager.deviceId()) else "No key yet"
    }

    private fun confirmGenerate() {
        if (!KeyManager.hasKey()) return run(generate = true)
        // The key is the loan's collateral identity: replacing it mid-loan would orphan the loan.
        val v = AppState.current.view
        if (!AppState.current.watching && v != null && v.loanId.signum() != 0 && !v.closed) {
            status.text = "This device backs loan #${v.loanId}. The key can be replaced after the loan is closed."
            return
        }
        AlertDialog.Builder(this)
            .setTitle("Replace device key?")
            .setMessage("A new key means a new deviceId. The old one stops sending heartbeats.")
            .setPositiveButton("Replace") { _, _ -> run(generate = true) }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun run(generate: Boolean) {
        status.text = "Working…"
        thread {
            val msg = try {
                // Attestation challenge = sha256("LOCKSTEP_ENROLL_V1" || DeviceRegistry || 16-byte nonce).
                val nonce = ByteArray(16).also { SecureRandom().nextBytes(it) }
                val challenge = MessageDigest.getInstance("SHA-256")
                    .digest("LOCKSTEP_ENROLL_V1".toByteArray() + Hex.decode(cfg.deviceRegistry) + nonce)
                var note = ""
                if (generate) {
                    val g = KeyManager.generate(challenge)
                    note = "Key: ${if (g.strongBox) "StrongBox" else "TEE"}, attestation ${if (g.attested) "yes" else "NO"}\n"
                } else if (!KeyManager.hasKey()) {
                    throw IllegalStateException("no key yet")
                }
                val (x, y) = KeyManager.publicXY()
                val id = HeartbeatSigner.deviceId(x, y)
                store.deviceId = Hex.encode(id)
                val chain = KeyManager.attestationChain()
                runOnUiThread { refreshId() }
                val tx = RelayerClient(cfg.relayerUrl).enroll(id, x, y, chain, challenge)
                store.enrollTxHash = tx
                "${note}Enrolled. tx: $tx"
            } catch (e: Exception) {
                "Failed: ${e.javaClass.simpleName}: ${e.message}"
            }
            runOnUiThread { status.text = msg }
        }
    }
}
