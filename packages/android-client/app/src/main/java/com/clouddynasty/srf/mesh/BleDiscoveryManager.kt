package com.clouddynasty.srf.mesh

import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.bluetooth.le.*
import android.content.Context
import android.os.ParcelUuid
import java.nio.ByteBuffer
import java.util.UUID

/**
 * SRF-001 Milestone 2 — BLE 5.3 Low-Power Discovery & Beacon Manager
 * Advertises node ID, tier rank, battery %, and pending queue depth so nearby
 * Android/Linux peers discover each other before negotiating Wi-Fi Direct burst transfers.
 */
data class SrfBlePeer(
    val nodeId: String,
    val tierRank: Int,
    val batteryPct: Int,
    val pendingBundles: Int,
    val rssiDbm: Int,
    val seenAtMs: Long = System.currentTimeMillis()
)

class BleDiscoveryManager(
    private val context: Context,
    private val localNodeId: String,
    private val tierRank: Int
) {
    companion object {
        val SRF_SERVICE_UUID: ParcelUuid =
            ParcelUuid(UUID.fromString("00005AF1-0000-1000-8000-00805F9B34FB"))
    }

    private val bluetoothManager =
        context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
    private val peers = LinkedHashMap<String, SrfBlePeer>()

    private var scanCallback: ScanCallback? = null

    @SuppressLint("MissingPermission")
    fun startAdvertising(batteryPct: Int, pendingBundles: Int, onStatus: (String) -> Unit) {
        val advertiser = bluetoothManager.adapter?.bluetoothLeAdvertiser
            ?: return onStatus("BLE peripheral advertising unsupported on this handset")

        val settings = AdvertiseSettings.Builder()
            .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_POWER)
            .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
            .setConnectable(false)
            .build()

        // Compact 14-byte beacon payload: [tier(1B)][battery(1B)][pending(2B)][nodeId(10B)]
        val payload = ByteBuffer.allocate(14)
            .put(tierRank.toByte())
            .put(batteryPct.coerceIn(0, 100).toByte())
            .putShort(pendingBundles.coerceAtMost(65535).toShort())
            .put(localNodeId.padEnd(10, ' ').take(10).toByteArray(Charsets.US_ASCII))
            .array()

        val data = AdvertiseData.Builder()
            .addServiceUuid(SRF_SERVICE_UUID)
            .addServiceData(SRF_SERVICE_UUID, payload)
            .setIncludeDeviceName(false)
            .build()

        advertiser.startAdvertising(settings, data, object : AdvertiseCallback() {
            override fun onStartSuccess(settingsInEffect: AdvertiseSettings) {
                onStatus("BLE beacon active for $localNodeId (tier=$tierRank, bat=$batteryPct%)")
            }
            override fun onStartFailure(errorCode: Int) {
                onStatus("BLE advertise failed (code=$errorCode)")
            }
        })
    }

    @SuppressLint("MissingPermission")
    fun startScanning(onPeerDiscovered: (SrfBlePeer) -> Unit) {
        val scanner = bluetoothManager.adapter?.bluetoothLeScanner ?: return
        val filter = ScanFilter.Builder().setServiceUuid(SRF_SERVICE_UUID).build()
        val settings = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_POWER)
            .build()

        val cb = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                val raw = result.scanRecord?.getServiceData(SRF_SERVICE_UUID) ?: return
                if (raw.size < 14) return
                val buf = ByteBuffer.wrap(raw)
                val peerTier = buf.get().toInt()
                val peerBat = buf.get().toInt()
                val peerPending = buf.short.toInt() and 0xFFFF
                val idBytes = ByteArray(10)
                buf.get(idBytes)
                val peerId = String(idBytes, Charsets.US_ASCII).trim()
                if (peerId == localNodeId || peerId.isBlank()) return

                val peer = SrfBlePeer(peerId, peerTier, peerBat, peerPending, result.rssi)
                peers[peerId] = peer
                onPeerDiscovered(peer)
            }
        }
        scanCallback = cb
        scanner.startScan(listOf(filter), settings, cb)
    }

    @SuppressLint("MissingPermission")
    fun stopScanning() {
        scanCallback?.let { bluetoothManager.adapter?.bluetoothLeScanner?.stopScan(it) }
        scanCallback = null
    }

    fun snapshotPeers(): List<SrfBlePeer> = peers.values.toList()
}
