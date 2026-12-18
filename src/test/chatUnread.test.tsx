import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { chatApi } from '../features/chat/api/chatApi';
import { ChatPage } from '../features/chat/pages/ChatPage';

// Unread badges in the doctor's chat page: Direct Messages and My Patients
// must agree, and the socket must never inflate them.

const openView = vi.hoisted(() => ({
  current: null as null | {
    onFollowingChange: (following: boolean) => void;
    onMessagesRead: (id: string) => void;
  },
}));
const socketHandlers = new Map<string, (payload: unknown) => void>();

vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({
    roleName: 'DOCTOR',
    isSystemAdmin: false,
    canView: () => true,
    canCreate: () => true,
    canWithFallback: () => true,
    hasPermission: () => true,
  }),
}));
vi.mock('../features/chat/services/chatSocket', () => ({
  chatSocket: {
    connect: vi.fn(),
    on: vi.fn((event: string, handler: (payload: unknown) => void) => {
      socketHandlers.set(event, handler);
    }),
    off: vi.fn(),
    emit: vi.fn(),
  },
}));
vi.mock('../features/chat/utils/chatAuth', () => ({
  getAuthenticatedUser: () => ({ id: 'doctor-account', username: 'priyan' }),
  resolveRecipientRole: () => 'PATIENT',
}));
vi.mock('../features/chat/components/ChatConversationView', () => ({
  ChatConversationView: (props: {
    conversationId: string | null;
    onFollowingChange: (following: boolean) => void;
    onMessagesRead: (id: string) => void;
  }) => {
    openView.current = props;
    return <div data-testid="open-conversation">{props.conversationId}</div>;
  },
}));
vi.mock('../features/chat/api/chatApi', () => ({
  chatApi: {
    getDoctors: vi.fn(),
    getOtherUsers: vi.fn(),
    getPatients: vi.fn(),
    getMyPatients: vi.fn(),
    getConversations: vi.fn(),
  },
}));

const CONVERSATION = {
  id: 'conv-priya',
  patient_id: 'patient-priya',
  doctor_id: 'doctor-priyan',
  recipient_id: 'patient-priya',
  name: 'Priya',
  last_message: 'hello doctor',
  last_message_at: '2026-12-07T10:00:00.000Z',
  created_at: '2026-12-07T09:00:00.000Z',
  unread_count: 2,
};
const OTHER_CONVERSATION = {
  id: 'conv-subha',
  patient_id: 'patient-subha',
  doctor_id: 'doctor-priyan',
  recipient_id: 'patient-subha',
  name: 'Subha',
  last_message: 'thanks',
  last_message_at: '2026-12-07T08:00:00.000Z',
  created_at: '2026-12-07T08:00:00.000Z',
  unread_count: 0,
};
const MY_PATIENTS = [
  {
    id: 'patient-priya',
    user_account_id: 'priya-account',
    name: 'Priya',
    role: 'PATIENT',
    conversation_id: 'conv-priya',
    last_message: 'hello doctor',
    last_message_at: '2026-12-07T10:00:00.000Z',
    unread_count: 2,
  },
  {
    id: 'patient-subha',
    user_account_id: 'subha-account',
    name: 'Subha',
    role: 'PATIENT',
    conversation_id: 'conv-subha',
    last_message: 'thanks',
    last_message_at: '2026-12-07T08:00:00.000Z',
    unread_count: 0,
  },
];

function patientMessage(id: string, conversationId: string, text = 'are you there?') {
  return {
    id,
    conversation_id: conversationId,
    sender_id: conversationId === 'conv-priya' ? 'priya-account' : 'subha-account',
    sender_type: 'PATIENT',
    message: text,
    sent_at: '2026-12-07T11:00:00.000Z',
  };
}

async function renderChat(initialEntry = '/support/chat') {
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ChatPage />
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { name: 'Priya' });
  fireEvent.click(screen.getByRole('button', { name: /My Patients/ }));
  await screen.findByText('Subha', { selector: 'p' });
}

function sendSocket(payload: unknown) {
  act(() => {
    socketHandlers.get('chat:message')?.(payload);
  });
}

