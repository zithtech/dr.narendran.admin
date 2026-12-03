import { App, Button, Drawer, Spin, Switch } from 'antd';

import { CATEGORY_LABELS, OPTIONAL_CATEGORIES } from '../api/notificationsApi';
import { usePreferences, useUpdatePreferences } from '../hooks/useNotifications';
import { DesktopAlertsPrompt } from './DesktopAlertsPrompt';

const DESCRIPTIONS: Record<(typeof OPTIONAL_CATEGORIES)[number], string> = {
  appointments: 'Bookings, reschedules, cancellations and assignments',
  reminders: 'Upcoming appointment and follow-up reminders',
  prescriptions: 'New and updated prescriptions',
  records: 'Lab reports and medical records',
  chat: 'New messages and conversations',
  announcements: 'Clinic announcements',
};

interface Props {
  open: boolean;
  onClose: () => void;
}

export function NotificationPreferencesDrawer({ open, onClose }: Props) {
  const { message } = App.useApp();
  const prefs = usePreferences(open);
  const update = useUpdatePreferences();

  let body;
  if (prefs.isPending) {
    body = (
      <div className="ui-notification-state">
        <Spin />
      </div>
    );
  } else if (prefs.isError) {
    body = (
      <div className="ui-notification-state">
        <span>Could not load your preferences.</span>
        <Button
          size="small"
          onClick={() => {
            void prefs.refetch();
          }}
        >
          Retry
        </Button>
      </div>
    );
  } else {
    body = (
      <ul className="ui-notification-prefs">
        {OPTIONAL_CATEGORIES.map((category) => (
          <li key={category} className="ui-notification-pref">
            <span>
              <span className="ui-notification-pref-label" id={`pref-${category}`}>
                {CATEGORY_LABELS[category]}
              </span>
              <span className="ui-notification-pref-desc">{DESCRIPTIONS[category]}</span>
            </span>
            <Switch
              aria-labelledby={`pref-${category}`}
              checked={prefs.data[category]}
              onChange={(checked) =>
                update.mutate(
                  { [category]: checked },
                  {
                    onError: () => {
                      void message.error('Could not save. Your previous setting was restored.');
                    },
                  },
                )
              }
            />
          </li>
        ))}
        <li className="ui-notification-pref">
          <span>
            <span className="ui-notification-pref-label" id="pref-system">
              {CATEGORY_LABELS.system}
            </span>
            <span className="ui-notification-pref-desc">
              Security and account notices are always sent.
            </span>
          </span>
          <Switch aria-labelledby="pref-system" checked disabled />
        </li>
      </ul>
    );
  }

  return (
    <Drawer title="Notification preferences" open={open} onClose={onClose} size="default">
      <p className="ui-notification-pref-intro">
        Turned-off categories are neither shown here nor pushed to your devices.
      </p>
      {body}
      <DesktopAlertsPrompt variant="row" />
    </Drawer>
  );
}
