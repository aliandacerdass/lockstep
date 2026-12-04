package com.lockstep

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.text.InputType
import android.widget.EditText
import android.widget.ScrollView
import android.widget.Switch
import android.widget.Toast

class SettingsActivity : Activity() {
    private val cfg by lazy { Config(this) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        fun field(v: String, numeric: Boolean = false) = EditText(this).apply {
            setText(v)
            textSize = 16f
            inputType = if (numeric) InputType.TYPE_CLASS_NUMBER else InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            isSingleLine = true
        }
        val relayer = field(cfg.relayerUrl)
        val deviceRpc = field(cfg.deviceRpcUrl)
        val moneyRpc = field(cfg.moneyRpcUrl)
        val chainId = field(cfg.deviceChainId.toString(), numeric = true)
        val lockReg = field(cfg.lockRegistry)
        val hub = field(cfg.heartbeatHub)
        val devReg = field(cfg.deviceRegistry)
        val pool = field(cfg.pool)
        val poll = field(cfg.pollSeconds.toString(), numeric = true)
        val payPkgs = field(cfg.paymentPackages.joinToString(","))
        val watch = field(cfg.watchDeviceId)
        val demo = Switch(this).apply {
            text = "Demo mode (heartbeat every 30 s; off = every 24 h)"
            textSize = 16f
            isChecked = cfg.demoMode
        }

        val col = Ui.column(this, 24).apply {
            addView(Ui.text(context, "Settings", 30f, Ui.INK, true))
            fun lbl(s: String) = addView(Ui.text(context, s, 13f, Ui.MUTED).apply { setPadding(0, Ui.dp(context, 14), 0, 0) })
            lbl("Relayer base URL"); addView(relayer)
            lbl("Device chain RPC (LockRegistry, HeartbeatHub)"); addView(deviceRpc)
            lbl("Money chain RPC (LockstepPool)"); addView(moneyRpc)
            lbl("Device chain EVM chainId"); addView(chainId)
            lbl("LockRegistry"); addView(lockReg)
            lbl("HeartbeatHub"); addView(hub)
            lbl("DeviceRegistry"); addView(devReg)
            lbl("LockstepPool"); addView(pool)
            lbl("Chain poll interval (seconds)"); addView(poll)
            lbl("Payment app packages (comma separated, allowed while locked)"); addView(payPkgs)
            lbl("Watch deviceId (debug; blank = this phone's key, no heartbeats when set)"); addView(watch)
            addView(demo.apply { setPadding(0, Ui.dp(context, 14), 0, 0) })
            addView(Ui.button(context, "Save", Ui.INK) {
                cfg.relayerUrl = relayer.text.toString()
                cfg.deviceRpcUrl = deviceRpc.text.toString()
                cfg.moneyRpcUrl = moneyRpc.text.toString()
                chainId.text.toString().toLongOrNull()?.let { cfg.deviceChainId = it }
                cfg.lockRegistry = lockReg.text.toString()
                cfg.heartbeatHub = hub.text.toString()
                cfg.deviceRegistry = devReg.text.toString()
                cfg.pool = pool.text.toString()
                poll.text.toString().toIntOrNull()?.let { cfg.pollSeconds = it }
                cfg.paymentPackages = payPkgs.text.toString().split(',').map { it.trim() }.filter { it.isNotEmpty() }
                cfg.watchDeviceId = watch.text.toString()
                cfg.demoMode = demo.isChecked
                HeartbeatService.start(context) // restarts the poll loop with the new settings
                Toast.makeText(context, "Saved", Toast.LENGTH_SHORT).show()
                finish()
            })
            addView(Ui.button(context, "Back", Ui.CARD, Ui.INK) { finish() })
        }
        setContentView(ScrollView(this).apply { setBackgroundColor(Color.WHITE); addView(col) })
    }
}
