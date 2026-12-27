import Foundation
import Capacitor
import HealthKit

@objc(MeetReadyHealthPlugin)
public class MeetReadyHealthPlugin: CAPPlugin, CAPBridgedPlugin {
  public let identifier = "MeetReadyHealthPlugin"
  public let jsName = "MeetReadyHealth"
  public let pluginMethods: [CAPPluginMethod] = [
    CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "queryRecoveryDays", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "queryWorkouts", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "saveWorkout", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "enableBackgroundSync", returnType: CAPPluginReturnPromise)
  ]

  private let healthStore = HKHealthStore()
  private var activeObserverQueries: [HKObserverQuery] = []

  private func readTypesSet() -> Set<HKObjectType> {
    var types: Set<HKObjectType> = [HKObjectType.workoutType()]
    if let hr = HKObjectType.quantityType(forIdentifier: .heartRate) {
      types.insert(hr)
    }
    if let hrv = HKObjectType.quantityType(forIdentifier: .heartRateVariabilitySDNN) {
      types.insert(hrv)
    }
    if let rhr = HKObjectType.quantityType(forIdentifier: .restingHeartRate) {
      types.insert(rhr)
    }
    if let sleep = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) {
      types.insert(sleep)
    }
    return types
  }

  private func mapWorkoutActivityType(_ type: HKWorkoutActivityType) -> String {
    switch type {
    case .running:
      return "Run"
    case .cycling:
      return "Ride"
    case .swimming:
      return "Swim"
    case .walking:
      return "Walk"
    case .hiking:
      return "Hike"
    case .functionalStrengthTraining,
         .traditionalStrengthTraining,
         .coreTraining,
         .highIntensityIntervalTraining:
      return "Strength"
    case .rowing:
      return "Row"
    case .elliptical:
      return "Elliptical"
    default:
      return "Workout"
    }
  }

  private func writeTypesSet() -> Set<HKSampleType> {
    return [HKObjectType.workoutType()]
  }

  @objc func isAvailable(_ call: CAPPluginCall) {
    call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
  }

  @objc func requestAuthorization(_ call: CAPPluginCall) {
    guard HKHealthStore.isHealthDataAvailable() else {
      call.resolve(["granted": false])
      return
    }
    let writeRequested = (call.getArray("write", String.self) ?? []).count > 0
    let shareTypes: Set<HKSampleType> = writeRequested ? writeTypesSet() : []
    healthStore.requestAuthorization(toShare: shareTypes, read: readTypesSet()) { success, error in
      if let error = error {
        call.reject(error.localizedDescription)
        return
      }
      call.resolve(["granted": success])
    }
  }

  @objc func queryRecoveryDays(_ call: CAPPluginCall) {
    guard HKHealthStore.isHealthDataAvailable() else {
      call.resolve(["samples": []])
      return
    }
    let days = max(1, min(30, call.getInt("days") ?? 14))
    let endDate = Date()
    let startDate = Calendar.current.date(byAdding: .day, value: -days, to: endDate) ?? endDate
    let predicate = HKQuery.predicateForSamples(withStart: startDate, end: endDate, options: .strictStartDate)

    let dayFormatter = DateFormatter()
    dayFormatter.dateFormat = "yyyy-MM-dd"
    dayFormatter.timeZone = TimeZone.current

    let group = DispatchGroup()
    var byDay: [String: [String: Any]] = [:]
    let lock = NSLock()

    func ensureDay(_ dateStr: String) {
      if byDay[dateStr] == nil {
        byDay[dateStr] = ["date": dateStr, "source": "APPLE_HEALTHKIT"]
      }
    }

    if let rhrType = HKObjectType.quantityType(forIdentifier: .restingHeartRate) {
      group.enter()
      let q = HKSampleQuery(sampleType: rhrType, predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, _ in
        defer { group.leave() }
        guard let qSamples = samples as? [HKQuantitySample] else { return }
        let unit = HKUnit.count().unitDivided(by: HKUnit.minute())
        lock.lock()
        for sample in qSamples {
          let key = dayFormatter.string(from: sample.endDate)
          ensureDay(key)
          byDay[key]?["restingHR"] = round(sample.quantity.doubleValue(for: unit))
        }
        lock.unlock()
      }
      healthStore.execute(q)
    }

    if let hrvType = HKObjectType.quantityType(forIdentifier: .heartRateVariabilitySDNN) {
      group.enter()
      let q = HKSampleQuery(sampleType: hrvType, predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, _ in
        defer { group.leave() }
        guard let qSamples = samples as? [HKQuantitySample] else { return }
        let unit = HKUnit.secondUnit(with: .milli)
        var dailyValues: [String: [Double]] = [:]
        for sample in qSamples {
          let key = dayFormatter.string(from: sample.endDate)
          dailyValues[key, default: []].append(sample.quantity.doubleValue(for: unit))
        }
        lock.lock()
        for (key, vals) in dailyValues where !vals.isEmpty {
          ensureDay(key)
          let avg = vals.reduce(0.0, +) / Double(vals.count)
          byDay[key]?["hrvSdnnMs"] = (avg * 10.0).rounded() / 10.0
        }
        lock.unlock()
      }
      healthStore.execute(q)
    }

    if let sleepType = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) {
      group.enter()
      let q = HKSampleQuery(sampleType: sleepType, predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, _ in
        defer { group.leave() }
        guard let cSamples = samples as? [HKCategorySample] else { return }
        var totalByDay: [String: Double] = [:]
        var deepByDay: [String: Double] = [:]
        var remByDay: [String: Double] = [:]
        for sample in cSamples {
          let dur = sample.endDate.timeIntervalSince(sample.startDate)
          guard dur > 0 else { continue }
          let val = sample.value
          if val == HKCategoryValueSleepAnalysis.inBed.rawValue || val == HKCategoryValueSleepAnalysis.awake.rawValue {
            continue
          }
          let key = dayFormatter.string(from: sample.endDate)
          totalByDay[key, default: 0] += dur
          if #available(iOS 16.0, *) {
            if val == HKCategoryValueSleepAnalysis.asleepDeep.rawValue {
              deepByDay[key, default: 0] += dur
            } else if val == HKCategoryValueSleepAnalysis.asleepREM.rawValue {
              remByDay[key, default: 0] += dur
            }
          }
        }
        lock.lock()
        for (key, secs) in totalByDay {
          ensureDay(key)
          byDay[key]?["sleepSecs"] = Int(secs.rounded())
          if let deep = deepByDay[key] { byDay[key]?["deepSleepSecs"] = Int(deep.rounded()) }
          if let rem = remByDay[key] { byDay[key]?["remSleepSecs"] = Int(rem.rounded()) }
        }
        lock.unlock()
      }
      healthStore.execute(q)
    }

    group.notify(queue: .main) {
      let sorted = byDay.keys.sorted().compactMap { byDay[$0] }
      call.resolve(["samples": sorted])
    }
  }

  @objc func queryWorkouts(_ call: CAPPluginCall) {
    guard HKHealthStore.isHealthDataAvailable() else {
      call.resolve(["workouts": []])
      return
    }
    let days = max(1, min(90, call.getInt("days") ?? 14))
    let endDate = Date()
    let startDate = Calendar.current.date(byAdding: .day, value: -days, to: endDate) ?? endDate
    let predicate = HKQuery.predicateForSamples(withStart: startDate, end: endDate, options: .strictStartDate)
    let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)
    let iso = ISO8601DateFormatter()

    let query = HKSampleQuery(sampleType: HKObjectType.workoutType(), predicate: predicate, limit: 100, sortDescriptors: [sort]) { _, samples, error in
      if let error = error {
        call.reject(error.localizedDescription)
        return
      }
      let workouts = (samples as? [HKWorkout] ?? []).map { w -> [String: Any] in
        let isIndoor =
          (w.metadata?[HKMetadataKeyIndoorWorkout] as? Bool) ??
          (w.metadata?[HKMetadataKeyIndoorWorkout] as? NSNumber)?.boolValue ??
          false
        var item: [String: Any] = [
          "id": w.uuid.uuidString,
          "startDateIso": iso.string(from: w.startDate),
          "endDateIso": iso.string(from: w.endDate),
          "durationSecs": Int(w.duration.rounded()),
          "workoutType": self.mapWorkoutActivityType(w.workoutActivityType),
          "sourceName": w.sourceRevision.source.name,
          "sourceBundleId": w.sourceRevision.source.bundleIdentifier,
          "isIndoor": isIndoor
        ]
        if let brandTitle = w.metadata?[HKMetadataKeyWorkoutBrandName] as? String, !brandTitle.isEmpty {
          item["title"] = brandTitle
        }
        if let dist = w.totalDistance {
          item["distanceMeters"] = dist.doubleValue(for: .meter())
        }
        if let energy = w.totalEnergyBurned {
          item["caloriesKcal"] = energy.doubleValue(for: .kilocalorie())
        }
        if let elevQty = w.metadata?[HKMetadataKeyElevationAscended] as? HKQuantity {
          item["elevationGainMeters"] = elevQty.doubleValue(for: .meter())
        }
        if #available(iOS 16.0, *),
           let hrType = HKQuantityType.quantityType(forIdentifier: .heartRate),
           let hrStats = w.statistics(for: hrType) {
          let bpmUnit = HKUnit.count().unitDivided(by: .minute())
          if let avg = hrStats.averageQuantity()?.doubleValue(for: bpmUnit), avg > 0 {
            item["avgHr"] = round(avg)
          }
          if let max = hrStats.maximumQuantity()?.doubleValue(for: bpmUnit), max > 0 {
            item["maxHr"] = round(max)
          }
        }
        return item
      }
      call.resolve(["workouts": workouts])
    }
    healthStore.execute(query)
  }

  @objc func saveWorkout(_ call: CAPPluginCall) {
    guard HKHealthStore.isHealthDataAvailable() else {
      call.resolve(["saved": false])
      return
    }
    let iso = ISO8601DateFormatter()
    guard let startStr = call.getString("startDateIso"),
          let endStr = call.getString("endDateIso"),
          let startDate = iso.date(from: startStr),
          let endDate = iso.date(from: endStr) else {
      call.reject("Invalid startDateIso or endDateIso")
      return
    }
    let distMeters = call.getDouble("distanceMeters")
    let kcal = call.getDouble("caloriesKcal")
    let title = call.getString("title") ?? "MeetReady Trackside Session"

    let distQty = distMeters.map { HKQuantity(unit: .meter(), doubleValue: $0) }
    let energyQty = kcal.map { HKQuantity(unit: .kilocalorie(), doubleValue: $0) }
    let workout = HKWorkout(
      activityType: .running,
      start: startDate,
      end: endDate,
      workoutEvents: nil,
      totalEnergyBurned: energyQty,
      totalDistance: distQty,
      metadata: [HKMetadataKeyWorkoutBrandName: title]
    )
    healthStore.save(workout) { success, error in
      if let error = error {
        call.reject(error.localizedDescription)
        return
      }
      call.resolve(["saved": success, "id": workout.uuid.uuidString])
    }
  }

  @objc func enableBackgroundSync(_ call: CAPPluginCall) {
    guard HKHealthStore.isHealthDataAvailable() else {
      call.resolve(["enabled": false])
      return
    }
    let typesToObserve: [HKSampleType] = [
      HKObjectType.workoutType(),
      HKObjectType.quantityType(forIdentifier: .heartRateVariabilitySDNN),
      HKObjectType.categoryType(forIdentifier: .sleepAnalysis)
    ].compactMap { $0 }

    for existingQuery in activeObserverQueries {
      healthStore.stop(existingQuery)
    }
    activeObserverQueries.removeAll()

    for sampleType in typesToObserve {
      let query = HKObserverQuery(sampleType: sampleType, predicate: nil) { [weak self] _, completionHandler, _ in
        self?.notifyListeners("healthDataUpdated", data: ["sampleType": sampleType.identifier])
        completionHandler()
      }
      activeObserverQueries.append(query)
      healthStore.execute(query)
      healthStore.enableBackgroundDelivery(for: sampleType, frequency: .hourly) { _, _ in }
    }
    call.resolve(["enabled": true])
  }
}
