package com.clouddynasty.srf.ble

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.le.*
import android.content.Context
import android.os.ParcelUuid
import java.util.UUID

/**
 * BLE advertisement + scan for SRF-001 neighbour discovery.
 * Service UUID is used so only SRF nodes respond.
 */
class BleDiscovery(private val context: Context) {

    companion object {
        val SRF_SERVICE_UUID: UUID = UUID.fromString("6ba7b810-9dad-11d1-80b4-00c04fd430c8")
        const val MANUFACTURER_ID = 0xCD01 // Cloud Dynasty placeholder
    }

    private val bluetoothManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
    private val adapter: BluetoothAdapter? = bluetoothManager.adapter
    private var advertiser: BluetoothLeAdvertiser? = null
    private var scanner: BluetoothLeScanner? = null

    var onPeerFound: ((String, String) -> Unit)? = null // (address, name)

    @SuppressLint("MissingPermission")
    fun startAdvertising(nodeId: String) {
        advertiser = adapter?.bluetoothLeAdvertiser ?: return
        val settings = AdvertiseSettings.Builder()
            .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_BALANCED)
            .setConnectable(true)
            .setTimeout(0)
            .build()
        val data = AdvertiseData.Builder()
            .addServiceUuid(ParcelUuid(SRF_SERVICE_UUID))
            .addServiceData(ParcelUuid(SRF_SERVICE_UUID), nodeId.take(16).toByteArray())
            .setIncludeDeviceName(true)
            .build()
        advertiser?.startAdvertising(settings, data, object : AdvertiseCallback() {
            override fun onStartSuccess(settingsInEffect: AdvertiseSettings?) {
                // ok
            }
            override fun onStartFailure(errorCode: Int) {
                // log
            }
        })
    }

    @SuppressLint("MissingPermission")
    fun startScanning() {
        scanner = adapter?.bluetoothLeScanner ?: return
        val filter = ScanFilter.Builder()
            .setServiceUuid(ParcelUuid(SRF_SERVICE_UUID))
            .build()
        val settings = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_BALANCED)
            .build()
        scanner?.startScan(listOf(filter), settings, object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult?) {
                result ?: return
                val addr = result.device?.address ?: return
                val name = result.device?.name ?: "SRF-Node"
                onPeerFound?.invoke(addr, name)
            }
        })
    }

    @SuppressLint("MissingPermission")
    fun stop() {
        advertiser?.stopAdvertising(object : AdvertiseCallback() {})
        scanner?.stopScan(object : ScanCallback() {})
    }
}
