/** Sent on window when the API answers 403; PermissionContext then checks access again. */
export const PERMISSION_DENIED_EVENT = 'admin-permission-denied';

/** Socket event the backend sends when roles or this account's access changed. */
export const ACCESS_CHANGED_EVENT = 'rbac:changed';
