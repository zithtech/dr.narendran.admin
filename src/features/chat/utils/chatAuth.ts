import type { ChatMessage, ChatRecipient, ChatConversation } from '../types/chat';

export interface AuthenticatedUserContext {
  id: string;
  tokenSub: string;
  username: string;
  email: string;
  role: string;
  allIds: string[];
}

/**
 * Decodes the active JWT token and resolves all available identity identifiers
 * for the currently authenticated user.
 * Self-heals `adminUserId` in localStorage if it was not previously populated.
 */
export function getAuthenticatedUser(): AuthenticatedUserContext {
  const token =
    typeof window !== 'undefined'
      ? localStorage.getItem('adminToken') ||
        localStorage.getItem('labClientToken') ||
        localStorage.getItem('clientPortalToken')
      : null;

  let tokenSub = '';
  let tokenEmail = '';
  let tokenRole = '';

  if (token) {
    try {
      const parts = token.split('.');
      if (parts.length === 3 && parts[1]) {
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const jsonStr = decodeURIComponent(
          atob(base64)
            .split('')
            .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
            .join(''),
        );
        const payload = JSON.parse(jsonStr);
        tokenSub = String(payload.sub || payload.id || payload.userId || '').trim();
        tokenEmail = String(payload.email || '').trim();
        tokenRole = String(payload.role || '').trim();
      }
    } catch {
      // Ignored
    }
  }

  const storedUserId = typeof window !== 'undefined' ? localStorage.getItem('adminUserId')?.trim() : null;
  const storedUsername = typeof window !== 'undefined' ? localStorage.getItem('adminUsername')?.trim() : null;
  const storedEmail = typeof window !== 'undefined' ? localStorage.getItem('adminEmail')?.trim() : null;
  const storedRole = typeof window !== 'undefined' ? localStorage.getItem('adminRole')?.trim() : null;

  // Self-heal localStorage: ensure adminUserId contains the canonical UUID from JWT sub
  if (tokenSub && !storedUserId && typeof window !== 'undefined') {
    try {
      localStorage.setItem('adminUserId', tokenSub);
    } catch {
      // Ignored
    }
  }

  const canonicalId = storedUserId || tokenSub || storedUsername || storedEmail || '';
  const email = storedEmail || tokenEmail || (storedUsername?.includes('@') ? storedUsername : '');
  const username = storedUsername || '';
  const role = (storedRole || tokenRole || 'ADMIN').toUpperCase();

  const idSet = new Set<string>();
  if (canonicalId) idSet.add(canonicalId.toLowerCase());
  if (tokenSub) idSet.add(tokenSub.toLowerCase());
  if (storedUserId) idSet.add(storedUserId.toLowerCase());
  if (username) idSet.add(username.toLowerCase());
  if (email) idSet.add(email.toLowerCase());

  return {
    id: canonicalId,
    tokenSub,
    username,
    email,
    role,
    allIds: Array.from(idSet),
  };
}

/**
 * Determines whether a message was sent by the authenticated user (outgoing)
 * or received from the recipient (incoming).
 */
export function isMessageOutgoing(
  m: ChatMessage,
  recipient: ChatRecipient | null,
  currentUserId?: string,
  currentUserRole?: string,
): boolean {
  // 1. Direct server/payload indicator if available
  if ((m as any).is_outgoing !== undefined) return Boolean((m as any).is_outgoing);
  if ((m as any).isOutgoing !== undefined) return Boolean((m as any).isOutgoing);

  const sId = String(m.sender_id || m.senderId || '').trim().toLowerCase();
  if (!sId || sId === 'me') return true;

  // 2. Resolve all identifiers for current authenticated user
  const authUser = getAuthenticatedUser();
  const myIds = new Set<string>(authUser.allIds);
  if (currentUserId) myIds.add(String(currentUserId).trim().toLowerCase());

  // 3. Resolve all identifiers for recipient
  const recipientIds = new Set<string>();
  if (recipient?.id) recipientIds.add(String(recipient.id).trim().toLowerCase());
  if (recipient?.user_account_id) recipientIds.add(String(recipient.user_account_id).trim().toLowerCase());
  if (recipient?.email) recipientIds.add(String(recipient.email).trim().toLowerCase());
  if (recipient?.name) recipientIds.add(String(recipient.name).trim().toLowerCase());

  // 4. Direct match with current user identifiers -> Outgoing
  if (myIds.has(sId)) return true;

  // 5. Direct match with recipient identifiers -> Incoming
  if (recipientIds.has(sId)) return false;

  // 6. Check recipient_id / recipientId field on message
  const rId = String(m.recipient_id || m.recipientId || '').trim().toLowerCase();
  if (rId) {
    if (myIds.has(rId)) return false; // Message was addressed to me -> Incoming
    if (recipientIds.has(rId)) return true; // Message was addressed to recipient -> Outgoing
  }

  // 7. Role-based matching
  const sRole = String(m.sender_role || m.senderRole || '').toUpperCase();
  const myRole = String(currentUserRole || authUser.role || '').toUpperCase();
  const recRole = String(recipient?.role || '').toUpperCase();

  if (sRole && myRole && sRole === myRole && sRole !== recRole) return true;
  if (sRole && recRole && sRole === recRole && sRole !== myRole) return false;

  // 8. In a 1-on-1 direct conversation with a known recipient:
  // If the sender is NOT the recipient, it must have been sent by the logged-in user.
  if (recipientIds.size > 0 && !recipientIds.has(sId)) {
    return true;
  }

  return false;
}

/**
 * Resolves the true display role of a conversation recipient, ensuring
 * Admin and Super Admin users are not mislabeled as 'DOCTOR'.
 */
export function resolveRecipientRole(
  conv: ChatConversation,
  recipientName: string,
  recipientId: string,
  directoryUsers: ChatRecipient[] = [],
): string {
  // 1. Direct role from conversation payload
  if (conv.role && conv.role !== 'Doctor') {
    return conv.role.toUpperCase();
  }
  if ((conv as any).recipient_role) {
    return String((conv as any).recipient_role).toUpperCase();
  }

  // 2. Match from directory list (others, doctors, patients)
  const dirMatch = directoryUsers.find((u) => {
    const idMatch = recipientId && (u.id === recipientId || u.user_account_id === recipientId);
    const nameMatch =
      recipientName &&
      (u.name.toLowerCase() === recipientName.toLowerCase() ||
        u.email?.toLowerCase() === recipientName.toLowerCase());
    return idMatch || nameMatch;
  });

  if (dirMatch?.role) {
    return dirMatch.role.toUpperCase();
  }

  // 3. Inspect specialization or role hints
  const specUpper = String(conv.specialization || '').toUpperCase();
  if (specUpper.includes('SUPER')) return 'SUPER_ADMIN';
  if (specUpper.includes('ADMIN')) return 'ADMIN';
  if (specUpper.includes('STAFF')) return 'STAFF';

  // 4. Clinical role heuristics
  if (conv.patient_name === recipientName && conv.doctor_name !== recipientName) {
    return 'PATIENT';
  }
  if (
    conv.doctor_name === recipientName &&
    !recipientName.includes('@') &&
    conv.specialization !== 'SUPER_ADMIN' &&
    conv.specialization !== 'ADMIN'
  ) {
    return 'DOCTOR';
  }

  return 'ADMIN';
}
