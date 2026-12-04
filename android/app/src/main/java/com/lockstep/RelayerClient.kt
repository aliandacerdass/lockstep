package com.lockstep

import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.math.BigInteger
import java.util.concurrent.TimeUnit

/** POSTs signed requests to the relayer, which wraps them into Fuji transactions. See RELAYER_API.md. */
class RelayerClient(private val baseUrl: String) {
    private val http = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .callTimeout(40, TimeUnit.SECONDS)
        .build()

    /** POST /api/relay/enroll -> txHash */
    fun enroll(deviceId: ByteArray, pubX: ByteArray, pubY: ByteArray, attestationChain: List<String>, challenge: ByteArray): String =
        post(
            "/api/relay/enroll",
            JSONObject()
                .put("deviceId", Hex.encode(deviceId))
                .put("pubX", Hex.encode(pubX))
                .put("pubY", Hex.encode(pubY))
                .put("attestationChain", JSONArray(attestationChain))
                .put("challenge", Hex.encode(challenge)),
        )

    /** POST /api/relay/heartbeat -> txHash */
    fun heartbeat(deviceId: ByteArray, loanId: BigInteger, seq: Long, anchor: Long, state: Int, r: ByteArray, s: ByteArray): String =
        post(
            "/api/relay/heartbeat",
            JSONObject()
                .put("deviceId", Hex.encode(deviceId))
                .put("loanId", loanId.toString())
                .put("seq", seq)
                .put("anchor", anchor)
                .put("state", state)
                .put("r", Hex.encode(r))
                .put("s", Hex.encode(s)),
        )

    private fun post(path: String, body: JSONObject): String {
        val req = Request.Builder()
            .url(baseUrl.trimEnd('/') + path)
            .post(body.toString().toRequestBody(ChainClient.JSON))
            .apply { if (BuildConfig.RELAY_TOKEN.isNotEmpty()) header("Authorization", "Bearer ${BuildConfig.RELAY_TOKEN}") }
            .build()
        http.newCall(req).execute().use { resp ->
            val text = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) throw IOException("relayer HTTP ${resp.code}: ${text.take(200)}")
            return JSONObject(text).getString("txHash")
        }
    }
}
