package com.clouddynasty.srf.wifidirect

import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.wifi.p2p.*
import android.os.Looper
import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import kotlin.concurrent.thread

/**
 * Simplified Wi-Fi Direct manager for SRF-001.
 * Creates a group or joins, then transfers bundles over a TCP stream.
 */
class WifiDirectManager(private val context: Context) {

    private val manager: WifiP2pManager? =
        context.getSystemService(Context.WIFI_P2P_SERVICE) as? WifiP2pManager
    private val channel: WifiP2pManager.Channel? =
        manager?.initialize(context, Looper.getMainLooper(), null)

    var onPeersAvailable: ((List<WifiP2pDevice>) -> Unit)? = null
    var onConnectionInfo: ((WifiP2pInfo) -> Unit)? = null

    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
            when (intent?.action) {
                WifiP2pManager.WIFI_P2P_PEERS_CHANGED_ACTION -> {
                    manager?.requestPeers(channel) { peers ->
                        onPeersAvailable?.invoke(peers.deviceList.toList())
                    }
                }
                WifiP2pManager.WIFI_P2P_CONNECTION_CHANGED_ACTION -> {
                    manager?.requestConnectionInfo(channel) { info ->
                        if (info.groupFormed) onConnectionInfo?.invoke(info)
                    }
                }
            }
        }
    }

    fun register() {
        val filter = IntentFilter().apply {
            addAction(WifiP2pManager.WIFI_P2P_PEERS_CHANGED_ACTION)
            addAction(WifiP2pManager.WIFI_P2P_CONNECTION_CHANGED_ACTION)
            addAction(WifiP2pManager.WIFI_P2P_STATE_CHANGED_ACTION)
        }
        context.registerReceiver(receiver, filter)
    }

    fun unregister() {
        try { context.unregisterReceiver(receiver) } catch (_: Exception) {}
    }

    @SuppressLint("MissingPermission")
    fun discoverPeers() {
        manager?.discoverPeers(channel, object : WifiP2pManager.ActionListener {
            override fun onSuccess() {}
            override fun onFailure(reason: Int) {}
        })
    }

    @SuppressLint("MissingPermission")
    fun connect(device: WifiP2pDevice) {
        val config = WifiP2pConfig().apply { deviceAddress = device.deviceAddress }
        manager?.connect(channel, config, object : WifiP2pManager.ActionListener {
            override fun onSuccess() {}
            override fun onFailure(reason: Int) {}
        })
    }

    /** Send a complete bundle (byte array) to the group owner or client. */
    fun transferBytes(host: String, port: Int, data: ByteArray, isServer: Boolean) {
        thread {
            if (isServer) {
                ServerSocket(port).use { ss ->
                    ss.accept().use { sock ->
                        DataOutputStream(sock.getOutputStream()).use { out ->
                            out.writeInt(data.size)
                            out.write(data)
                            out.flush()
                        }
                    }
                }
            } else {
                Socket().use { sock ->
                    sock.connect(InetSocketAddress(host, port), 10_000)
                    DataOutputStream(sock.getOutputStream()).use { out ->
                        out.writeInt(data.size)
                        out.write(data)
                        out.flush()
                    }
                }
            }
        }
    }

    fun receiveBytes(port: Int, onReceived: (ByteArray) -> Unit) {
        thread {
            ServerSocket(port).use { ss ->
                ss.accept().use { sock ->
                    DataInputStream(sock.getInputStream()).use { inp ->
                        val len = inp.readInt()
                        val buf = ByteArray(len)
                        inp.readFully(buf)
                        onReceived(buf)
                    }
                }
            }
        }
    }
}
