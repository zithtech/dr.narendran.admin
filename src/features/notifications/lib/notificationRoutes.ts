import type { NotificationDestination } from '../api/notificationsApi';

/** The full notifications page for the signed-in role. */
export function notificationsPagePath(isPatient: boolean): string {
  return isPatient ? '/patient/notifications' : '/notifications';
}

/**
 * Where a notification opens in the patient portal. Returns null when the portal
 * has no page for it.
 */
export function patientPathFor(
  dest: Pick<NotificationDestination, 'entityType' | 'entityId'>,
): string | null {
  switch ((dest.entityType ?? '').toUpperCase()) {
    case 'APPOINTMENT':
    case 'FOLLOW_UP':
      return '/patient/appointments';
    case 'PRESCRIPTION':
      return dest.entityId
        ? `/patient/prescriptions/${encodeURIComponent(dest.entityId)}`
        : '/patient/prescriptions';
    case 'LAB_REPORT':
    case 'MEDICAL_RECORD':
      return '/patient/medical-records';
    case 'CONVERSATION':
    case 'CHAT':
      return dest.entityId
        ? `/patient/chat?conversationId=${encodeURIComponent(dest.entityId)}`
        : '/patient/chat';
    default:
      return null;
  }
}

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
    case 'SUPPORT_TICKET': {
      const page = str('userType').toUpperCase() === 'DOCTOR' ? '/doctor-support' : '/support';
      return id ? `${page}?ticketId=${encodeURIComponent(id)}` : page;
    }
    default:
      return null;
  }
}