/** The Direct Messages badge for a name, or null when none is shown. */
function directMessageBadge(name: string): string | null {
  const row = screen.getByRole('heading', { name }).closest('.cursor-pointer');
  if (!(row instanceof HTMLElement)) throw new Error(`No Direct Messages row for ${name}`);
  return row.querySelector('span.bg-blue-600')?.textContent ?? null;
}

/** The My Patients badge for a name, or null when none is shown. */
function myPatientsBadge(name: string): string | null {
  const row = screen.getByText(name, { selector: 'p' }).closest('.cursor-pointer');
  if (!(row instanceof HTMLElement)) throw new Error(`No My Patients row for ${name}`);
  return within(row).queryByLabelText(/unread$/)?.textContent ?? null;
}

describe('Chat unread badges', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    socketHandlers.clear();
    vi.mocked(chatApi.getDoctors).mockResolvedValue([]);
    vi.mocked(chatApi.getOtherUsers).mockResolvedValue([]);
    vi.mocked(chatApi.getPatients).mockResolvedValue([]);
    vi.mocked(chatApi.getMyPatients).mockResolvedValue(MY_PATIENTS.map((p) => ({ ...p })));
    vi.mocked(chatApi.getConversations).mockResolvedValue(
      [{ ...CONVERSATION }, { ...OTHER_CONVERSATION }] as never,
    );
  });

  it('opening a Direct Message clears both badges', async () => {
    await renderChat();
    expect(directMessageBadge('Priya')).toBe('2');
    expect(myPatientsBadge('Priya')).toBe('2');

    fireEvent.click(screen.getByRole('heading', { name: 'Priya' }));

    expect(screen.getByTestId('open-conversation').textContent).toBe('conv-priya');
    expect(directMessageBadge('Priya')).toBeNull();
    expect(myPatientsBadge('Priya')).toBeNull();
  });

  it('opening through a notification deep link clears both badges', async () => {
    await renderChat('/support/chat?conversationId=conv-priya');

    expect(screen.getByTestId('open-conversation').textContent).toBe('conv-priya');
    expect(directMessageBadge('Priya')).toBeNull();
    expect(myPatientsBadge('Priya')).toBeNull();
  });

  it('messages arriving in the open conversation leave both counts at 0', async () => {
    await renderChat();
    fireEvent.click(screen.getByRole('heading', { name: 'Priya' }));

    sendSocket(patientMessage('m-1', 'conv-priya'));
    sendSocket(patientMessage('m-2', 'conv-priya'));

    expect(directMessageBadge('Priya')).toBeNull();
    expect(myPatientsBadge('Priya')).toBeNull();
  });

  it('counts messages the user has not scrolled down to, until they are read', async () => {
    await renderChat();
    fireEvent.click(screen.getByRole('heading', { name: 'Priya' }));
    act(() => openView.current?.onFollowingChange(false));

    sendSocket(patientMessage('m-1', 'conv-priya'));
    sendSocket(patientMessage('m-2', 'conv-priya'));
    expect(directMessageBadge('Priya')).toBe('2');
    expect(myPatientsBadge('Priya')).toBe('2');

    act(() => {
      openView.current?.onFollowingChange(true);
      openView.current?.onMessagesRead('conv-priya');
    });
    expect(directMessageBadge('Priya')).toBeNull();
    expect(myPatientsBadge('Priya')).toBeNull();
  });

  it('counts a message delivered several times only once in an inactive conversation', async () => {
    await renderChat();

    const message = patientMessage('m-dup', 'conv-subha', 'is my report ready?');
    sendSocket({ ...message });
    sendSocket({ ...message });
    sendSocket({ ...message });

    expect(directMessageBadge('Subha')).toBe('1');
    expect(myPatientsBadge('Subha')).toBe('1');
  });

  it("does not count the doctor's own messages as unread", async () => {
    await renderChat();

    sendSocket({
      id: 'm-own',
      conversation_id: 'conv-subha',
      sender_id: 'doctor-account',
      sender_type: 'DOCTOR',
      message: 'please rest',
      sent_at: '2026-12-07T11:05:00.000Z',
    });

    expect(directMessageBadge('Subha')).toBeNull();
    expect(myPatientsBadge('Subha')).toBeNull();
    // The preview still updates.
    expect(screen.getAllByText('please rest').length).toBeGreaterThan(0);
  });
});
