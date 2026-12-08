import { useEffect, useState } from 'react';
import {
  fetchPushStatus,
  sendTestWebPush,
  subscribeToThreshWebPush,
  unsubscribeFromThreshWebPush,
} from '../../../utils/pushNotificationsClient';

/** Manages Web Push subscription status and device alert actions for TeamMessagingDrawer. */
export function useTeamMessagingPush(params: {
  isOpen: boolean;
  isSampleDemo: boolean;
  setStatusError: (msg: string | null) => void;
}) {
  const { isOpen, isSampleDemo, setStatusError } = params;
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushCount, setPushCount] = useState(0);
  const [pushLoading, setPushLoading] = useState(false);
  const [pushNotice, setPushNotice] = useState<string | null>(null);
  const [pushPanelExpanded, setPushPanelExpanded] = useState(false);

  useEffect(() => {
    if (!isOpen || isSampleDemo) return;
    let cancelled = false;
    void fetchPushStatus().then((status) => {
      if (cancelled) return;
      setPushEnabled(status.permission === 'granted' && status.subscriptionCount > 0);
      setPushCount(status.subscriptionCount);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isSampleDemo]);

  const handleToggleDevicePush = async () => {
    setPushLoading(true);
    setPushNotice(null);
    setStatusError(null);
    try {
      if (pushEnabled) {
        if (!isSampleDemo) {
          await unsubscribeFromThreshWebPush();
        }
        setPushEnabled(false);
        setPushCount(0);
        setPushNotice('Device push alerts paused for this browser.');
      } else {
        const res = await subscribeToThreshWebPush({
          muteQuietHours: true,
          isSampleDemoMode: isSampleDemo,
        });
        if (!res.ok) {
          setStatusError(res.error || 'Unable to enable device push alerts.');
        } else {
          setPushEnabled(true);
          setPushCount(res.subscriptionCount || 1);
          setPushNotice(
            res.demoLocalOnly
              ? 'Demo Push Alerts active (sign in on a live team to sync Web Push to phones).'
              : 'Device push alerts enabled for messages, comments & weather alerts.'
          );
        }
      }
    } finally {
      setPushLoading(false);
    }
  };

  const handleSendTestPush = async () => {
    setPushLoading(true);
    setStatusError(null);
    try {
      const res = await sendTestWebPush();
      if (!res.ok) {
        setStatusError(res.error || 'Could not send test push alert.');
      } else {
        setPushNotice(`Test notification dispatched to ${res.deliveredCount || 1} device(s).`);
      }
    } finally {
      setPushLoading(false);
    }
  };

  return {
    pushEnabled,
    pushCount,
    pushLoading,
    pushNotice,
    pushPanelExpanded,
    setPushPanelExpanded,
    handleToggleDevicePush,
    handleSendTestPush,
  };
}
