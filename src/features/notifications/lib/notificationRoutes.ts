import type { NotificationDestination } from '../api/notificationsApi';

/**
 * Where a notification opens in the admin web. The server's `route` names a
 * mobile-app screen, so the admin web maps by entity instead. Returns null
 * when there is nothing specific to open.
 */
export function adminPathFor(
  dest: Pick<NotificationDestination, 'entityType' | 'entityId' | 'data'>,
): string | null {
  const type = (dest.entityType ?? '').toUpperCase();
  const id = dest.entityId ?? '';
  const data = dest.data ?? {};
  const str = (key: string): string => {
    const value = data[key];
    return typeof value === 'string' ? value : '';
  };

  switch (type) {
    case 'APPOINTMENT':
      return id ? `/appointments?appointmentId=${encodeURIComponent(id)}` : '/appointments';
    case 'CONVERSATION':
    case 'CHAT': {
      const conversationId = id || str('conversationId');
      return conversationId
        ? `/chat?conversationId=${encodeURIComponent(conversationId)}`
        : '/chat';
    }
    case 'LAB_REPORT':
    case 'MEDICAL_RECORD': {
      const patientId = str('patientId');
      return patientId ? `/medical-records/${encodeURIComponent(patientId)}` : '/medical-records';
    }
    case 'PRESCRIPTION':
      return '/prescriptions';
    case 'FOLLOW_UP':
      return '/appointments';
    default:
      return null;
  }
}
