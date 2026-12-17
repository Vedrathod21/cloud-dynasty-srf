package com.clouddynasty.srf.mesh

import android.annotation.SuppressLint
import android.content.Context
import android.net.wifi.p2p.WifiP2pConfig
import android.net.wifi.p2p.WifiP2pManager
import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.security.MessageDigest

/**
 * SRF-001 Milestone 2 & 3 — Wi-Fi Direct Resumable Chunk Transfer Engine
 * Performs high-speed peer-to-peer chunk transfer with SHA-256 verification and
 * delta offset resumption (only retransmits missing or corrupted chunks).
 */
data class WireChunk(
    val bundleId: String,
    val chunkId: Int,
    val totalChunks: Int,
    val sha256Hex: String,
    val payload: ByteArray
)

class WifiDirectTransferEngine(
    context: Context,
    private val listenPort: Int = 9417
) {
    private val manager = context.getSystemService(Context.WIFI_P2P_SERVICE) as WifiP2pManager
    private val channel = manager.initialize(context, context.mainLooper, null)

    @SuppressLint("MissingPermission")
    fun connectToPeer(deviceAddress: String, groupOwnerIntent: Int = 6, onResult: (Boolean) -> Unit) {
        val config = WifiP2pConfig().apply {
            this.deviceAddress = deviceAddress
            this.groupOwnerIntent = groupOwnerIntent.coerceIn(0, 15)
        }
        manager.connect(channel, config, object : WifiP2pManager.ActionListener {
            override fun onSuccess() = onResult(true)
            override fun onFailure(reason: Int) = onResult(false)
        })
    }

    fun sendChunkDelta(host: String, chunks: List<WireChunk>, requestedChunkIds: Set<Int>? = null): Int {
        var sent = 0
        Socket().use { socket ->
            socket.connect(InetSocketAddress(host, listenPort), 8_000)
            val out = DataOutputStream(socket.getOutputStream())
            val toSend = if (requestedChunkIds == null) chunks else chunks.filter { it.chunkId in requestedChunkIds }
            out.writeInt(toSend.size)
            for (c in toSend) {
                out.writeUTF(c.bundleId)
                out.writeInt(c.chunkId)
                out.writeInt(c.totalChunks)
                out.writeUTF(c.sha256Hex)
                out.writeInt(c.payload.size)
                out.write(c.payload)
                sent += 1
            }
            out.flush()
        }
        return sent
    }

    fun listenOnce(onVerifiedChunk: (WireChunk) -> Unit, onCorruptChunk: (String, Int) -> Unit) {
        ServerSocket(listenPort).use { server ->
            server.accept().use { client ->
                val input = DataInputStream(client.getInputStream())
                val count = input.readInt()
                repeat(count) {
                    val bundleId = input.readUTF()
                    val chunkId = input.readInt()
                    val totalChunks = input.readInt()
                    val expectedHash = input.readUTF()
                    val len = input.readInt()
                    val bytes = ByteArray(len)
                    input.readFully(bytes)

                    val actual = sha256Hex(bytes)
                    if (actual == expectedHash) {
                        onVerifiedChunk(WireChunk(bundleId, chunkId, totalChunks, expectedHash, bytes))
                    } else {
                        onCorruptChunk(bundleId, chunkId)
                    }
                }
            }
        }
    }

    private fun sha256Hex(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
}
