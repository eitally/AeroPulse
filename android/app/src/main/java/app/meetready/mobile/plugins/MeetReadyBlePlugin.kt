package app.meetready.mobile.plugins

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.os.Build
import android.os.ParcelUuid
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.roundToInt

@SuppressLint("MissingPermission")
@CapacitorPlugin(name = "MeetReadyBle")
class MeetReadyBlePlugin : Plugin() {

    private val discoveredDevices = ConcurrentHashMap<String, BluetoothDevice>()
    private val activeGatts = ConcurrentHashMap<String, BluetoothGatt>()
    private val pendingConnectCalls = ConcurrentHashMap<String, PluginCall>()
    private var activeScanCallback: ScanCallback? = null

    private fun bluetoothAdapter(): BluetoothAdapter? {
        val mgr = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        return mgr?.adapter
    }

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        val adapter = bluetoothAdapter()
        val available = adapter != null && adapter.isEnabled
        call.resolve(JSObject().put("available", available))
    }

    @PluginMethod
    fun startScan(call: PluginCall) {
        val adapter = bluetoothAdapter()
        val scanner: BluetoothLeScanner? = if (adapter != null && adapter.isEnabled) {
            adapter.bluetoothLeScanner
        } else {
            null
        }
        if (scanner == null) {
            call.resolve(JSObject().put("scanning", false))
            return
        }
        stopActiveScan()

        val filters = listOf(
            ScanFilter.Builder().setServiceUuid(ParcelUuid(HR_SERVICE_UUID)).build(),
            ScanFilter.Builder().setServiceUuid(ParcelUuid(RSC_SERVICE_UUID)).build(),
            ScanFilter.Builder().setServiceUuid(ParcelUuid(POWER_SERVICE_UUID)).build()
        )
        val settings = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
            .build()

        val cb = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                val dev = result.device ?: return
                val addr = dev.address ?: return
                discoveredDevices[addr] = dev
                val ev = JSObject().apply {
                    put("deviceId", addr)
                    put("name", dev.name ?: "BLE Sensor")
                    put("rssi", result.rssi)
                }
                notifyListeners("bleDeviceFound", ev)
            }
        }
        activeScanCallback = cb
        scanner.startScan(filters, settings, cb)
        call.resolve(JSObject().put("scanning", true))
    }

    @PluginMethod
    fun stopScan(call: PluginCall) {
        stopActiveScan()
        call.resolve()
    }

    @PluginMethod
    fun connect(call: PluginCall) {
        val deviceId = call.getString("deviceId")?.trim()
        if (deviceId.isNullOrEmpty()) {
            call.reject("Missing deviceId")
            return
        }
        val adapter = bluetoothAdapter()
        val device = discoveredDevices[deviceId] ?: adapter?.getRemoteDevice(deviceId)
        if (device == null) {
            call.reject("BLE device not found")
            return
        }
        pendingConnectCalls[deviceId] = call
        val gatt = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            device.connectGatt(context, false, gattCallback, BluetoothDevice.TRANSPORT_LE)
        } else {
            device.connectGatt(context, false, gattCallback)
        }
        activeGatts[deviceId] = gatt
    }

    @PluginMethod
    fun disconnect(call: PluginCall) {
        val deviceId = call.getString("deviceId")?.trim()
        if (!deviceId.isNullOrEmpty()) {
            activeGatts.remove(deviceId)?.let { gatt ->
                gatt.disconnect()
                gatt.close()
            }
        }
        call.resolve()
    }

    private fun stopActiveScan() {
        val cb = activeScanCallback ?: return
        activeScanCallback = null
        try {
            bluetoothAdapter()?.bluetoothLeScanner?.stopScan(cb)
        } catch (_: Exception) {
            // ignore
        }
    }

    private val gattCallback = object : BluetoothGattCallback() {
        override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
            val addr = gatt.device?.address ?: return
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                pendingConnectCalls.remove(addr)?.resolve(JSObject().put("connected", true))
                gatt.discoverServices()
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                pendingConnectCalls.remove(addr)?.reject("BLE device disconnected")
                activeGatts.remove(addr)
                gatt.close()
            }
        }

        override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
            if (status != BluetoothGatt.GATT_SUCCESS) return
            val targetChars = listOf(
                HR_SERVICE_UUID to HR_CHAR_UUID,
                RSC_SERVICE_UUID to RSC_CHAR_UUID,
                POWER_SERVICE_UUID to POWER_CHAR_UUID,
                BATTERY_SERVICE_UUID to BATTERY_CHAR_UUID
            )
            for ((svcUuid, charUuid) in targetChars) {
                val ch = gatt.getService(svcUuid)?.getCharacteristic(charUuid) ?: continue
                if ((ch.properties and BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0) {
                    gatt.setCharacteristicNotification(ch, true)
                    val cccd = ch.getDescriptor(CCCD_UUID)
                    if (cccd != null) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            gatt.writeDescriptor(cccd, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)
                        } else {
                            @Suppress("DEPRECATION")
                            cccd.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                            @Suppress("DEPRECATION")
                            gatt.writeDescriptor(cccd)
                        }
                    }
                } else if ((ch.properties and BluetoothGattCharacteristic.PROPERTY_READ) != 0) {
                    gatt.readCharacteristic(ch)
                }
            }
        }

        @Suppress("DEPRECATION")
        override fun onCharacteristicChanged(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic
        ) {
            handleCharacteristicBytes(gatt.device?.address ?: "", characteristic.uuid, characteristic.value)
        }

        override fun onCharacteristicChanged(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            value: ByteArray
        ) {
            handleCharacteristicBytes(gatt.device?.address ?: "", characteristic.uuid, value)
        }

        @Suppress("DEPRECATION")
        override fun onCharacteristicRead(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            status: Int
        ) {
            if (status == BluetoothGatt.GATT_SUCCESS) {
                handleCharacteristicBytes(gatt.device?.address ?: "", characteristic.uuid, characteristic.value)
            }
        }

        override fun onCharacteristicRead(
            gatt: BluetoothGatt,
            characteristic: BluetoothGattCharacteristic,
            value: ByteArray,
            status: Int
        ) {
            if (status == BluetoothGatt.GATT_SUCCESS) {
                handleCharacteristicBytes(gatt.device?.address ?: "", characteristic.uuid, value)
            }
        }
    }

    private fun handleCharacteristicBytes(deviceId: String, charUuid: UUID, bytes: ByteArray?) {
        if (deviceId.isEmpty() || bytes == null || bytes.isEmpty()) return
        val payload = JSObject().apply {
            put("deviceId", deviceId)
            put("timestampMs", System.currentTimeMillis())
        }

        when (charUuid) {
            HR_CHAR_UUID -> {
                val flags = bytes[0].toInt() and 0xFF
                val is16Bit = (flags and 0x01) != 0
                var offset = 1
                val hr = if (is16Bit && bytes.size >= 3) {
                    offset = 3
                    (bytes[1].toInt() and 0xFF) or ((bytes[2].toInt() and 0xFF) shl 8)
                } else if (bytes.size >= 2) {
                    offset = 2
                    bytes[1].toInt() and 0xFF
                } else {
                    return
                }
                payload.put("heartRateBpm", hr)
                if ((flags and 0x08) != 0) offset += 2
                if ((flags and 0x10) != 0) {
                    val rrArr = JSArray()
                    while (offset + 1 < bytes.size) {
                        val rawRr = (bytes[offset].toInt() and 0xFF) or ((bytes[offset + 1].toInt() and 0xFF) shl 8)
                        val rrMs = ((rawRr * 1000.0 / 1024.0) * 10.0).roundToInt() / 10.0
                        rrArr.put(rrMs)
                        offset += 2
                    }
                    if (rrArr.length() > 0) payload.put("rrIntervalsMs", rrArr)
                }
                notifyListeners("bleTelemetry", payload)
            }
            RSC_CHAR_UUID -> {
                if (bytes.size >= 4) {
                    val speedRaw = (bytes[1].toInt() and 0xFF) or ((bytes[2].toInt() and 0xFF) shl 8)
                    payload.put("runningSpeedMps", speedRaw / 256.0)
                    payload.put("cadenceSpm", (bytes[3].toInt() and 0xFF) * 2)
                    notifyListeners("bleTelemetry", payload)
                }
            }
            POWER_CHAR_UUID -> {
                if (bytes.size >= 4) {
                    val watts = ((bytes[2].toInt() and 0xFF) or (bytes[3].toInt() shl 8)).toShort().toInt()
                    payload.put("powerWatts", watts)
                    notifyListeners("bleTelemetry", payload)
                }
            }
            BATTERY_CHAR_UUID -> {
                payload.put("batteryPct", bytes[0].toInt() and 0xFF)
                notifyListeners("bleTelemetry", payload)
            }
        }
    }

    override fun handleOnDestroy() {
        stopActiveScan()
        for (gatt in activeGatts.values) {
            gatt.close()
        }
        activeGatts.clear()
        super.handleOnDestroy()
    }

    companion object {
        private val HR_SERVICE_UUID = UUID.fromString("0000180d-0000-1000-8000-00805f9b34fb")
        private val HR_CHAR_UUID = UUID.fromString("00002a37-0000-1000-8000-00805f9b34fb")
        private val RSC_SERVICE_UUID = UUID.fromString("00001814-0000-1000-8000-00805f9b34fb")
        private val RSC_CHAR_UUID = UUID.fromString("00002a53-0000-1000-8000-00805f9b34fb")
        private val POWER_SERVICE_UUID = UUID.fromString("00001818-0000-1000-8000-00805f9b34fb")
        private val POWER_CHAR_UUID = UUID.fromString("00002a63-0000-1000-8000-00805f9b34fb")
        private val BATTERY_SERVICE_UUID = UUID.fromString("0000180f-0000-1000-8000-00805f9b34fb")
        private val BATTERY_CHAR_UUID = UUID.fromString("00002a19-0000-1000-8000-00805f9b34fb")
        private val CCCD_UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
    }
}
