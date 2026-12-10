import Foundation
import UIKit
import Capacitor
import AVFoundation
import MediaPlayer
#if canImport(ActivityKit)
import ActivityKit
#endif

@objc(MeetReadyTracksidePlugin)
public class MeetReadyTracksidePlugin: CAPPlugin, CAPBridgedPlugin {
  public let identifier = "MeetReadyTracksidePlugin"
  public let jsName = "MeetReadyTrackside"
  public let pluginMethods: [CAPPluginMethod] = [
    CAPPluginMethod(name: "startSession", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "updateSession", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "stopSession", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "setVolumeButtonSplitsEnabled", returnType: CAPPluginReturnPromise)
  ]

  private var volumeObserver: NSKeyValueObservation?
  private var hiddenVolumeView: MPVolumeView?
  private var volumeCaptureEnabled = false
  private var lastVolumeTriggerAt: TimeInterval = 0
  private var isResettingVolume = false
  private let baselineVolume: Float = 0.5

  #if canImport(ActivityKit)
  private var activeActivityId: String?
  #endif

  @objc func startSession(_ call: CAPPluginCall) {
    let sessionId = call.getString("sessionId") ?? UUID().uuidString
    let title = call.getString("title") ?? "MeetReady Trackside"
    let sessionType = call.getString("sessionType") ?? "WORKOUT"
    let startedAt = call.getDouble("startedAtEpochMs") ?? (Date().timeIntervalSince1970 * 1000.0)
    let restEnds = call.getDouble("activeRestEndsAtEpochMs")
    let lastSplit = call.getString("lastSplitLabel") ?? "Ready"
    let runnerCount = call.getInt("runnerCount") ?? 0
    let isPaused = call.getBool("isPaused") ?? false

    #if canImport(ActivityKit)
    if #available(iOS 16.2, *), ActivityAuthorizationInfo().areActivitiesEnabled {
      let attrs = MeetReadyTracksideAttributes(sessionId: sessionId, title: title, sessionType: sessionType)
      let state = MeetReadyTracksideAttributes.ContentState(
        startedAtEpochMs: startedAt,
        activeRestEndsAtEpochMs: restEnds,
        lastSplitLabel: lastSplit,
        runnerCount: runnerCount,
        isPaused: isPaused
      )
      do {
        let activity = try Activity.request(
          attributes: attrs,
          content: ActivityContent(state: state, staleDate: nil),
          pushType: nil
        )
        activeActivityId = activity.id
        call.resolve(["active": true])
        return
      } catch {
        call.resolve(["active": false])
        return
      }
    }
    #endif
    call.resolve(["active": false])
  }

  @objc func updateSession(_ call: CAPPluginCall) {
    let startedAt = call.getDouble("startedAtEpochMs") ?? (Date().timeIntervalSince1970 * 1000.0)
    let restEnds = call.getDouble("activeRestEndsAtEpochMs")
    let lastSplit = call.getString("lastSplitLabel") ?? ""
    let runnerCount = call.getInt("runnerCount") ?? 0
    let isPaused = call.getBool("isPaused") ?? false

    #if canImport(ActivityKit)
    if #available(iOS 16.2, *), let targetId = activeActivityId,
       let activity = Activity<MeetReadyTracksideAttributes>.activities.first(where: { $0.id == targetId }) {
      let state = MeetReadyTracksideAttributes.ContentState(
        startedAtEpochMs: startedAt,
        activeRestEndsAtEpochMs: restEnds,
        lastSplitLabel: lastSplit,
        runnerCount: runnerCount,
        isPaused: isPaused
      )
      Task {
        await activity.update(ActivityContent(state: state, staleDate: nil))
        call.resolve(["active": true])
      }
      return
    }
    #endif
    call.resolve(["active": false])
  }

  @objc func stopSession(_ call: CAPPluginCall) {
    #if canImport(ActivityKit)
    if #available(iOS 16.2, *) {
      let activities = Activity<MeetReadyTracksideAttributes>.activities
      Task {
        for activity in activities {
          await activity.end(nil, dismissalPolicy: .immediate)
        }
        self.activeActivityId = nil
        call.resolve()
      }
      return
    }
    #endif
    call.resolve()
  }

  @objc func setVolumeButtonSplitsEnabled(_ call: CAPPluginCall) {
    let enabled = call.getBool("enabled") ?? false
    DispatchQueue.main.async {
      if enabled == self.volumeCaptureEnabled {
        call.resolve()
        return
      }
      self.volumeCaptureEnabled = enabled
      if enabled {
        self.startVolumeButtonObservation()
      } else {
        self.stopVolumeButtonObservation()
      }
      call.resolve()
    }
  }

  private func startVolumeButtonObservation() {
    do {
      let audioSession = AVAudioSession.sharedInstance()
      try audioSession.setCategory(.ambient, options: [.mixWithOthers])
      try audioSession.setActive(true)
    } catch {
      return
    }

    if hiddenVolumeView == nil, let rootView = self.bridge?.viewController?.view {
      let volumeView = MPVolumeView(frame: CGRect(x: -1000, y: -1000, width: 1, height: 1))
      volumeView.alpha = 0.01
      rootView.addSubview(volumeView)
      hiddenVolumeView = volumeView
    }
    setSystemVolumeSilently(baselineVolume)

    volumeObserver = AVAudioSession.sharedInstance().observe(\.outputVolume, options: [.new, .old]) { [weak self] _, change in
      guard let self = self, self.volumeCaptureEnabled, !self.isResettingVolume else { return }
      let now = Date().timeIntervalSince1970
      if now - self.lastVolumeTriggerAt < 0.15 { return }
      self.lastVolumeTriggerAt = now

      let newVal = change.newValue ?? self.baselineVolume
      let oldVal = change.oldValue ?? self.baselineVolume
      let source = newVal >= oldVal ? "VOLUME_UP" : "VOLUME_DOWN"

      self.notifyListeners("tracksideAction", data: [
        "action": "CHUTE_TAP",
        "source": source,
        "timestampMs": Int64(now * 1000.0)
      ])

      DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
        self.setSystemVolumeSilently(self.baselineVolume)
      }
    }
  }

  private func stopVolumeButtonObservation() {
    volumeObserver?.invalidate()
    volumeObserver = nil
    hiddenVolumeView?.removeFromSuperview()
    hiddenVolumeView = nil
  }

  private func setSystemVolumeSilently(_ level: Float) {
    guard let slider = hiddenVolumeView?.subviews.compactMap({ $0 as? UISlider }).first else { return }
    isResettingVolume = true
    slider.value = level
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) {
      self.isResettingVolume = false
    }
  }

  deinit {
    volumeObserver?.invalidate()
  }
}
