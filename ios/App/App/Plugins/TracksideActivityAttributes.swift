import Foundation
#if canImport(ActivityKit)
import ActivityKit

@available(iOS 16.2, *)
public struct MeetReadyTracksideAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    public var startedAtEpochMs: Double
    public var activeRestEndsAtEpochMs: Double?
    public var lastSplitLabel: String
    public var runnerCount: Int
    public var isPaused: Bool

    public init(
      startedAtEpochMs: Double,
      activeRestEndsAtEpochMs: Double?,
      lastSplitLabel: String,
      runnerCount: Int,
      isPaused: Bool
    ) {
      self.startedAtEpochMs = startedAtEpochMs
      self.activeRestEndsAtEpochMs = activeRestEndsAtEpochMs
      self.lastSplitLabel = lastSplitLabel
      self.runnerCount = runnerCount
      self.isPaused = isPaused
    }
  }

  public var sessionId: String
  public var title: String
  public var sessionType: String

  public init(sessionId: String, title: String, sessionType: String) {
    self.sessionId = sessionId
    self.title = title
    self.sessionType = sessionType
  }
}
#endif
