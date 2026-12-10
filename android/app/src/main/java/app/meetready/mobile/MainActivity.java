package app.meetready.mobile;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import com.getcapacitor.BridgeActivity;
import app.meetready.mobile.plugins.MeetReadyBlePlugin;
import app.meetready.mobile.plugins.MeetReadyHealthPlugin;
import app.meetready.mobile.plugins.MeetReadySecureAuthPlugin;
import app.meetready.mobile.plugins.MeetReadyTracksidePlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MeetReadySecureAuthPlugin.class);
        registerPlugin(MeetReadyTracksidePlugin.class);
        registerPlugin(MeetReadyHealthPlugin.class);
        registerPlugin(MeetReadyBlePlugin.class);
        super.onCreate(savedInstanceState);
        createNotificationChannels();
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (MeetReadyTracksidePlugin.isVolumeCaptureArmed()) {
            if (keyCode == KeyEvent.KEYCODE_VOLUME_UP) {
                MeetReadyTracksidePlugin.dispatchHardwareAction("CHUTE_TAP", "VOLUME_UP");
                return true;
            }
            if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) {
                MeetReadyTracksidePlugin.dispatchHardwareAction("CHUTE_TAP", "VOLUME_DOWN");
                return true;
            }
        }
        return super.onKeyDown(keyCode, event);
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm == null) return;

            NotificationChannel safetyChannel = new NotificationChannel(
                "meetready_emergency_safety",
                "Emergency Meet Safety Alerts",
                NotificationManager.IMPORTANCE_HIGH
            );
            safetyChannel.setDescription("Lightning Hold and Heat Abort lock-screen alerts.");
            nm.createNotificationChannel(safetyChannel);

            NotificationChannel teamChannel = new NotificationChannel(
                "meetready_team_updates",
                "Team & Schedule Updates",
                NotificationManager.IMPORTANCE_DEFAULT
            );
            teamChannel.setDescription("Coach notes, workout updates, and meet announcements.");
            nm.createNotificationChannel(teamChannel);
        }
    }
}
