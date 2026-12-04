package com.lockstep

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.math.BigInteger
import java.util.concurrent.TimeUnit

/** Plain JSON-RPC over OkHttp; no web3 library. Read-only: this class never sends transactions. */
class ChainClient(private val http: OkHttpClient = defaultHttp) {
    data class Block(val number: Long, val hash: ByteArray)

    /**
     * Lock state with the level evaluated at `atSec`. The caller supplies the clock (the money
     * chain's block time): an idle L1 only has the time of its last block.
     */
    fun deviceViewAt(rpc: String, lockRegistry: String, deviceId: ByteArray, atSec: Long): DeviceView =
        Abi.decodeDeviceView(ethCall(rpc, lockRegistry, Abi.call(Abi.SEL_DEVICE_VIEW_AT, deviceId, Hex.word(atSec))))

    /** Timestamp of the chain's latest block (unix seconds). */
    fun latestTimestamp(rpc: String): Long {
        val blk = rpc(rpc, "eth_getBlockByNumber", JSONArray().put("latest").put(false)) as JSONObject
        return BigInteger(blk.getString("timestamp").removePrefix("0x"), 16).toLong()
    }

    fun poolPaidUntil(rpc: String, pool: String, loanId: BigInteger): Long =
        Abi.words(ethCall(rpc, pool, Abi.call(Abi.SEL_PAID_UNTIL, Hex.word(loanId))))[0].toLong()

    fun poolIsClosed(rpc: String, pool: String, loanId: BigInteger): Boolean =
        Abi.words(ethCall(rpc, pool, Abi.call(Abi.SEL_IS_CLOSED, Hex.word(loanId))))[0].signum() != 0

    fun amountDue(rpc: String, pool: String, loanId: BigInteger): BigInteger =
        Abi.words(ethCall(rpc, pool, Abi.call(Abi.SEL_AMOUNT_DUE, Hex.word(loanId))))[0]

    /**
     * Anchor block for a heartbeat: a couple of blocks behind the head, so `anchor < block.number`
     * holds at inclusion and estimation time, well inside HeartbeatHub.MAX_ANCHOR_AGE (200).
     */
    fun anchorBlock(rpc: String, lag: Long = 2): Block {
        val head = BigInteger(rpc(rpc, "eth_blockNumber", JSONArray()).toString().removePrefix("0x"), 16).toLong()
        val n = head - lag
        val blk = rpc(rpc, "eth_getBlockByNumber", JSONArray().put("0x" + n.toString(16)).put(false)) as JSONObject
        return Block(n, Hex.decode(blk.getString("hash")))
    }

    private fun ethCall(rpc: String, to: String, data: String): String {
        val res = rpc(rpc, "eth_call", JSONArray().put(JSONObject().put("to", to).put("data", data)).put("latest"))
        val hex = res.toString()
        if (hex == "0x") throw IOException("empty eth_call result (wrong address or chain?)")
        return hex
    }

    private fun rpc(url: String, method: String, params: JSONArray): Any {
        val body = JSONObject().put("jsonrpc", "2.0").put("id", 1).put("method", method).put("params", params)
        val req = Request.Builder().url(url).post(body.toString().toRequestBody(JSON)).build()
        http.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) throw IOException("RPC HTTP ${resp.code}")
            val json = JSONObject(resp.body?.string() ?: throw IOException("empty RPC body"))
            json.optJSONObject("error")?.let { throw IOException("RPC error: ${it.optString("message")}") }
            return json.get("result")
        }
    }

    companion object {
        val JSON = "application/json".toMediaType()
        val defaultHttp: OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(5, TimeUnit.SECONDS)
            .readTimeout(8, TimeUnit.SECONDS)
            .callTimeout(10, TimeUnit.SECONDS)
            .build()
    }
}
