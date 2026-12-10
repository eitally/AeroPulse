import Foundation
import Capacitor
import CoreBluetooth

@objc(MeetReadyBlePlugin)
public class MeetReadyBlePlugin: CAPPlugin, CAPBridgedPlugin, CBCentralManagerDelegate, CBPeripheralDelegate {
  public let identifier = "MeetReadyBlePlugin"
  public let jsName = "MeetReadyBle"
  public let pluginMethods: [CAPPluginMethod] = [
    CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "startScan", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "stopScan", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "connect", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "disconnect", returnType: CAPPluginReturnPromise)
  ]

  private let hrServiceUUID = CBUUID(string: "180D")
  private let hrCharUUID = CBUUID(string: "2A37")
  private let rscServiceUUID = CBUUID(string: "1814")
  private let rscCharUUID = CBUUID(string: "2A53")
  private let powerServiceUUID = CBUUID(string: "1818")
  private let powerCharUUID = CBUUID(string: "2A63")
  private let batteryServiceUUID = CBUUID(string: "180F")
  private let batteryCharUUID = CBUUID(string: "2A19")

  private var central: CBCentralManager?
  private var discoveredPeripherals: [String: CBPeripheral] = [:]
  private var connectedPeripherals: [String: CBPeripheral] = [:]
  private var pendingConnectCalls: [String: CAPPluginCall] = [:]

  private func ensureCentral() -> CBCentralManager {
    if let existing = central { return existing }
    let mgr = CBCentralManager(
      delegate: self,
      queue: DispatchQueue(label: "app.meetready.mobile.ble.queue"),
      options: [CBCentralManagerOptionRestoreIdentifierKey: "app.meetready.mobile.ble"]
    )
    central = mgr
    return mgr
  }

  @objc func isAvailable(_ call: CAPPluginCall) {
    let mgr = ensureCentral()
    call.resolve(["available": mgr.state == .poweredOn || mgr.state == .unknown || mgr.state == .resetting])
  }

  @objc func startScan(_ call: CAPPluginCall) {
    let mgr = ensureCentral()
    guard mgr.state == .poweredOn else {
      call.resolve(["scanning": false])
      return
    }
    let serviceStrings = call.getArray("services", String.self) ?? ["180D", "1814", "1818"]
    let services = serviceStrings.map { CBUUID(string: $0) }
    mgr.scanForPeripherals(withServices: services, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
    call.resolve(["scanning": true])
  }

  @objc func stopScan(_ call: CAPPluginCall) {
    central?.stopScan()
    call.resolve()
  }

  @objc func connect(_ call: CAPPluginCall) {
    guard let deviceId = call.getString("deviceId"), !deviceId.isEmpty else {
      call.reject("Missing deviceId")
      return
    }
    let mgr = ensureCentral()
    if let peripheral = discoveredPeripherals[deviceId] {
      pendingConnectCalls[deviceId] = call
      mgr.connect(peripheral, options: nil)
      return
    }
    if let uuid = UUID(uuidString: deviceId),
       let retrieved = mgr.retrievePeripherals(withIdentifiers: [uuid]).first {
      discoveredPeripherals[deviceId] = retrieved
      pendingConnectCalls[deviceId] = call
      mgr.connect(retrieved, options: nil)
      return
    }
    call.reject("Peripheral not found for deviceId")
  }

  @objc func disconnect(_ call: CAPPluginCall) {
    guard let deviceId = call.getString("deviceId"),
          let peripheral = connectedPeripherals[deviceId] ?? discoveredPeripherals[deviceId] else {
      call.resolve()
      return
    }
    central?.cancelPeripheralConnection(peripheral)
    connectedPeripherals.removeValue(forKey: deviceId)
    call.resolve()
  }

  public func centralManagerDidUpdateState(_ central: CBCentralManager) {
    // Handled dynamically on scan/connect calls
  }

  public func centralManager(_ central: CBCentralManager, willRestoreState dict: [String: Any]) {
    if let restored = dict[CBCentralManagerRestoredStatePeripheralsKey] as? [CBPeripheral] {
      for p in restored {
        let id = p.identifier.uuidString
        discoveredPeripherals[id] = p
        connectedPeripherals[id] = p
        p.delegate = self
      }
    }
  }

  public func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
    let id = peripheral.identifier.uuidString
    discoveredPeripherals[id] = peripheral
    notifyListeners("bleDeviceFound", data: [
      "deviceId": id,
      "name": peripheral.name ?? (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? "BLE Sensor",
      "rssi": RSSI.intValue
    ])
  }

  public func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
    let id = peripheral.identifier.uuidString
    connectedPeripherals[id] = peripheral
    peripheral.delegate = self
    peripheral.discoverServices([hrServiceUUID, rscServiceUUID, powerServiceUUID, batteryServiceUUID])
    if let call = pendingConnectCalls.removeValue(forKey: id) {
      call.resolve(["connected": true])
    }
  }

  public func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
    let id = peripheral.identifier.uuidString
    if let call = pendingConnectCalls.removeValue(forKey: id) {
      call.reject(error?.localizedDescription ?? "Failed to connect BLE peripheral")
    }
  }

  public func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
    guard error == nil, let services = peripheral.services else { return }
    for service in services {
      if service.uuid == hrServiceUUID {
        peripheral.discoverCharacteristics([hrCharUUID], for: service)
      } else if service.uuid == rscServiceUUID {
        peripheral.discoverCharacteristics([rscCharUUID], for: service)
      } else if service.uuid == powerServiceUUID {
        peripheral.discoverCharacteristics([powerCharUUID], for: service)
      } else if service.uuid == batteryServiceUUID {
        peripheral.discoverCharacteristics([batteryCharUUID], for: service)
      }
    }
  }

  public func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
    guard error == nil, let chars = service.characteristics else { return }
    for char in chars {
      if char.properties.contains(.notify) {
        peripheral.setNotifyValue(true, for: char)
      } else if char.properties.contains(.read) {
        peripheral.readValue(for: char)
      }
    }
  }

  public func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
    guard error == nil, let data = characteristic.value, !data.isEmpty else { return }
    let bytes = [UInt8](data)
    let id = peripheral.identifier.uuidString
    let nowMs = Int64(Date().timeIntervalSince1970 * 1000.0)
    var payload: [String: Any] = ["deviceId": id, "timestampMs": nowMs]

    if characteristic.uuid == hrCharUUID {
      let flags = bytes[0]
      let is16Bit = (flags & 0x01) != 0
      var offset = 1
      let hr: Int
      if is16Bit && bytes.count >= 3 {
        hr = Int(UInt16(bytes[1]) | (UInt16(bytes[2]) << 8))
        offset = 3
      } else if bytes.count >= 2 {
        hr = Int(bytes[1])
        offset = 2
      } else {
        return
      }
      payload["heartRateBpm"] = hr
      if (flags & 0x08) != 0 { offset += 2 } // Energy Expended
      if (flags & 0x10) != 0 {
        var rrList: [Double] = []
        while offset + 1 < bytes.count {
          let rawRr = UInt16(bytes[offset]) | (UInt16(bytes[offset + 1]) << 8)
          rrList.append(((Double(rawRr) * 1000.0 / 1024.0) * 10.0).rounded() / 10.0)
          offset += 2
        }
        if !rrList.isEmpty { payload["rrIntervalsMs"] = rrList }
      }
      notifyListeners("bleTelemetry", data: payload)
    } else if characteristic.uuid == rscCharUUID && bytes.count >= 4 {
      let speedRaw = UInt16(bytes[1]) | (UInt16(bytes[2]) << 8)
      payload["runningSpeedMps"] = Double(speedRaw) / 256.0
      payload["cadenceSpm"] = Int(bytes[3]) * 2
      notifyListeners("bleTelemetry", data: payload)
    } else if characteristic.uuid == powerCharUUID && bytes.count >= 4 {
      let watts = Int16(bitPattern: UInt16(bytes[2]) | (UInt16(bytes[3]) << 8))
      payload["powerWatts"] = Int(watts)
      notifyListeners("bleTelemetry", data: payload)
    } else if characteristic.uuid == batteryCharUUID {
      payload["batteryPct"] = Int(bytes[0])
      notifyListeners("bleTelemetry", data: payload)
    }
  }
}
