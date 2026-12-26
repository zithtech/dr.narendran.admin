import {
  ChevronDown,
  ChevronRight,
  Hash,
  HeartPulse,
  MessageSquare,
  PanelLeft,
  Plus,
  RefreshCw,
  Search,
  Shield,
  SquarePen,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { HeartbeatLoader } from '../../../components/ui/HeartbeatLoader';
import { usePermission } from '../../../context/PermissionContext';
import { usePageRefresh } from '../../../hooks/usePageRefresh';
import { chatApi } from '../api/chatApi';
import { ChatConversationView } from '../components/ChatConversationView';
import { ChatEmptyState } from '../components/ChatEmptyState';
import { chatSocket } from '../services/chatSocket';
import type { ChatConversation, ChatMessage, ChatRecipient } from '../types/chat';
import { getAuthenticatedUser, resolveRecipientRole } from '../utils/chatAuth';
import { stripFormatting } from '../utils/formattingUtils';

export type ChatTabType = 'my_patients' | 'doctors' | 'patients' | 'others';

function formatConversationTime(dateString?: string | null): string {
  if (!dateString) return '';
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    if (isToday) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    const yesterday = new Date();
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) {
      return 'Yesterday';
    }
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

function getMessagePreviewText(msg: any): string {
  const isVoice =
    msg.message_type === 'VOICE' ||
    msg.messageType === 'VOICE' ||
    (typeof msg.attachment_type === 'string' && msg.attachment_type.startsWith('audio/')) ||
    (typeof msg.attachmentType === 'string' && msg.attachmentType.startsWith('audio/')) ||
    msg.message === 'Voice message';

  if (isVoice) {
    return 'Voice message';
  }

  const hasAttachment = Boolean(
    msg.attachment_url ||
    msg.attachmentUrl ||
    msg.file_name ||
    msg.fileName ||
    ['IMAGE', 'PDF', 'DOCUMENT', 'SPREADSHEET'].includes(msg.message_type) ||
    ['IMAGE', 'PDF', 'DOCUMENT', 'SPREADSHEET'].includes(msg.messageType),
  );
  const text = msg.message || msg.content || '';
  if (hasAttachment) {
    const fileName = msg.file_name || msg.fileName || '';
    if (!text || text === fileName) {
      return `📎 ${fileName || 'Attachment'}`;
    }
    return `📎 ${stripFormatting(text)}`;
  }
  return stripFormatting(text);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** What a My Patients row needs from a chat message (socket payload or sent message). */
interface MessageMeta {
  messageId: string | undefined;
  conversationId: string | undefined;
  senderId: string | undefined;
  /** Upper case; '' when the payload has none. */
  senderType: string;
  fromPatient: boolean;
  messageType: string | null;
  sentAt: string;
}

/** Message fields in both spellings the servers send; values are checked before use. */
interface RawMessageFields {
  id?: unknown;
  message_id?: unknown;
  messageId?: unknown;
  conversation_id?: unknown;
  conversationId?: unknown;
  sender_id?: unknown;
  senderId?: unknown;
  sender_type?: unknown;
  senderType?: unknown;
  message_type?: unknown;
  messageType?: unknown;
  sent_at?: unknown;
  sentAt?: unknown;
}

function readMessageMeta(msg: unknown): MessageMeta {
  const m: RawMessageFields = typeof msg === 'object' && msg !== null ? msg : {};
  const senderType = (nonEmptyString(m.sender_type) ?? nonEmptyString(m.senderType) ?? '').toUpperCase();
  return {
    messageId: nonEmptyString(m.id) ?? nonEmptyString(m.message_id) ?? nonEmptyString(m.messageId),
    senderType,
    conversationId: nonEmptyString(m.conversation_id) ?? nonEmptyString(m.conversationId),
    senderId: nonEmptyString(m.sender_id) ?? nonEmptyString(m.senderId),
    fromPatient: senderType === 'PATIENT',
    messageType: nonEmptyString(m.message_type) ?? nonEmptyString(m.messageType) ?? null,
    sentAt: nonEmptyString(m.sent_at) ?? nonEmptyString(m.sentAt) ?? new Date().toISOString(),
  };
}

/**
 * True when a message in `conv` was written by the other participant, so it
 * counts as unread for the viewer. The viewer's side is the one that is not
 * `recipient_id`.
 */
function isFromOtherParticipant(conv: ChatConversation, meta: MessageMeta, currentUserId: string): boolean {
  if (meta.senderId !== undefined && meta.senderId === currentUserId) return false;
  if (meta.senderType && conv.recipient_id) {
    if (conv.recipient_id === conv.patient_id) return meta.senderType === 'PATIENT';
    if (conv.recipient_id === conv.doctor_id) return meta.senderType === 'DOCTOR';
  }
  return true;
}

/** How many recent message ids to remember for ignoring repeated socket deliveries. */
const SEEN_MESSAGE_LIMIT = 500;

function getInitials(name: string): string {
  const clean = name.replace(/^Dr\.\s*/i, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  const first = parts[0];
  const second = parts[1];
  if (first && second && first[0] && second[0]) {
    return `${first[0]}${second[0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase() || 'U';
}

export function ChatPage() {
  const { roleName, isSystemAdmin, canCreate, canWithFallback } = usePermission();

  // Normalize role
  const effectiveRole = useMemo(() => {
    const raw = (roleName || localStorage.getItem('adminRole') || 'ADMIN').toUpperCase();
    if (raw.includes('DOCTOR') || raw.includes('PHYSICIAN') || raw.includes('CLINICIAN')) {
      return 'DOCTOR';
    }
    if (raw.includes('PATIENT')) {
      return 'PATIENT';
    }
    return 'ADMIN';
  }, [roleName]);

  // RBAC permissions for chat actions
  const canSendMessage = useMemo(() => {
    if (isSystemAdmin) return true;
    // Same rule as the server: sending needs Create. Support can stand in for staff only.
    return effectiveRole === 'PATIENT'
      ? canCreate('CHAT')
      : canWithFallback('CHAT', 'can_create', ['SUPPORT', 'PATIENT_SUPPORT', 'DOCTOR_SUPPORT'], {
          // Chat cleared in the role is not reopened by a support permission.
          respectDenial: true,
        });
  }, [isSystemAdmin, effectiveRole, canCreate, canWithFallback]);

  // Same rule as the server's patient list (mayListPatientDirectory): Patients opens it, and so
  // does Chat itself (not a support stand-in) unless Patients is switched off for the role.
  const canViewPatientsTab = useMemo(() => {
    return isSystemAdmin || canWithFallback('PATIENTS', 'can_read', ['CHAT'], { respectDenial: true });
  }, [isSystemAdmin, canWithFallback]);

  const authUser = useMemo(() => getAuthenticatedUser(), []);

  const currentUserId = useMemo(() => {
    return authUser.id || localStorage.getItem('adminUserId') || '';
  }, [authUser]);

  const currentUsername = useMemo(() => {
    return (
      authUser.username ||
      localStorage.getItem('adminUsername') ||
      localStorage.getItem('adminFullName') ||
      authUser.email ||
      ''
    );
  }, [authUser]);

  // Category Tabs
  const tabs = useMemo<{ key: ChatTabType; label: string; icon: React.ReactNode }[]>(() => {
    if (effectiveRole === 'ADMIN') {
      const tabList: { key: ChatTabType; label: string; icon: React.ReactNode }[] = [
        { key: 'doctors', label: 'Doctors', icon: <Stethoscope size={15} /> },
      ];
      if (canViewPatientsTab) {
        tabList.push({ key: 'patients', label: 'Patients', icon: <HeartPulse size={15} /> });
      }
      tabList.push({ key: 'others', label: 'Others', icon: <Users size={15} /> });
      return tabList;
    }
    return [
      ...(effectiveRole === 'DOCTOR'
        ? [{ key: 'my_patients' as const, label: 'My Patients', icon: <HeartPulse size={15} /> }]
        : []),
      { key: 'doctors', label: 'Doctors', icon: <Stethoscope size={15} /> },
      effectiveRole === 'PATIENT'
        ? { key: 'others', label: 'Others', icon: <Users size={15} /> }
        : { key: 'others', label: 'Others / Admins', icon: <Shield size={15} /> },
    ];
  }, [effectiveRole, canViewPatientsTab]);

  const [activeTab, setActiveTab] = useState<ChatTabType>('doctors');
  const activeTabNoun = activeTab === 'my_patients' ? 'patients' : activeTab;
  const [searchQuery, setSearchQuery] = useState('');

  // Directory lists
  const [doctors, setDoctors] = useState<ChatRecipient[]>([]);
  const [patients, setPatients] = useState<ChatRecipient[]>([]);
  const [otherUsers, setOtherUsers] = useState<ChatRecipient[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(false);
  // My Patients (doctor logins): the doctor's own patients, scoped by the server.
  const [myPatients, setMyPatients] = useState<ChatRecipient[]>([]);
  const [myPatientsError, setMyPatientsError] = useState<string | null>(null);
  const myPatientsRef = useRef<ChatRecipient[]>([]);
  // Whether the open conversation is at its latest message, so that new ones
  // count as read. False while the user is reading further up.
  const followingOpenChatRef = useRef(true);
  // The server emits each chat:message to several rooms this socket may be in,
  // so the same message can arrive more than once; count it only once.
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    myPatientsRef.current = myPatients;
  }, [myPatients]);

  // Conversations (Direct Messages) list
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(false);

  // Section collapse states in sidebar
  const [isCategorySectionOpen, setIsCategorySectionOpen] = useState(true);
  const directoryRef = useRef<HTMLDivElement>(null);
  const directorySearchRef = useRef<HTMLInputElement>(null);
  const [directoryFocusRequest, setDirectoryFocusRequest] = useState(0);

  /** Opens the directory, scrolls it into view and puts the cursor in its search box. */
  const openDirectory = (tab?: ChatTabType) => {
    setIsCategorySectionOpen(true);
    if (tab) setActiveTab(tab);
    setDirectoryFocusRequest((n) => n + 1);
  };

  useEffect(() => {
    if (!directoryFocusRequest) return;
    directoryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    directorySearchRef.current?.focus({ preventScroll: true });
  }, [directoryFocusRequest]);
  const [isChannelsOpen, setIsChannelsOpen] = useState(true);
  const [isDirectMessagesOpen, setIsDirectMessagesOpen] = useState(true);

  // Active chat state (integrated conversation in main chat area)
  const [selectedRecipient, setSelectedRecipient] = useState<ChatRecipient | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);

  const loadMyPatients = useCallback(async () => {
    if (effectiveRole !== 'DOCTOR') return;
    try {
      setMyPatients(await chatApi.getMyPatients());
      setMyPatientsError(null);
    } catch (err) {
      console.error('Failed to load my patients', err);
      setMyPatientsError('Could not load your patients.');
    }
  }, [effectiveRole]);

  // Fetch directory data
  const loadDirectory = useCallback(async () => {
    setLoadingDirectory(true);
    try {
      if (effectiveRole === 'ADMIN') {
        const [docs, pts, others] = await Promise.all([
          chatApi.getDoctors(),
          canViewPatientsTab ? chatApi.getPatients() : Promise.resolve([]),
          chatApi.getOtherUsers(),
        ]);
        setDoctors(Array.isArray(docs) ? docs : []);
        setPatients(Array.isArray(pts) ? pts : []);
        setOtherUsers(Array.isArray(others) ? others : []);
      } else {
        const [docs, others] = await Promise.all([
          chatApi.getDoctors(),
          chatApi.getOtherUsers(),
          loadMyPatients(),
        ]);
        setDoctors(Array.isArray(docs) ? docs : []);
        setOtherUsers(Array.isArray(others) ? others : []);
      }
    } catch (err) {
      console.error('Failed to load chat directories', err);
    } finally {
      setLoadingDirectory(false);
    }
  }, [effectiveRole, canViewPatientsTab, loadMyPatients]);

  // Fetch active conversations list
  const loadConversations = useCallback(async (quiet = false) => {
    if (!quiet) setLoadingConversations(true);
    try {
      const convs = await chatApi.getConversations();
      // Sort with most recently messaged/updated at top
      const sorted = (Array.isArray(convs) ? convs : []).slice().sort((a, b) => {
        const timeA = new Date(a.last_message_at || a.updated_at || a.created_at).getTime();
        const timeB = new Date(b.last_message_at || b.updated_at || b.created_at).getTime();
        return timeB - timeA;
      });
      setConversations(sorted);
    } catch (err) {
      console.error('Failed to load chat conversations', err);
    } finally {
      setLoadingConversations(false);
    }
  }, []);

  useEffect(() => {
    void loadDirectory();
    void loadConversations();
    chatSocket.connect();
  }, [loadDirectory, loadConversations]);

  // The conversation list's Refresh: only that panel shows its skeleton, so an open
  // conversation stays readable and usable meanwhile.
  const { refreshing, refresh: refreshList } = usePageRefresh(
    useCallback(
      () => Promise.all([loadDirectory(), loadConversations()]),
      [loadDirectory, loadConversations],
    ),
  );

  // Global socket listener for real-time conversation reordering
  useEffect(() => {
    const handleIncomingMessage = (msg: any) => {
      const convId = msg.conversation_id || msg.conversationId;
      if (!convId) return;

      const meta = readMessageMeta(msg);
      if (meta.messageId !== undefined) {
        const seen = seenMessageIdsRef.current;
        if (seen.has(meta.messageId)) return;
        seen.add(meta.messageId);
        if (seen.size > SEEN_MESSAGE_LIMIT) {
          const oldest = seen.values().next().value;
          if (oldest !== undefined) seen.delete(oldest);
        }
      }

      const isReadNow = activeConversationId === convId && followingOpenChatRef.current;

      if (effectiveRole === 'DOCTOR') {
        const { senderId, fromPatient } = meta;
        const isRow = (p: ChatRecipient): boolean =>
          p.conversation_id === meta.conversationId ||
          (fromPatient && senderId !== undefined && (p.id === senderId || p.user_account_id === senderId));
        const known = myPatientsRef.current.some(isRow);
        setMyPatients((prev) => {
          const index = prev.findIndex(isRow);
          if (index === -1) return prev;
          const current = prev[index]!;
          const updated: ChatRecipient = {
            ...current,
            conversation_id: meta.conversationId,
            last_message: getMessagePreviewText(msg),
            last_message_type: meta.messageType,
            last_message_at: meta.sentAt,
            unread_count:
              isReadNow
                ? 0
                : (current.unread_count ?? 0) + (fromPatient ? 1 : 0),
          };
          return [updated, ...prev.filter((_, i) => i !== index)];
        });
        // A patient the list does not show yet (e.g. their first message): reload it.
        if (!known && fromPatient) {
          loadMyPatients().catch(console.error);
        }
      }

      setConversations((prev) => {
        const index = prev.findIndex((c) => c.id === convId);
        const now = msg.sent_at || msg.sentAt || new Date().toISOString();
        const msgText = getMessagePreviewText(msg);

        if (index !== -1) {
          const current = prev[index]!;
          const updatedConv: ChatConversation = {
            ...current,
            last_message: msgText,
            last_message_at: now,
            unread_count: isReadNow
              ? 0
              : (current.unread_count || 0) + (isFromOtherParticipant(current, meta, currentUserId) ? 1 : 0),
          };
          // Move to top of the list!
          const rest = prev.filter((_, i) => i !== index);
          return [updatedConv, ...rest];
        }

        // New conversation arrived: refresh list
        void loadConversations();
        return prev;
      });
    };

    chatSocket.on('chat:message', handleIncomingMessage);
    return () => {
      chatSocket.off('chat:message', handleIncomingMessage);
    };
  }, [activeConversationId, loadConversations, effectiveRole, loadMyPatients, currentUserId]);

  // A deleted message may be the one previewed in the list. The server announces
  // a deletion more than once, so wait a moment and reload once.
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const refreshPreviews = useCallback(() => {
    clearTimeout(previewTimerRef.current);
    previewTimerRef.current = setTimeout(() => {
      void loadConversations(true);
      void loadMyPatients();
    }, 300);
  }, [loadConversations, loadMyPatients]);

  useEffect(() => {
    chatSocket.on('chat:message:deleted', refreshPreviews);
    return () => {
      clearTimeout(previewTimerRef.current);
      chatSocket.off('chat:message:deleted', refreshPreviews);
    };
  }, [refreshPreviews]);

  // Filter directory users
  const displayedDirectoryUsers = useMemo(() => {
    let sourceList: ChatRecipient[] = [];

    if (activeTab === 'doctors') {
      sourceList = doctors;
      if (effectiveRole === 'DOCTOR') {
        sourceList = sourceList.filter((d) => {
          if (currentUserId && (d.id === currentUserId || d.user_account_id === currentUserId)) {
            return false;
          }
          if (currentUsername && d.name.toLowerCase().includes(currentUsername.toLowerCase())) {
            return false;
          }
          return true;
        });
      }
    } else if (activeTab === 'my_patients') {
      sourceList = myPatients;
    } else if (activeTab === 'patients') {
      sourceList = patients;
    } else if (activeTab === 'others') {
      sourceList = otherUsers;
      // Exclude logged in user
      sourceList = sourceList.filter((u) => {
        if (currentUserId && (u.id === currentUserId || u.user_account_id === currentUserId)) {
          return false;
        }
        if (currentUsername && u.name.toLowerCase() === currentUsername.toLowerCase()) {
          return false;
        }
        return true;
      });
    }

    if (!searchQuery.trim()) return sourceList;

    const q = searchQuery.trim().toLowerCase();
    return sourceList.filter((r) => {
      return (
        r.name.toLowerCase().includes(q) ||
        (r.subtitle && r.subtitle.toLowerCase().includes(q)) ||
        r.patient_code?.toLowerCase().includes(q) === true ||
        (r.specialization && r.specialization.toLowerCase().includes(q)) ||
        (r.email && r.email.toLowerCase().includes(q)) ||
        (r.phone && r.phone.toLowerCase().includes(q)) ||
        (r.role && r.role.toLowerCase().includes(q))
      );
    });
  }, [activeTab, doctors, patients, myPatients, otherUsers, effectiveRole, currentUserId, currentUsername, searchQuery]);

  // A conversation was opened or read to the end: clear its badge in Direct
  // Messages and in My Patients alike.
  const clearUnread = useCallback((conversationId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId && c.unread_count ? { ...c, unread_count: 0 } : c)),
    );
    setMyPatients((prev) =>
      prev.map((p) => (p.conversation_id === conversationId && p.unread_count ? { ...p, unread_count: 0 } : p)),
    );
  }, []);

  // Handle clicking a user from Category Tabs
  const handleSelectUser = async (user: ChatRecipient) => {
    setSelectedRecipient(user);

    // My Patients rows carry the server's conversation for that exact patient
    // (null: none yet, the view creates it). Never match by name here: two
    // patients can share a name.
    if (user.conversation_id !== undefined) {
      setActiveConversationId(user.conversation_id);
      if (user.conversation_id) {
        clearUnread(user.conversation_id);
      } else {
        setMyPatients((prev) => prev.map((p) => (p.id === user.id ? { ...p, unread_count: 0 } : p)));
      }
      return;
    }

    // Check if an existing conversation exists in loaded list
    const existing = conversations.find((c) => {
      const otherId = c.recipient_id || c.recipientId || (c.doctor_id === user.id ? c.doctor_id : c.patient_id);
      return otherId === user.id || c.doctor_name === user.name || c.patient_name === user.name;
    });

    if (existing) {
      setActiveConversationId(existing.id);
    } else {
      setActiveConversationId(null);
    }
  };

  // Handle clicking a conversation in Direct Messages
  const handleSelectConversation = (conv: ChatConversation) => {
    setActiveConversationId(conv.id);

    // Resolve recipient details from conversation
    const recipientName =
      conv.recipient_name ||
      conv.other_participant_name ||
      conv.name ||
      (conv.doctor_name && conv.doctor_name !== 'Doctor' ? conv.doctor_name : conv.patient_name) ||
      'User';

    const recipientId =
      conv.recipient_id ||
      conv.recipientId ||
      conv.doctor_id ||
      conv.patient_id ||
      conv.id;

    const allDirectoryRecipients = [...doctors, ...patients, ...otherUsers];
    const role = resolveRecipientRole(conv, recipientName, recipientId, allDirectoryRecipients);

    const recipient: ChatRecipient = {
      id: recipientId,
      name: recipientName,
      role,
      avatar_url: conv.avatar_url || conv.recipient_avatar || conv.doctor_avatar || conv.patient_avatar,
      is_online: Boolean(conv.is_online || conv.doctor_online || conv.patient_online),
      specialization: conv.specialization,
    };

    setSelectedRecipient(recipient);

    clearUnread(conv.id);
  };

  // Deep link from a notification: /chat?conversationId=<id> opens that conversation once the list is loaded.
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedConversationId = searchParams.get('conversationId');
  const [handledConversationLink, setHandledConversationLink] = useState<string | null>(null);
  if (
    linkedConversationId &&
    !loadingConversations &&
    conversations.length > 0 &&
    handledConversationLink !== linkedConversationId
  ) {
    setHandledConversationLink(linkedConversationId);
    const match = conversations.find((c) => c.id === linkedConversationId);
    if (match) handleSelectConversation(match);
  } else if (!linkedConversationId && handledConversationLink) {
    // Link consumed: forget it so the same link opens again next time.
    setHandledConversationLink(null);
  }
  useEffect(() => {
    if (!handledConversationLink) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('conversationId');
        return next;
      },
      { replace: true },
    );
  }, [handledConversationLink, setSearchParams]);

  // When a message is sent from ChatConversationView:
  // Move or add this conversation to the top of Direct Messages!
  const handleMessageSent = (msg: ChatMessage) => {
    const convId = msg.conversation_id || msg.conversationId || activeConversationId;
    if (!convId || !selectedRecipient) return;

    setMyPatients((prev) => {
      const index = prev.findIndex((p) => p.conversation_id === convId || p.id === selectedRecipient.id);
      if (index === -1) return prev;
      const meta = readMessageMeta(msg);
      const updated: ChatRecipient = {
        ...prev[index]!,
        conversation_id: convId,
        last_message: getMessagePreviewText(msg),
        last_message_type: meta.messageType,
        last_message_at: meta.sentAt,
        unread_count: 0,
      };
      return [updated, ...prev.filter((_, i) => i !== index)];
    });

    setConversations((prev) => {
      const index = prev.findIndex((c) => c.id === convId);
      const now = msg.sent_at || msg.sentAt || new Date().toISOString();
      const msgText = getMessagePreviewText(msg);

      if (index !== -1) {
        const current = prev[index]!;
        const updated: ChatConversation = {
          ...current,
          last_message: msgText,
          last_message_at: now,
          unread_count: 0,
        };
        const rest = prev.filter((_, i) => i !== index);
        return [updated, ...rest];
      }

      // Add newly initiated conversation to the top
      const newConv: ChatConversation = {
        id: convId,
        conversation_id: convId,
        conversationId: convId,
        status: 'ACTIVE',
        last_message: msgText,
        last_message_at: now,
        created_at: now,
        updated_at: now,
        recipient_id: selectedRecipient.id,
        recipientId: selectedRecipient.id,
        recipient_name: selectedRecipient.name,
        name: selectedRecipient.name,
        avatar_url: selectedRecipient.avatar_url,
        role: selectedRecipient.role,
        is_online: selectedRecipient.is_online,
        unread_count: 0,
      };

      return [newConv, ...prev];
    });
  };

  return (
    <div className="ui-theme-teal flex-1 w-full h-[calc(100vh-4rem)] bg-white flex overflow-hidden rounded-xl border border-slate-200 shadow-2xs">
      {/* ======================================================== */}
      {/* 1. Chat Sidebar / Conversation Panel (ZithConnect Style) */}
      {/* ======================================================== */}
      <div
        className={`w-full md:w-80 lg:w-96 bg-white border-r border-slate-200 flex flex-col shrink-0 h-full overflow-hidden transition-all duration-200 ${selectedRecipient ? 'hidden md:flex' : 'flex'
          } ui-busy-host${refreshing ? ' is-busy' : ''}`}
        aria-busy={refreshing}
      >
        <HeartbeatLoader active={refreshing} label="Refreshing conversations…" />
        {/* Sidebar Header: App Title & Action Icons */}
        <div className="ui-busy-keep px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-white shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white grid place-items-center shadow-2xs">
              <MessageSquare size={16} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-800 leading-tight tracking-tight">
                Messenger
              </h2>
              <span className="text-[10px] text-slate-400 font-medium">Real-time messaging</span>
            </div>
          </div>

          <div className="flex items-center gap-0.5 text-slate-400">
            <button
              type="button"
              title="Panel Layout"
              className="p-1.5 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
            >
              <PanelLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => openDirectory('doctors')}
              title="New message"
              className="p-1.5 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
            >
              <SquarePen size={16} />
            </button>
            <button
              type="button"
              onClick={() => {
                void refreshList();
              }}
              disabled={refreshing}
              aria-busy={refreshing}
              title="Refresh"
              className="p-1.5 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
            >
              <RefreshCw
                size={14}
                className={loadingConversations || refreshing ? 'animate-spin' : ''}
              />
            </button>
          </div>
        </div>

        {/* Scrollable Sidebar Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100/80">
          {/* A. User Category Tabs & Directory (Positioned above Channels, Reference Image 2) */}
          <div ref={directoryRef} className="p-3 bg-slate-50/50">
            <div className="flex items-center justify-between mb-2">
              <button
                type="button"
                onClick={() => setIsCategorySectionOpen((prev) => !prev)}
                className="flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-blue-600 transition-colors cursor-pointer"
              >
                {isCategorySectionOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span>Directory</span>
              </button>
              <span className="text-[10px] text-slate-400 font-medium">
                {displayedDirectoryUsers.length} users
              </span>
            </div>

            {isCategorySectionOpen && (
              <div className="space-y-2.5 animate-in fade-in duration-150">
                {/* Tabs: Doctors, Patients (not for patient logins), Others */}
                <div
                  className={`grid ${tabs.length === 2 ? 'grid-cols-2' : 'grid-cols-3'} gap-1 bg-slate-100 border border-slate-200/80 p-1 rounded-xl text-xs font-semibold text-slate-600`}
                >
                  {tabs.map((tab) => {
                    const isActive = activeTab === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setActiveTab(tab.key)}
                        className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg transition-all cursor-pointer ${isActive
                          ? 'bg-white text-blue-700 shadow-2xs font-bold ring-1 ring-blue-100'
                          : 'hover:text-slate-900 text-slate-500'
                          }`}
                      >
                        {tab.icon}
                        <span className="truncate">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Directory Search */}
                <div className="relative">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    ref={directorySearchRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      activeTab === 'my_patients' ? 'Search by name or patient ID...' : `Search ${activeTab}...`
                    }
                    className="w-full h-8 bg-white border border-slate-200/90 rounded-lg pl-7 pr-6 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                {/* Directory Users List */}
                <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                  {loadingDirectory ? (
                    <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
                      <RefreshCw size={13} className="animate-spin" />
                      <span>Loading {activeTabNoun}...</span>
                    </div>
                  ) : activeTab === 'my_patients' && myPatientsError ? (
                    <div className="py-4 text-center text-xs text-red-500 space-y-1.5">
                      <p>{myPatientsError}</p>
                      <button
                        type="button"
                        onClick={() => {
                          loadMyPatients().catch(console.error);
                        }}
                        className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-600 hover:bg-blue-600 hover:text-white transition-colors"
                      >
                        Retry
                      </button>
                    </div>
                  ) : displayedDirectoryUsers.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-400">
                      {activeTab === 'my_patients' && !searchQuery.trim()
                        ? 'No patients with appointments or prescriptions yet'
                        : `No ${activeTabNoun} found`}
                    </div>
                  ) : (
                    displayedDirectoryUsers.map((user) => {
                      const isSelected = selectedRecipient?.id === user.id;
                      return (
                        <div
                          key={user.id}
                          onClick={() => void handleSelectUser(user)}
                          className={`w-full text-left p-2 rounded-xl flex items-center justify-between gap-2.5 transition-all cursor-pointer group ${isSelected
                            ? 'bg-blue-50 text-blue-900 border border-blue-200/80 shadow-2xs'
                            : 'hover:bg-slate-100/90 text-slate-700'
                            }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="relative shrink-0">
                              {user.avatar_url ? (
                                <img
                                  src={user.avatar_url}
                                  alt={user.name}
                                  className="w-7 h-7 rounded-full object-cover border border-slate-200"
                                />
                              ) : (
                                <div className="w-7 h-7 rounded-full bg-blue-50 border border-blue-100 text-blue-700 font-semibold text-[10px] grid place-items-center">
                                  {getInitials(user.name)}
                                </div>
                              )}
                              {user.is_online && (
                                <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-1 ring-white" />
                              )}
                            </div>

                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate leading-tight group-hover:text-blue-600 transition-colors">
                                {user.name}
                              </p>
                              <p className="text-[10px] text-slate-400 truncate">
                                {user.specialization || user.subtitle || user.role}
                              </p>
                              {activeTab === 'my_patients' && user.last_message && (
                                <p
                                  className={`text-[10px] truncate ${user.unread_count ? 'text-slate-700 font-semibold' : 'text-slate-500'}`}
                                >
                                  {getMessagePreviewText({
                                    message: user.last_message,
                                    message_type: user.last_message_type,
                                  })}
                                </p>
                              )}
                            </div>
                          </div>

                          {activeTab === 'my_patients' && (Boolean(user.last_message_at) || Boolean(user.unread_count)) && (
                            <div className="flex flex-col items-end gap-0.5 shrink-0">
                              {user.last_message_at && (
                                <span className="text-[9px] text-slate-400">
                                  {formatConversationTime(user.last_message_at)}
                                </span>
                              )}
                              {Boolean(user.unread_count) && (
                                <span
                                  aria-label={`${user.unread_count} unread`}
                                  className="min-w-4 h-4 px-1 rounded-full bg-blue-600 text-white text-[9px] font-bold grid place-items-center"
                                >
                                  {user.unread_count}
                                </span>
                              )}
                            </div>
                          )}

                          <button
                            type="button"
                            title={canSendMessage ? 'Chat' : 'View chat conversation (Read-only)'}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleSelectUser(user);
                            }}
                            className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 group-hover:bg-blue-600 group-hover:text-white text-blue-600 transition-colors shrink-0"
                          >
                            {canSendMessage ? 'Chat' : 'View'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* B. Channels Section (Reference Image 2) */}
          <div className="p-3">
            <button
              type="button"
              onClick={() => setIsChannelsOpen((prev) => !prev)}
              className="w-full flex items-center justify-between text-xs font-bold text-slate-700 hover:text-blue-600 transition-colors cursor-pointer mb-1.5"
            >
              <div className="flex items-center gap-1.5">
                {isChannelsOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span>Channels</span>
              </div>
              <span className="text-[10px] text-slate-400 font-medium">0</span>
            </button>

            {isChannelsOpen && (
              <div className="space-y-1 pt-1 animate-in fade-in duration-150">
                <div className="py-2.5 px-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/50 flex items-center gap-2 text-slate-400 text-xs">
                  <Hash size={14} className="text-slate-300" />
                  <span>No channels yet</span>
                </div>
              </div>
            )}
          </div>

          {/* C. Direct Messages Section (Reference Image 2 & 3) */}
          <div className="p-3">
            <div className="flex items-center justify-between mb-2">
              <button
                type="button"
                onClick={() => setIsDirectMessagesOpen((prev) => !prev)}
                className="flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-blue-600 transition-colors cursor-pointer"
              >
                {isDirectMessagesOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span>Direct Messages</span>
              </button>
              <div className="flex items-center gap-1.5">
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-600">
                  {conversations.length}
                </span>
                <button
                  type="button"
                  onClick={() => openDirectory()}
                  title="New message"
                  className="p-1 text-slate-400 hover:text-blue-600 rounded cursor-pointer"
                >
                  <Plus size={13} />
                </button>
              </div>
            </div>

            {isDirectMessagesOpen && (
              <div className="space-y-1 animate-in fade-in duration-150">
                {loadingConversations ? (
                  <div className="py-8 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                    <RefreshCw size={14} className="animate-spin text-blue-500" />
                    <span>Loading conversations...</span>
                  </div>
                ) : conversations.length === 0 ? (
                  <div className="py-6 px-3 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                    <p className="font-medium text-slate-600 mb-0.5">No active chats yet</p>
                    <p className="text-[11px] text-slate-400">
                      {effectiveRole === 'PATIENT'
                        ? 'Select a doctor or staff member from'
                        : 'Select a doctor, patient, or staff member from'}{' '}
                       the directory above to start chatting.
                    </p>
                  </div>
                ) : (
                  conversations.map((conv) => {
                    const isSelected = activeConversationId === conv.id;
                    const recipientName =
                      conv.recipient_name ||
                      conv.other_participant_name ||
                      conv.name ||
                      (conv.doctor_name && conv.doctor_name !== 'Doctor' ? conv.doctor_name : conv.patient_name) ||
                      'User';

                    const isOnline = Boolean(conv.is_online || conv.doctor_online || conv.patient_online);
                    const time = formatConversationTime(conv.last_message_at || conv.updated_at || conv.created_at);
                    const unread = conv.unread_count || 0;

                    return (
                      <div
                        key={conv.id}
                        onClick={() => handleSelectConversation(conv)}
                        className={`w-full text-left p-2.5 rounded-xl flex items-center gap-2.5 transition-all cursor-pointer ${isSelected
                          ? 'bg-blue-50 text-slate-900 font-medium ring-1 ring-blue-200 shadow-2xs'
                          : 'hover:bg-slate-100 text-slate-700'
                          }`}
                      >
                        {/* Avatar */}
                        <div className="relative shrink-0">
                          {conv.avatar_url || conv.doctor_avatar || conv.patient_avatar ? (
                            <img
                              src={conv.avatar_url || conv.doctor_avatar || conv.patient_avatar}
                              alt={recipientName}
                              className="w-9 h-9 rounded-full object-cover border border-slate-200"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-blue-50 border border-blue-100 text-blue-700 font-semibold text-xs grid place-items-center">
                              {getInitials(recipientName)}
                            </div>
                          )}
                          {isOnline && (
                            <span
                              title="Online"
                              className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 border-2 border-white rounded-full"
                            />
                          )}
                        </div>

                        {/* Middle Text: Name & Last message */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <h4 className="text-xs font-semibold truncate text-slate-800">
                              {recipientName}
                            </h4>
                            {time && (
                              <span className="text-[10px] text-slate-400 shrink-0">{time}</span>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-1 mt-0.5">
                            <p className="text-[11px] text-slate-500 truncate">
                              {stripFormatting(conv.last_message || '') || 'Start a conversation'}
                            </p>
                            {unread > 0 && (
                              <span className="shrink-0 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-blue-600 text-white">
                                {unread}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* 2. Main Chat Area: Empty State or Conversation View      */}
      {/* ======================================================== */}
      <div
        className={`flex-1 h-full flex flex-col overflow-hidden bg-white ${!selectedRecipient ? 'hidden md:flex' : 'flex'
          }`}
      >
        {selectedRecipient ? (
          <ChatConversationView
            recipient={selectedRecipient}
            conversationId={activeConversationId}
            onConversationIdResolved={(id) => {
              setActiveConversationId(id);
              // A My Patients row opened without a conversation now has one.
              setMyPatients((prev) =>
                prev.map((p) =>
                  p.id === selectedRecipient.id && !p.conversation_id ? { ...p, conversation_id: id } : p,
                ),
              );
            }}
            currentUserId={currentUserId}
            currentUserRole={effectiveRole}
            canSend={canSendMessage}
            onBack={() => {
              setSelectedRecipient(null);
              setActiveConversationId(null);
            }}
            onMessageSent={handleMessageSent}
            onMessageDeleted={refreshPreviews}
            onFollowingChange={(following) => {
              followingOpenChatRef.current = following;
            }}
            onMessagesRead={clearUnread}
          />
        ) : (
          <ChatEmptyState
            onStartNewChat={() => openDirectory('doctors')}
          />
        )}
      </div>
    </div>
  );
}

export default ChatPage;
