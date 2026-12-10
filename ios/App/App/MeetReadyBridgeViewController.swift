import UIKit
import Capacitor

class MeetReadyBridgeViewController: CAPBridgeViewController {
  override open func capacitorDidLoad() {
    bridge?.registerPluginInstance(MeetReadySecureAuthPlugin())
    bridge?.registerPluginInstance(MeetReadyTracksidePlugin())
    bridge?.registerPluginInstance(MeetReadyHealthPlugin())
    bridge?.registerPluginInstance(MeetReadyBlePlugin())
  }
}
