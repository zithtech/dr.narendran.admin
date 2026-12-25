import { describe, expect, it } from 'vitest';

import { adminPathFor } from '../features/notifications/lib/notificationRoutes';

describe('support ticket notifications', () => {
  it('open the ticket on the support page of its audience', () => {
    expect(
      adminPathFor({ entityType: 'SUPPORT_TICKET', entityId: 't1', data: { userType: 'PATIENT' } }),
    ).toBe('/support?ticketId=t1');
    expect(
      adminPathFor({ entityType: 'SUPPORT_TICKET', entityId: 't 2', data: { userType: 'DOCTOR' } }),
    ).toBe('/doctor-support?ticketId=t%202');
    expect(adminPathFor({ entityType: 'SUPPORT_TICKET', entityId: null, data: {} })).toBe('/support');
  });
});
