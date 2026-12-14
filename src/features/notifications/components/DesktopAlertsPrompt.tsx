import { Button } from 'antd';
import { MonitorUp } from 'lucide-react';
import { useState } from 'react';

import { isPatientRole, usePermission } from '../../../context/PermissionContext';
import {
  type DesktopPermission,
  desktopPermission,
  requestDesktopPermission,
} from '../lib/desktopNotifications';

const STATUS: Record<DesktopPermission, string> = {
  granted: 'On. You will be alerted when this tab is in the background.',
  denied: 'Blocked. Allow notifications for this site in your browser settings to turn them on.',
  default:
    'Get an alert on your desktop when a notification arrives while you are in another tab or window.',
  unsupported: 'Not available in this browser.',
};

/**
 * Asks for permission to show desktop alerts. `banner` is shown in the bell
 * dropdown only until the user decides; `row` always shows the current state.
 */
export function DesktopAlertsPrompt({ variant }: { variant: 'banner' | 'row' }) {
  const [permission, setPermission] = useState<DesktopPermission>(desktopPermission);
  const [asking, setAsking] = useState(false);
  const { roleName } = usePermission();

  // Only the staff layout raises desktop alerts, so there is nothing for patients to turn on.
  if (isPatientRole(roleName)) return null;

  if (variant === 'banner' && permission !== 'default') return null;

  const turnOn = async () => {
    setAsking(true);
    setPermission(await requestDesktopPermission());
    setAsking(false);
  };

  return (
    <div className={`ui-notification-desktop is-${variant}`}>
      <span className="ui-notification-desktop-icon" aria-hidden="true">
        <MonitorUp size={16} />
      </span>
      <span className="ui-notification-desktop-text">
        <span className="ui-notification-desktop-title">Desktop alerts</span>
        <span className="ui-notification-desktop-desc">{STATUS[permission]}</span>
      </span>
      {permission === 'default' && (
        <Button
          size="small"
          type="primary"
          loading={asking}
          onClick={() => {
            void turnOn();
          }}
        >
          Turn on
        </Button>
      )}
    </div>
  );
}
