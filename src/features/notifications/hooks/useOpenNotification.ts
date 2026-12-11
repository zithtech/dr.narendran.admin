import { App } from 'antd';
import axios from 'axios';
import { useCallback } from 'react';
import { useNavigate } from 'react-router';

import { isPatientRole, usePermission } from '../../../context/PermissionContext';
import { type AppNotification, fetchDestination } from '../api/notificationsApi';
import { adminPathFor, patientPathFor } from '../lib/notificationRoutes';
import { useMarkRead } from './useNotifications';

/**
 * Opening a notification: mark it read, ask the server whether its target is
 * still accessible (it may have been cancelled, deleted or reassigned), then
 * go there. Nothing is opened without that check.
 */
export function useOpenNotification(afterOpen?: () => void) {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const markRead = useMarkRead();
  const isPatient = isPatientRole(usePermission().roleName);

  return useCallback(
    async (notification: AppNotification) => {
      if (!notification.isRead) markRead.mutate(notification.id);
      if (!notification.entityType || !notification.entityId) {
        afterOpen?.();
        return;
      }
      try {
        const dest = await fetchDestination(notification.id);
        const path = isPatient ? patientPathFor(dest) : adminPathFor(dest);
        afterOpen?.();
        if (path) void navigate(path);
      } catch (err) {
        const status = axios.isAxiosError(err) ? err.response?.status : undefined;
        if (status === 403) {
          void message.warning('You no longer have access to this item.');
        } else if (status === 404) {
          void message.info('This item is no longer available.');
        } else {
          void message.error('Could not open this notification. Please try again.');
        }
      }
    },
    [afterOpen, isPatient, markRead, message, navigate],
  );
}
