import {
  AlertCircle,
  ArrowDown,
  Ban,
  ArrowLeft,
  Bell,
  BellOff,
  Bold,
  Check,
  CheckCheck,
  ChevronUp,
  Italic,
  Loader2,
  MessageSquare,
  Mic,
  MoreVertical,
  Paperclip,
  Phone,
  RefreshCw,
  Search,
  Send,
  Smile,
  Strikethrough,
  Trash2,
  UploadCloud,
  Video,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { usePermission } from '../../../context/PermissionContext';
import { chatApi } from '../api/chatApi';
import { chatSocket } from '../services/chatSocket';
// import { isMessageOutgoing } from '../utils/chatAuth';
import type {
  ChatMessage,
  ChatMessagePage,
  ChatRecipient,
  DeleteMessageType,
  StagedAttachment,
} from '../types/chat';
import {
  ACCEPT_FILE_TYPES,
  getFileCategory,
  validateAttachment,
} from '../utils/attachmentUtils';
import {
  applyDeletion,
  dropCleared,
  mergeOlderMessages,
  settleSentMessage,
} from '../utils/messageHistory';
import { useAudioRecorder } from '../hooks/useAudioRecorder';
import { ChatAttachmentPreview } from './ChatAttachmentPreview';
import { ChatClearConfirmModal } from './ChatClearConfirmModal';
import { ChatContactDetailsModal } from './ChatContactDetailsModal';
import { ChatConversationMoreMenu } from './ChatConversationMoreMenu';
import { ChatConversationSearch } from './ChatConversationSearch';
import { ChatDeleteMessageModal } from './ChatDeleteMessageModal';
import { ChatImageLightboxModal } from './ChatImageLightboxModal';
import { ChatMessageAttachment } from './ChatMessageAttachment';
import { ChatMessageContent } from './ChatMessageContent';
import {
  ChatRichTextEditor,
  type ChatRichTextEditorRef,
  type FormattingState,
} from './ChatRichTextEditor';
import { ChatVoicePreview } from './ChatVoicePreview';
import { ChatVoiceRecorder } from './ChatVoiceRecorder';
import { getAuthenticatedUser, isMessageFromMe } from '../utils/userUtils';

export interface ChatConversationViewProps {
  recipient: ChatRecipient | null;
  conversationId: string | null;
  onConversationIdResolved?: (id: string) => void;
  currentUserId?: string;
  currentUserRole?: string;
  canSend?: boolean;
  onBack?: () => void;
  onMessageSent?: (msg: ChatMessage) => void;
  /** A message was deleted here, so the chat list's preview may be out of date. */
  onMessageDeleted?: () => void;
  /** Whether new messages here are read as they arrive; false while scrolled up. */
  onFollowingChange?: (following: boolean) => void;
  /** Everything in this conversation has now been read. */
  onMessagesRead?: (conversationId: string) => void;
}

function formatMessageTime(dateString?: string): string {
  if (!dateString) return '';
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatGroupDate(dateString?: string): string {
  if (!dateString) return '';
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '';
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    if (date.toDateString() === today.toDateString()) {
      return 'Today';
    }
    if (date.toDateString() === yesterday.toDateString()) {
      return 'Yesterday';
    }
    return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
}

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

/** Within this many pixels of the end counts as reading the latest messages. */
const NEAR_BOTTOM_PX = 100;

const NO_OLDER = { cursor: undefined, hasMore: false };

export const ChatConversationView: React.FC<ChatConversationViewProps> = ({
  recipient,
  conversationId: initialConversationId,
  onConversationIdResolved,
  currentUserId = '',
  currentUserRole = 'ADMIN',
  canSend = true,
  onBack,
  onMessageSent,
  onMessageDeleted,
  onFollowingChange,
  onMessagesRead,
}) => {
  const authUser = useMemo(() => getAuthenticatedUser(), []);
  const resolvedCurrentUserId = currentUserId || authUser.id;
  const resolvedCurrentUserRole = currentUserRole || authUser.role || 'ADMIN';

  const [conversationId, setConversationId] = useState<string | null>(initialConversationId || null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Older history: `cursor` is the oldest message loaded without a gap. It is not
  // always messages[0], since a search result may be shown from further back.
  const [older, setOlder] = useState<{ cursor: string | undefined; hasMore: boolean }>(NO_OLDER);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState(false);
  const loadingOlderRef = useRef(false);
  /** Raised on every (re)load, so an answer for a chat since left is ignored. */
  const loadIdRef = useRef(0);
  /** A conversation this view just created: its id arriving as a prop is not a new chat. */
  const createdIdRef = useRef<string | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  /** A message and where it was on screen, kept there while older ones are added above. */
  const anchorRef = useRef<{ id: string; top: number } | null>(null);
  const [inputText, setInputText] = useState('');
  const [activeStyles, setActiveStyles] = useState<FormattingState>({
    bold: false,
    italic: false,
    strikethrough: false,
  });
  const [sending, setSending] = useState(false);
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);

  // Attachment states
  const [stagedAttachments, setStagedAttachments] = useState<StagedAttachment[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name?: string | undefined } | null>(null);

  // Search state
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // More Options menu and modal states
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isContactDetailsOpen, setIsContactDetailsOpen] = useState(false);
  const [isClearConfirmOpen, setIsClearConfirmOpen] = useState(false);
  const [isClearingChat, setIsClearingChat] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const moreMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const permissionContext = usePermission();
  const canClearChat = useMemo(() => {
    const role = (currentUserRole || permissionContext?.roleName || '').toUpperCase();
    if (role === 'ADMIN' || role === 'SUPER_ADMIN') return true;
    if (permissionContext?.canDelete?.('CHAT')) return true;
    return false;
  }, [currentUserRole, permissionContext]);

  // Same permission as clearing a chat; the server checks it as well.
  const canDeleteMessages = canClearChat;
  const [messageToDelete, setMessageToDelete] = useState<ChatMessage | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<ChatRichTextEditorRef | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Messages that arrived while the user was reading further up.
  const [unseenIds, setUnseenIds] = useState<string[]>([]);
  const unseenConvRef = useRef<string | null>(null);
  /** Whether the view follows new messages; false once the user scrolls up. */
  const followingRef = useRef(true);
  const lastScrollTopRef = useRef(0);

  // The chat list's badges follow these two. Read at call time, so that a new
  // callback from the parent does not reload the conversation.
  const readCallbacksRef = useRef({ onFollowingChange, onMessagesRead });
  useLayoutEffect(() => {
    readCallbacksRef.current = { onFollowingChange, onMessagesRead };
  }, [onFollowingChange, onMessagesRead]);
  const setFollowing = useCallback((following: boolean) => {
    followingRef.current = following;
    readCallbacksRef.current.onFollowingChange?.(following);
  }, []);
  const markRead = useCallback((convId: string) => {
    void chatApi.markAsRead(convId);
    readCallbacksRef.current.onMessagesRead?.(convId);
  }, []);

  /** The user is at the latest message, so those that were waiting are now read. */
  const catchUp = useCallback(() => {
    setFollowing(true);
    if (!unseenConvRef.current) return;
    markRead(unseenConvRef.current);
    unseenConvRef.current = null;
    setUnseenIds([]);
  }, [markRead, setFollowing]);

  /** Takes a deleted message out of the list, and out of those still waiting to be seen. */
  const removeMessage = useCallback((id: string, type: DeleteMessageType) => {
    setMessages((prev) => applyDeletion(prev, id, type));
    setUnseenIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev));
  }, []);

  const handleHistoryScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
    const movedUp = scrollTop < lastScrollTopRef.current;
    lastScrollTopRef.current = scrollTop;
    if (scrollHeight - clientHeight - scrollTop <= NEAR_BOTTOM_PX) catchUp();
    // Not on the way down: a smooth scroll to the end passes through here too.
    else if (movedUp) setFollowing(false);
  };

  const scrollToBottom = useCallback((smooth = true) => {
    catchUp();
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
    }
  }, [catchUp]);

  // Audio recording hook
  const {
    isRecording,
    isPaused,
    recordingDuration,
    audioBlob,
    audioUrl,
    audioLevels,
    error: recorderError,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording,
    cancelRecording,
    clearAudio,
  } = useAudioRecorder();

  // Surface recorder permission / device errors in error banner
  useEffect(() => {
    if (recorderError) {
      setUploadError(recorderError);
    }
  }, [recorderError]);

  // Update conversationId if changed externally
  useEffect(() => {
    if (initialConversationId) {
      setConversationId(initialConversationId);
      cancelRecording();
      clearAudio();
      editorRef.current?.clear();
      setInputText('');
      setActiveStyles({ bold: false, italic: false, strikethrough: false });
    }
  }, [initialConversationId, cancelRecording, clearAudio]);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      stagedAttachments.forEach((att) => {
        if (att.previewUrl && att.previewUrl.startsWith('blob:')) {
          URL.revokeObjectURL(att.previewUrl);
        }
      });
    };
  }, [stagedAttachments]);

  // Reset search and menu states when switching conversations
  useEffect(() => {
    setIsSearchOpen(false);
    setHighlightedMessageId(null);
    setIsMoreMenuOpen(false);
    setIsContactDetailsOpen(false);
    setIsClearConfirmOpen(false);
    if (highlightTimeoutRef.current) {
      clearTimeout(highlightTimeoutRef.current);
    }
    if (conversationId) {
      try {
        const raw = localStorage.getItem('chat_muted_conversations');
        const mutedList: string[] = raw ? JSON.parse(raw) : [];
        setIsMuted(mutedList.includes(conversationId));
      } catch {
        setIsMuted(false);
      }
    } else {
      setIsMuted(false);
    }
  }, [conversationId]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (highlightTimeoutRef.current) {
        clearTimeout(highlightTimeoutRef.current);
      }
      if (toastTimeoutRef.current) {
        clearTimeout(toastTimeoutRef.current);
      }
    };
  }, []);

  // The parent's callback, read at call time. Depending on it directly made the
  // conversation reload (and grab focus) whenever the parent re-rendered, e.g. on
  // every keystroke in the Directory Search.
  const onConversationIdResolvedRef = useRef(onConversationIdResolved);
  useEffect(() => {
    onConversationIdResolvedRef.current = onConversationIdResolved;
  }, [onConversationIdResolved]);

  // Initialize or fetch conversation
  const initConversation = useCallback(async () => {
    if (!recipient) return;
    setMessageToDelete(null);
    loadIdRef.current += 1;
    const loadId = loadIdRef.current;
    const isCurrent = () => loadIdRef.current === loadId;
    setLoading(true);
    setError(null);
    unseenConvRef.current = null;
    setUnseenIds([]);
    setFollowing(true);
    setOlder(NO_OLDER);
    setOlderError(false);
    setLoadingOlder(false);
    loadingOlderRef.current = false;

    try {
      let convId = initialConversationId;

      if (!convId) {
        let doctorId: string | undefined = undefined;
        let patientId: string | undefined = undefined;
        let recipientId: string | undefined = recipient.id;

        if (recipient.role === 'DOCTOR') {
          doctorId = recipient.id;
        } else if (recipient.role === 'PATIENT') {
          patientId = recipient.id;
        }

        const conv = await chatApi.getOrCreateConversation({
          doctor_id: doctorId,
          patient_id: patientId,
          recipient_id: recipientId,
        });

        if (!isCurrent()) return;
        convId = conv.id;
        setConversationId(conv.id);
        if (conv.id) {
          createdIdRef.current = conv.id;
          onConversationIdResolvedRef.current?.(conv.id);
        }
      }

      if (convId) {
        // Only the latest messages; older ones load on request.
        const page = await chatApi.getMessagePage(convId);
        if (!isCurrent()) return;
        const visible = dropCleared(convId, page.messages);
        setMessages(visible);
        setOlder({
          cursor: page.messages[0]?.id,
          hasMore: page.hasMore && visible.length === page.messages.length,
        });

        // Connect socket & join room
        chatSocket.connect();
        chatSocket.joinConversation(convId);

        // Mark as read
        markRead(convId);
      }
    } catch (err: any) {
      if (!isCurrent()) return;
      setError(err?.message || 'Failed to load conversation history.');
    } finally {
      if (isCurrent()) {
        setLoading(false);
        setTimeout(() => scrollToBottom(false), 50);
      }
    }
  }, [recipient, initialConversationId, scrollToBottom, markRead, setFollowing]);

  useEffect(() => {
    if (recipient) {
      const justCreated =
        Boolean(initialConversationId) && createdIdRef.current === initialConversationId;
      createdIdRef.current = null;
      if (!justCreated) void initConversation();
    } else {
      loadIdRef.current += 1;
      unseenConvRef.current = null;
      setUnseenIds([]);
      setOlder(NO_OLDER);
      if (conversationId) {
        chatSocket.leaveConversation(conversationId);
      }
      setConversationId(null);
      setMessages([]);
      editorRef.current?.clear();
      setInputText('');
      setActiveStyles({ bold: false, italic: false, strikethrough: false });
      setStagedAttachments([]);
      setUploadError(null);
      setError(null);
    }
  }, [recipient, initialConversationId, initConversation]);

  const addOlderPage = useCallback((convId: string, page: ChatMessagePage) => {
    const visible = dropCleared(convId, page.messages);
    // Keep what the user is looking at in place once the page is added above it.
    const first = scrollAreaRef.current?.querySelector('[id^="chat-msg-"]');
    anchorRef.current = first
      ? { id: first.id, top: first.getBoundingClientRect().top }
      : null;
    setMessages((prev) => mergeOlderMessages(prev, visible));
    setOlder((prev) => ({
      cursor: page.messages[0]?.id ?? prev.cursor,
      // Everything before a cleared message was cleared too.
      hasMore: page.hasMore && visible.length === page.messages.length,
    }));
  }, []);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    anchorRef.current = null;
    const el = anchor && document.getElementById(anchor.id);
    if (el && scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop += el.getBoundingClientRect().top - anchor.top;
    }
  }, [messages]);

  const handleLoadOlder = async () => {
    // The ref stops a second click before the disabled button has rendered.
    if (loadingOlderRef.current || !conversationId || !older.cursor) return;
    loadingOlderRef.current = true;
    const loadId = loadIdRef.current;
    setLoadingOlder(true);
    setOlderError(false);
    try {
      const page = await chatApi.getMessagePage(conversationId, { before: older.cursor });
      if (loadIdRef.current === loadId) addOlderPage(conversationId, page);
    } catch {
      if (loadIdRef.current === loadId) setOlderError(true);
    } finally {
      if (loadIdRef.current === loadId) {
        loadingOlderRef.current = false;
        setLoadingOlder(false);
      }
    }
  };

  // Real-time socket message listeners
  useEffect(() => {
    if (!conversationId) return;

    const handleIncomingMessage = (msg: any) => {
      const incomingConvId = msg.conversation_id || msg.conversationId;
      if (incomingConvId === conversationId) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) {
            return prev.map((m) => (m.id === msg.id ? { ...m, ...msg } : m));
          }
          // Avoid duplicate between optimistic temp message and incoming socket message
          const optimisticMatch = prev.find(
            (m) =>
              m.id.startsWith('temp-') &&
              ((msg.attachment_url && m.attachment_url === msg.attachment_url) ||
                (msg.storage_key && m.storage_key === msg.storage_key) ||
                (m.message_type === msg.message_type &&
                  m.attachment_name &&
                  m.attachment_name === msg.attachment_name) ||
                (m.message === msg.message &&
                  // A text message has no type until the server saves it.
                  (m.message_type ?? 'TEXT') === (msg.message_type ?? 'TEXT') &&
                  Math.abs(
                    new Date(m.created_at || m.sent_at || '').getTime() -
                    new Date(msg.created_at || msg.sent_at || '').getTime(),
                  ) < 6000)),
          );
          if (optimisticMatch) {
            return prev.map((m) =>
              m.id === optimisticMatch.id ? { ...m, ...msg, id: msg.id } : m,
            );
          }
          return [...prev, msg];
        });
        if (followingRef.current) {
          setTimeout(() => scrollToBottom(true), 30);
          markRead(conversationId);
        } else if (
          !isMessageFromMe(msg, null, resolvedCurrentUserId) &&
          !document.getElementById(`chat-msg-${msg.id}`)
        ) {
          // Leave the user where they are; it is marked as read once they get to it.
          unseenConvRef.current = conversationId;
          setUnseenIds((prev) => (prev.includes(msg.id) ? prev : [...prev, msg.id]));
        }
      }
    };

    const handleReadReceipt = (data: any) => {
      const incomingConvId = data.conversation_id || data.conversationId;
      if (incomingConvId === conversationId) {
        const readIds: string[] = data.messageIds || data.message_ids || [];
        setMessages((prev) =>
          prev.map((m) => {
            if (readIds.length === 0 || readIds.includes(m.id)) {
              return { ...m, status: 'READ' };
            }
            return m;
          }),
        );
      }
    };

    const handleDeliveryReceipt = (data: any) => {
      const incomingConvId = data.conversation_id || data.conversationId;
      if (incomingConvId === conversationId) {
        const deliveredIds: string[] = data.messageIds || data.message_ids || [];
        setMessages((prev) =>
          prev.map((m) => {
            if (
              (deliveredIds.length === 0 || deliveredIds.includes(m.id)) &&
              m.status !== 'READ'
            ) {
              return { ...m, status: 'DELIVERED' };
            }
            return m;
          }),
        );
      }
    };

    const handleDeleted = (data: any) => {
      if ((data.conversation_id || data.conversationId) !== conversationId) return;
      const messageId = data.message_id || data.messageId;
      const forMe = data.deleteType === 'FOR_ME' || data.deleteForEveryone === false;
      removeMessage(messageId, forMe ? 'FOR_ME' : 'FOR_EVERYONE');
    };

    chatSocket.on('chat:message', handleIncomingMessage);
    chatSocket.on('chat:message:deleted', handleDeleted);
    chatSocket.on('chat:message:read', handleReadReceipt);
    chatSocket.on('chat:read', handleReadReceipt);
    chatSocket.on('chat:message:delivered', handleDeliveryReceipt);
    chatSocket.on('chat:delivery', handleDeliveryReceipt);

    return () => {
      chatSocket.off('chat:message', handleIncomingMessage);
      chatSocket.off('chat:message:deleted', handleDeleted);
      chatSocket.off('chat:message:read', handleReadReceipt);
      chatSocket.off('chat:read', handleReadReceipt);
      chatSocket.off('chat:message:delivered', handleDeliveryReceipt);
      chatSocket.off('chat:delivery', handleDeliveryReceipt);
    };
  }, [conversationId, scrollToBottom, resolvedCurrentUserId, markRead, removeMessage]);

  // Auto focus input when ready, unless the user is typing in another field
  // (e.g. the Directory Search): the two inputs must not take focus from each other.
  useEffect(() => {
    if (!loading && canSend) {
      const active = document.activeElement as HTMLElement | null;
      const typingElsewhere =
        !!active &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
      if (!typingElsewhere) editorRef.current?.focus();
    }
  }, [loading, canSend]);

  // Validate and stage file attachments
  const handleStageFiles = useCallback((files: FileList | File[]) => {
    setUploadError(null);
    const newStaged: StagedAttachment[] = [];

    Array.from(files).forEach((file) => {
      const validation = validateAttachment(file);
      if (!validation.valid) {
        setUploadError(validation.error || `File "${file.name}" cannot be attached.`);
        return;
      }

      const category = getFileCategory(file.name, file.type);
      const previewUrl = category === 'image' ? URL.createObjectURL(file) : undefined;

      newStaged.push({
        id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        file,
        previewUrl,
        name: file.name,
        size: file.size,
        type: file.type || 'application/octet-stream',
        category,
      });
    });

    if (newStaged.length > 0) {
      setStagedAttachments((prev) => [...prev, ...newStaged]);
    }
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleStageFiles(e.target.files);
    }
    // Clear input value so same file can be selected again
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveStaged = useCallback((id: string) => {
    setStagedAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl && target.previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
  }, []);

  // Drag & drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!canSend || loading) return;
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (!canSend || loading) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleStageFiles(e.dataTransfer.files);
    }
  };

  const handleDoneVoiceRecording = async () => {
    if (sending || !conversationId) return;

    const finalDuration = recordingDuration;
    if (finalDuration < 0.5 && !audioBlob) {
      setUploadError('Voice note is too short. Please speak before sending.');
      cancelRecording();
      return;
    }

    setSending(true);
    setUploadError(null);

    const authUser = getAuthenticatedUser();
    const effectiveSenderId = currentUserId || authUser.id || 'me';

    let tempId = '';

    try {
      // 1. Stop recording and await finalized audio Blob from onstop
      const audioData = await stopRecording();
      if (!audioData || !audioData.blob || audioData.blob.size === 0) {
        throw new Error('Recorded audio is empty or could not be processed.');
      }

      const durationToSend = audioData.duration > 0 ? audioData.duration : finalDuration;
      const mime = audioData.blob.type || 'audio/webm';
      const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
      const fileName = `voice_note_${Date.now()}.${ext}`;

      // 2. Optimistic voice message in current conversation
      tempId = `temp-voice-${Date.now()}`;
      const now = new Date().toISOString();
      const optimisticMessage: ChatMessage = {
        id: tempId,
        conversation_id: conversationId,
        conversationId,
        sender_id: effectiveSenderId || resolvedCurrentUserId || 'me',
        senderId: effectiveSenderId || resolvedCurrentUserId || 'me',
        sender_role: resolvedCurrentUserRole,
        senderRole: resolvedCurrentUserRole,
        message_type: 'VOICE',
        messageType: 'VOICE',
        message: 'Voice message',
        content: 'Voice message',
        status: 'SENT',
        sent_at: now,
        created_at: now,
        attachment_url: audioData.url || undefined,
        attachmentUrl: audioData.url || undefined,
        attachment_name: fileName,
        attachmentName: fileName,
        attachment_type: mime,
        attachmentType: mime,
        attachment_size: audioData.blob.size,
        attachmentSize: audioData.blob.size,
        duration: durationToSend,
      };

      setMessages((prev) => {
        const withoutFailed = prev.filter(
          (m) => !(m.id.startsWith('temp-voice-') && m.status === 'FAILED'),
        );
        return [...withoutFailed, optimisticMessage];
      });
      setTimeout(() => scrollToBottom(true), 20);

      if (onMessageSent) {
        onMessageSent(optimisticMessage);
      }

      // 3. Upload voice note and create message
      const serverMsg = await chatApi.uploadVoiceNote(
        conversationId,
        audioData.blob,
        durationToSend,
        fileName,
      );

      if (serverMsg) {
        setMessages((prev) =>
          settleSentMessage(prev, tempId, serverMsg),
        );
        if (onMessageSent) {
          onMessageSent(serverMsg);
        }
      }

      // 4. Close recording interface ONLY after successful upload and send
      cancelRecording();
    } catch (uploadErr: any) {
      console.error('Voice note upload failed:', uploadErr);
      const errMsg =
        uploadErr?.response?.data?.message ||
        uploadErr?.message ||
        'Failed to upload voice note. Please try again.';
      setUploadError(errMsg);
      if (tempId) {
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? { ...m, status: 'FAILED' } : m)),
        );
      }
    } finally {
      setSending(false);
    }
  };

  const handleCancelVoiceRecording = () => {
    cancelRecording();
    setUploadError(null);
    setMessages((prev) =>
      prev.filter((m) => !(m.id.startsWith('temp-voice-') && m.status === 'FAILED')),
    );
  };

  const handleMicClick = async () => {
    if (isRecording) {
      void handleDoneVoiceRecording();
    } else {
      setUploadError(null);
      await startRecording();
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canSend || sending || loading || Boolean(error) || !conversationId) return;

    if (audioBlob) {
      await handleDoneVoiceRecording();
      return;
    }

    const formatted = editorRef.current ? editorRef.current.getFormattedMessage() : inputText.trim();
    const plain = editorRef.current ? editorRef.current.getPlainText() : inputText.trim();
    if (!plain && stagedAttachments.length === 0) return;

    setSending(true);
    setUploadError(null);

    // If sending with attachments:
    if (stagedAttachments.length > 0) {
      const toUpload = [...stagedAttachments];
      let hasError = false;

      try {
        for (let i = 0; i < toUpload.length; i++) {
          const item = toUpload[i]!;
          // Use formatted text as caption for the first attachment, subsequent ones without caption
          const caption = i === 0 ? formatted : '';

          const tempId = `temp-${Date.now()}-${i}`;
          const optimisticMessage: ChatMessage = {
            id: tempId,
            conversation_id: conversationId,
            conversationId,
            sender_id: resolvedCurrentUserId || 'me',
            senderId: resolvedCurrentUserId || 'me',
            sender_role: resolvedCurrentUserRole,
            senderRole: resolvedCurrentUserRole,
            message: caption || item.name,
            content: caption || item.name,
            message_type:
              item.category === 'image'
                ? 'IMAGE'
                : item.category === 'pdf'
                  ? 'PDF'
                  : item.category === 'spreadsheet'
                    ? 'SPREADSHEET'
                    : 'DOCUMENT',
            attachment_url: item.previewUrl || URL.createObjectURL(item.file),
            attachment_name: item.name,
            attachment_type: item.type,
            attachment_size: item.size,
            status: 'SENT',
            created_at: new Date().toISOString(),
            sent_at: new Date().toISOString(),
          };

          setMessages((prev) => [...prev, optimisticMessage]);
          setTimeout(() => scrollToBottom(true), 20);

          try {
            const savedMessage = await chatApi.uploadAttachment(
              conversationId,
              item.file,
              caption || undefined,
            );

            if (savedMessage) {
              setMessages((prev) =>
                settleSentMessage(prev, tempId, savedMessage),
              );
              if (onMessageSent) {
                onMessageSent(savedMessage);
              }
            }
          } catch (uploadErr: any) {
            hasError = true;
            console.error('Attachment upload failed:', uploadErr);
            // Mark optimistic message as failed
            setMessages((prev) =>
              prev.map((m) => (m.id === tempId ? { ...m, status: 'FAILED' } : m)),
            );
            const errDetail =
              uploadErr?.response?.data?.error ||
              uploadErr?.message ||
              `Failed to upload "${item.name}".`;
            setUploadError(errDetail);
            break;
          }
        }

        if (!hasError) {
          // Cleanup object URLs and reset state
          toUpload.forEach((item) => {
            if (item.previewUrl && item.previewUrl.startsWith('blob:')) {
              URL.revokeObjectURL(item.previewUrl);
            }
          });
          setStagedAttachments([]);
          editorRef.current?.clear();
          setInputText('');
          setActiveStyles({ bold: false, italic: false, strikethrough: false });
          setIsEmojiPickerOpen(false);
        }
      } catch (err: any) {
        setUploadError(err?.message || 'Error occurred during attachment upload.');
      } finally {
        setSending(false);
        setTimeout(() => editorRef.current?.focus(), 10);
      }
      return;
    }

    // Standard text-only message sending
    const tempId = `temp-${Date.now()}`;
    const optimisticMessage: ChatMessage = {
      id: tempId,
      conversation_id: conversationId,
      conversationId,
      sender_id: resolvedCurrentUserId || 'me',
      senderId: resolvedCurrentUserId || 'me',
      sender_role: resolvedCurrentUserRole,
      senderRole: resolvedCurrentUserRole,
      recipient_id: recipient?.id,
      recipientId: recipient?.id,
      message: formatted,
      content: formatted,
      status: 'SENT',
      created_at: new Date().toISOString(),
      sent_at: new Date().toISOString(),
      is_outgoing: true,
      isOutgoing: true,
    } as any;

    setMessages((prev) => [...prev, optimisticMessage]);
    editorRef.current?.clear();
    setInputText('');
    setActiveStyles({ bold: false, italic: false, strikethrough: false });
    setIsEmojiPickerOpen(false);
    setTimeout(() => scrollToBottom(true), 20);

    if (onMessageSent) {
      onMessageSent(optimisticMessage);
    }

    try {
      chatSocket.sendMessage(
        {
          conversationId,
          message: formatted,
          messageType: 'TEXT',
          senderId: resolvedCurrentUserId,
          sender_id: resolvedCurrentUserId,
          senderRole: resolvedCurrentUserRole,
          sender_role: resolvedCurrentUserRole,
          recipientId: recipient?.id,
          recipient_id: recipient?.id,
        },
        (res) => {
          const data = res?.data;
          if (res?.success && data) {
            setMessages((prev) =>
              settleSentMessage(prev, tempId, {
                ...data,
                is_outgoing: true,
                isOutgoing: true,
              } as ChatMessage),
            );
          }
        },
      );
    } catch {
      // Optimistic message already rendered
    } finally {
      setSending(false);
      setTimeout(() => editorRef.current?.focus(), 10);
    }
  };

  const handleDeleteMessage = async (type: DeleteMessageType) => {
    if (!conversationId || !messageToDelete) return;
    const { id } = messageToDelete;
    const loadId = loadIdRef.current;
    await chatApi.deleteMessage(conversationId, id, type);
    onMessageDeleted?.();
    if (loadIdRef.current !== loadId) return;
    removeMessage(id, type);
    setMessageToDelete(null);
  };

  const isMe = useCallback(
    (m: ChatMessage) => {
      return isMessageFromMe(m, recipient, resolvedCurrentUserId, resolvedCurrentUserRole);
    },
    [recipient, resolvedCurrentUserId, resolvedCurrentUserRole],
  );

  const renderStatusIcon = (status?: string) => {
    const s = String(status || 'SENT').toUpperCase();
    if (s === 'READ') {
      return (
        <span title="Read">
          <CheckCheck size={14} className="text-sky-300" />
        </span>
      );
    }
    if (s === 'DELIVERED') {
      return (
        <span title="Delivered">
          <CheckCheck size={14} className="text-slate-200" />
        </span>
      );
    }
    if (s === 'FAILED') {
      return (
        <span title="Failed to deliver">
          <AlertCircle size={14} className="text-rose-400" />
        </span>
      );
    }
    return (
      <span title="Sent">
        <Check size={14} className="text-slate-200" />
      </span>
    );
  };

  // Navigate to and highlight searched message
  const handleSelectSearchedMessage = useCallback(
    async (searchedMsg: ChatMessage) => {
      const targetId = searchedMsg.id;
      setHighlightedMessageId(targetId);

      if (highlightTimeoutRef.current) {
        clearTimeout(highlightTimeoutRef.current);
      }

      const doScroll = () => {
        const el = document.getElementById(`chat-msg-${targetId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      };

      const exists = messages.some((m) => m.id === targetId);
      if (!exists && conversationId) {
        const loadId = loadIdRef.current;
        try {
          if (older.hasMore && older.cursor) {
            const page = await chatApi.getMessagePage(conversationId, {
              limit: 100,
              before: older.cursor,
            });
            if (loadIdRef.current !== loadId) return;
            addOlderPage(conversationId, page);
          }
        } catch (err) {
          console.error('Failed to load message history for search item:', err);
        }
        if (loadIdRef.current !== loadId) return;
        // Further back than that: show the result itself, in its place in time.
        setMessages((prev) =>
          prev.some((m) => m.id === targetId) ? prev : mergeOlderMessages(prev, [searchedMsg]),
        );
        setTimeout(doScroll, 100);
      } else {
        setTimeout(doScroll, 50);
      }

      highlightTimeoutRef.current = setTimeout(() => {
        setHighlightedMessageId(null);
      }, 3500);
    },
    [conversationId, messages, older, addOlderPage],
  );

  const showToast = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    setToast({ type, message });
    toastTimeoutRef.current = setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  const handleToggleMute = useCallback(() => {
    if (!conversationId) return;
    try {
      const raw = localStorage.getItem('chat_muted_conversations');
      const mutedList: string[] = raw ? JSON.parse(raw) : [];
      let updated: string[];
      let nextState: boolean;
      if (mutedList.includes(conversationId)) {
        updated = mutedList.filter((id) => id !== conversationId);
        nextState = false;
      } else {
        updated = [...mutedList, conversationId];
        nextState = true;
      }
      localStorage.setItem('chat_muted_conversations', JSON.stringify(updated));
      setIsMuted(nextState);
      showToast(
        'info',
        nextState
          ? `Notifications muted for ${recipient?.name || 'this conversation'}`
          : `Notifications unmuted for ${recipient?.name || 'this conversation'}`,
      );
    } catch (err) {
      console.error('Failed to toggle mute:', err);
    }
  }, [conversationId, recipient?.name, showToast]);

  const handleClearChat = useCallback(async () => {
    setIsClearingChat(true);
    try {
      setMessages([]);
      catchUp();
      // Also drops a page of older messages still on its way.
      loadIdRef.current += 1;
      loadingOlderRef.current = false;
      setLoadingOlder(false);
      setOlder(NO_OLDER);
      setOlderError(false);
      if (conversationId) {
        try {
          localStorage.setItem(`chat_cleared_at_${conversationId}`, new Date().toISOString());
        } catch {
          // ignore
        }
      }
      setIsClearConfirmOpen(false);
      showToast('success', 'Chat history cleared successfully');
    } catch (err: any) {
      console.error('Failed to clear chat:', err);
      showToast('error', err?.message || 'Failed to clear chat history');
    } finally {
      setIsClearingChat(false);
    }
  }, [conversationId, showToast, catchUp]);

  const handleCloseConversation = useCallback(() => {
    setIsMoreMenuOpen(false);
    if (onBack) {
      onBack();
    } else {
      setConversationId(null);
      setMessages([]);
    }
  }, [onBack]);

  // Group messages by date
  const groupedMessages = useMemo(() => {
    const groups: { dateLabel: string; items: ChatMessage[] }[] = [];
    messages.forEach((msg) => {
      const dateKey = formatGroupDate(msg.sent_at || msg.sentAt || msg.created_at || msg.createdAt);
      const existing = groups.find((g) => g.dateLabel === dateKey);
      if (existing) {
        existing.items.push(msg);
      } else {
        groups.push({ dateLabel: dateKey, items: [msg] });
      }
    });
    return groups;
  }, [messages]);

  if (!recipient) {
    return null;
  }

  const commonEmojis = ['👋', '👍', '😊', '🙏', '🩺', '💊', '✅', '❤️'];
  const canSubmit =
    canSend &&
    (inputText.trim().length > 0 || stagedAttachments.length > 0 || Boolean(audioBlob)) &&
    !sending &&
    !loading &&
    !error;

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative flex-1 h-full flex flex-col bg-white overflow-hidden select-text transition-colors ${isDragOver ? 'ring-2 ring-blue-500/50 ring-inset bg-blue-50/20' : ''
        }`}
    >
      {messageToDelete && (
        <ChatDeleteMessageModal
          canDeleteForEveryone={isMe(messageToDelete) && !messageToDelete.is_deleted}
          recipientName={recipient?.name || 'the other person'}
          onDelete={handleDeleteMessage}
          onCancel={() => setMessageToDelete(null)}
        />
      )}

      {/* Hidden File Input for Paperclip */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPT_FILE_TYPES}
        onChange={handleFileChange}
        style={{ display: 'none' }}
        data-testid="chat-file-input"
      />

      {/* Drag & Drop Visual Overlay */}
      {isDragOver && (
        <div className="absolute inset-0 z-30 bg-blue-600/10 backdrop-blur-[1px] border-2 border-dashed border-blue-500 rounded-lg flex flex-col items-center justify-center pointer-events-none animate-in fade-in duration-150">
          <div className="p-4 bg-white rounded-2xl shadow-lg flex flex-col items-center gap-2">
            <UploadCloud size={32} className="text-blue-600 animate-bounce" />
            <p className="text-sm font-semibold text-slate-800 mb-0">Drop files to attach</p>
            <p className="text-xs text-slate-500 mb-0">Images, PDFs, documents, or spreadsheets</p>
          </div>
        </div>
      )}

      {/* 1. Conversation Header (Fixed Top) */}
      <div className="px-4 py-3 border-b border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              title="Back to conversation list"
              className="p-1.5 -ml-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg md:hidden transition-colors cursor-pointer"
            >
              <ArrowLeft size={18} />
            </button>
          )}

          <div className="relative shrink-0">
            {recipient.avatar_url ? (
              <img
                src={recipient.avatar_url}
                alt={recipient.name}
                className="w-10 h-10 rounded-full object-cover border border-slate-200"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-blue-600 text-white font-semibold text-sm grid place-items-center shadow-xs">
                {getInitials(recipient.name)}
              </div>
            )}
            {recipient.is_online ? (
              <span
                title="Online"
                className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-white rounded-full"
              />
            ) : (
              <span
                title="Offline"
                className="absolute bottom-0 right-0 w-3 h-3 bg-slate-300 border-2 border-white rounded-full"
              />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900 truncate">
                {recipient.name}
              </h3>
              <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                {recipient.role}
              </span>
              {!canSend && (
                <span className="px-2 py-0.5 text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 rounded-md">
                  Read-only
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate mt-0.5">
              {recipient.is_online ? (
                <span className="inline-flex items-center gap-1 text-emerald-600 font-medium text-[11px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Online
                </span>
              ) : (
                <span className="text-slate-400 text-[11px]">Offline</span>
              )}
              <span className="text-slate-300">•</span>
              <span className="truncate">
                {recipient.specialization || recipient.subtitle || recipient.phone || recipient.email || 'Direct Conversation'}
              </span>
              {isMuted && (
                <>
                  <span className="text-slate-300">•</span>
                  <span
                    title="Notifications muted"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600"
                  >
                    <BellOff size={11} />
                    <span>Muted</span>
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Action icons right */}
        <div className="flex items-center gap-1">
          {/* <button
            type="button"
            title="Audio call"
            className="p-2 text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <Phone size={17} />
          </button>
          <button
            type="button"
            title="Video call"
            className="p-2 text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <Video size={17} />
          </button> */}
          <button
            type="button"
            onClick={() => setIsSearchOpen((prev) => !prev)}
            title={isSearchOpen ? 'Close search' : 'Search conversation'}
            aria-label="Search conversation"
            aria-expanded={isSearchOpen}
            className={`p-2 rounded-lg transition-colors cursor-pointer ${isSearchOpen
              ? 'text-blue-600 bg-blue-50 ring-1 ring-blue-200'
              : 'text-slate-500 hover:text-blue-600 hover:bg-slate-100'
              }`}
          >
            <Search size={17} />
          </button>
          <button
            type="button"
            onClick={() => void initConversation()}
            title="Refresh history"
            className="p-2 text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <RefreshCw size={16} />
          </button>
          <div className="relative">
            <button
              ref={moreMenuButtonRef}
              type="button"
              onClick={() => setIsMoreMenuOpen((prev) => !prev)}
              title="More options"
              aria-label="More options"
              aria-haspopup="menu"
              aria-expanded={isMoreMenuOpen}
              className={`p-2 rounded-lg transition-colors cursor-pointer ${isMoreMenuOpen
                ? 'text-blue-600 bg-blue-50 ring-1 ring-blue-200'
                : 'text-slate-500 hover:text-slate-700 hover:bg-slate-100'
                }`}
            >
              <MoreVertical size={17} />
            </button>

            <ChatConversationMoreMenu
              open={isMoreMenuOpen}
              onClose={() => setIsMoreMenuOpen(false)}
              onViewContact={() => setIsContactDetailsOpen(true)}
              onSearch={() => setIsSearchOpen(true)}
              onRefresh={() => {
                void initConversation();
                showToast('success', 'Conversation refreshed');
              }}
              isMuted={isMuted}
              onToggleMute={handleToggleMute}
              canClearChat={canClearChat}
              onClearChat={() => setIsClearConfirmOpen(true)}
              onCloseConversation={handleCloseConversation}
              buttonRef={moreMenuButtonRef}
            />
          </div>
        </div>
      </div>

      {/* Toast Notification Banner */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="absolute top-16 left-1/2 -translate-x-1/2 z-40 animate-in fade-in slide-in-from-top-2 duration-150 pointer-events-none"
        >
          <div
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl shadow-lg border text-xs font-semibold backdrop-blur-sm ${toast.type === 'success'
              ? 'bg-emerald-600/95 text-white border-emerald-500'
              : toast.type === 'error'
                ? 'bg-rose-600/95 text-white border-rose-500'
                : 'bg-slate-800/95 text-white border-slate-700'
              }`}
          >
            {toast.type === 'success' ? (
              <Check size={14} className="text-emerald-200" />
            ) : toast.type === 'error' ? (
              <AlertCircle size={14} className="text-rose-200" />
            ) : (
              <Bell size={14} className="text-amber-300" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {/* 1.5 In-Conversation Collapsible Search Bar */}
      {isSearchOpen && (
        <ChatConversationSearch
          open={isSearchOpen}
          onClose={() => setIsSearchOpen(false)}
          conversationId={conversationId}
          currentUserId={currentUserId}
          onSelectMessage={handleSelectSearchedMessage}
          selectedMessageId={highlightedMessageId}
        />
      )}

      {/* 2. Message History Area */}
      <div
        ref={scrollAreaRef}
        data-testid="chat-history"
        onScroll={handleHistoryScroll}
        className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-slate-50/50"
      >
        {loading ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-slate-500 py-16">
            <Loader2 size={32} className="animate-spin text-blue-600" />
            <span className="text-xs font-medium">Loading conversation messages...</span>
          </div>
        ) : error ? (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex flex-col gap-2 max-w-md mx-auto my-8">
            <div className="flex items-center gap-2 font-medium">
              <AlertCircle size={16} />
              Failed to load messages
            </div>
            <p className="text-xs text-rose-600">{error}</p>
            <button
              type="button"
              onClick={() => void initConversation()}
              className="mt-1 self-start px-3 py-1 bg-rose-600 text-white rounded-md text-xs font-medium hover:bg-rose-700 transition-colors cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 grid place-items-center mb-3 shadow-2xs border border-blue-100/80">
              <MessageSquare size={28} />
            </div>
            <p className="text-sm font-semibold text-slate-700">No messages yet</p>
            <p className="text-xs text-slate-500 max-w-xs mt-1.5 leading-relaxed">
              Start a direct conversation with {recipient.name}. Messages, delivery receipts, and online status are synced in real time.
            </p>
          </div>
        ) : (
          <>
            {older.hasMore && (
              <div className="flex flex-col items-center gap-1.5">
                {olderError && (
                  <p role="alert" className="m-0 flex items-center gap-1.5 text-xs text-rose-600">
                    <AlertCircle size={13} aria-hidden="true" />
                    Couldn&apos;t load previous messages.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void handleLoadOlder()}
                  disabled={loadingOlder}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-blue-200 bg-white px-3.5 text-xs font-semibold text-blue-700 shadow-2xs transition-colors hover:bg-blue-50 disabled:cursor-wait disabled:opacity-70"
                >
                  {loadingOlder ? (
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <ChevronUp size={13} aria-hidden="true" />
                  )}
                  {loadingOlder
                    ? 'Loading previous messages…'
                    : olderError
                      ? 'Try again'
                      : 'Load Previous Messages'}
                </button>
              </div>
            )}
            {groupedMessages.map((group) => (
              <div key={group.dateLabel} className="space-y-3">
                {/* Date Header Pill */}
                <div className="flex items-center justify-center my-3">
                  <span className="px-3 py-1 rounded-full text-[11px] font-medium bg-slate-200/80 text-slate-600 shadow-2xs">
                    {group.dateLabel}
                  </span>
                </div>

                {group.items.map((m) => {
                  const mine = isMe(m);
                  const text = m.message || m.content || '';
                  const time = formatMessageTime(m.sent_at || m.sentAt || m.created_at || m.createdAt);
                  const isDeleted = Boolean(m.is_deleted);
                  const hasAttachment = !isDeleted && Boolean(m.attachment_url || m.attachmentUrl || m.message_type === 'VOICE' || m.messageType === 'VOICE');
                  const attachmentName = m.attachment_name || m.attachmentName;
                  const isVoice = m.message_type === 'VOICE' || m.messageType === 'VOICE';
                  const isOnlyAttachmentName = Boolean(
                    hasAttachment && (text === attachmentName || (isVoice && text === 'Voice message')),
                  );

                  return (
                    <div
                      key={m.id}
                      id={`chat-msg-${m.id}`}
                      className={`group flex items-center gap-1.5 ${mine ? 'flex-row-reverse' : ''} transition-all duration-300 ${highlightedMessageId === m.id
                        ? 'p-1.5 -m-1.5 rounded-2xl bg-amber-100/70 ring-2 ring-amber-400 ring-offset-2'
                        : ''
                        }`}
                    >
                      <div
                        className={`max-w-[85%] sm:max-w-[78%] rounded-2xl px-3.5 py-2.5 text-sm shadow-xs break-words ${mine
                          ? 'bg-blue-600 text-white rounded-br-xs'
                          : 'bg-white border border-slate-200/90 text-slate-800 rounded-bl-xs'
                          }`}
                      >
                        {!mine && (
                          <span className="block text-[11px] font-semibold text-blue-600 mb-0.5">
                            {recipient.name}
                          </span>
                        )}

                        {/* Attachment render if present */}
                        {hasAttachment && (
                          <ChatMessageAttachment
                            message={m}
                            mine={mine}
                            onOpenImage={(url, name) => setLightboxImage({ url, name })}
                          />
                        )}

                        {/* Text content / caption */}
                        {isDeleted && (
                          <span className={`flex items-center gap-1.5 italic ${mine ? 'text-blue-100' : 'text-slate-500'}`}>
                            <Ban size={13} aria-hidden="true" />
                            This message was deleted
                          </span>
                        )}
                        {!isDeleted && text && !isOnlyAttachmentName && (
                          <div className={`whitespace-pre-wrap leading-relaxed ${hasAttachment ? 'mt-1' : ''}`}>
                            <ChatMessageContent content={text} />
                          </div>
                        )}

                        <div
                          className={`flex items-center justify-end gap-1 text-[10px] mt-1 ${mine ? 'text-blue-100' : 'text-slate-400'
                            }`}
                        >
                          <span>{time}</span>
                          {mine && !isDeleted && renderStatusIcon(m.status)}
                        </div>
                      </div>
                      {canDeleteMessages && !m.id.startsWith('temp-') && (
                        <button
                          type="button"
                          aria-label={`Delete message sent at ${time}`}
                          title="Delete message"
                          onClick={() => setMessageToDelete(m)}
                          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* New messages below, while reading further up */}
      <div role="status" className="relative z-10 shrink-0">
        {unseenIds.length > 0 && (
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            className="absolute bottom-3 left-1/2 inline-flex h-8 -translate-x-1/2 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border-0 bg-blue-600 px-3.5 text-xs font-semibold text-white shadow-md transition-colors hover:bg-blue-700"
          >
            <ArrowDown size={13} aria-hidden="true" />
            {unseenIds.length === 1 ? 'New message' : `${unseenIds.length} new messages`}
          </button>
        )}
      </div>

      {/* 3. Message Composer (Fixed Bottom) */}
      <div className="border-t border-slate-200 bg-white shrink-0">
        {/* Upload Error Banner */}
        {uploadError && (
          <div className="px-4 py-2 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-2 animate-in fade-in">
            <div className="flex items-center gap-1.5 min-w-0">
              <AlertCircle size={14} className="text-rose-600 shrink-0" />
              <span className="truncate">{uploadError}</span>
            </div>
            <button
              type="button"
              onClick={() => setUploadError(null)}
              className="p-1 text-rose-500 hover:text-rose-800 rounded cursor-pointer"
            >
              <X size={12} />
            </button>
          </div>
        )}

        {/* Staged Attachments Preview Area */}
        <ChatAttachmentPreview
          attachments={stagedAttachments}
          onRemove={handleRemoveStaged}
          onAddMore={() => fileInputRef.current?.click()}
          isUploading={sending}
        />

        <div className="p-3">
          {/* Emoji Bar Popover */}
          {isEmojiPickerOpen && (
            <div className="mb-2 p-1.5 bg-slate-100 rounded-xl flex items-center gap-1.5 text-lg animate-in fade-in duration-150">
              {commonEmojis.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    editorRef.current?.insertEmoji(emoji);
                  }}
                  className="p-1 hover:bg-white rounded-lg transition-colors cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSend} className="space-y-2">
            {/* Toolbar */}
            <div className="flex items-center gap-1 text-slate-500">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editorRef.current?.toggleBold()}
                disabled={!canSend || sending || loading}
                title={activeStyles.bold ? 'Bold (Active)' : 'Bold'}
                aria-pressed={activeStyles.bold}
                className={`p-1.5 rounded-md transition-colors cursor-pointer disabled:opacity-40 ${activeStyles.bold
                  ? 'text-blue-700 bg-blue-100 font-bold shadow-xs'
                  : 'hover:text-slate-800 hover:bg-slate-100'
                  }`}
              >
                <Bold size={15} />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editorRef.current?.toggleItalic()}
                disabled={!canSend || sending || loading}
                title={activeStyles.italic ? 'Italic (Active)' : 'Italic'}
                aria-pressed={activeStyles.italic}
                className={`p-1.5 rounded-md transition-colors cursor-pointer disabled:opacity-40 ${activeStyles.italic
                  ? 'text-blue-700 bg-blue-100 font-bold shadow-xs'
                  : 'hover:text-slate-800 hover:bg-slate-100'
                  }`}
              >
                <Italic size={15} />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => editorRef.current?.toggleStrikethrough()}
                disabled={!canSend || sending || loading}
                title={activeStyles.strikethrough ? 'Strikethrough (Active)' : 'Strikethrough'}
                aria-pressed={activeStyles.strikethrough}
                className={`p-1.5 rounded-md transition-colors cursor-pointer disabled:opacity-40 ${activeStyles.strikethrough
                  ? 'text-blue-700 bg-blue-100 font-bold shadow-xs'
                  : 'hover:text-slate-800 hover:bg-slate-100'
                  }`}
              >
                <Strikethrough size={15} />
              </button>

              <span className="w-px h-4 bg-slate-200 mx-1" />

              {/* Attachment Button */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={!canSend || sending || loading}
                title="Attach files (images, documents, spreadsheets)"
                className="p-1.5 hover:text-blue-600 hover:bg-blue-50 text-slate-600 rounded-md transition-colors cursor-pointer disabled:opacity-40"
              >
                <Paperclip size={15} />
              </button>

              {/* Emoji Picker Button */}
              <button
                type="button"
                onClick={() => setIsEmojiPickerOpen((prev) => !prev)}
                title="Add emoji"
                className="p-1.5 hover:text-blue-600 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
              >
                <Smile size={15} />
              </button>

              {/* Voice Note / Microphone Button */}
              <button
                type="button"
                onClick={handleMicClick}
                disabled={!canSend || sending || loading}
                title={isRecording ? 'Stop recording' : 'Record voice note'}
                className={`p-1.5 rounded-md transition-colors cursor-pointer disabled:opacity-40 ${isRecording
                  ? 'text-rose-600 bg-rose-50'
                  : 'hover:text-blue-600 hover:bg-slate-100 text-slate-600'
                  }`}
              >
                <Mic size={15} />
              </button>

              {stagedAttachments.length > 0 && (
                <span className="ml-auto text-[11px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">
                  {stagedAttachments.length} file{stagedAttachments.length > 1 ? 's' : ''} attached
                </span>
              )}
            </div>

            {/* Composer Input & Send Action */}
            <div className="flex items-center gap-2">
              {isRecording ? (
                <ChatVoiceRecorder
                  isRecording={isRecording}
                  isPaused={isPaused}
                  duration={recordingDuration}
                  audioLevels={audioLevels}
                  onPause={pauseRecording}
                  onResume={resumeRecording}
                  onDone={() => void handleDoneVoiceRecording()}
                  onCancel={handleCancelVoiceRecording}
                  isSending={sending}
                  error={uploadError}
                  onRetry={() => void handleDoneVoiceRecording()}
                />
              ) : audioBlob && audioUrl ? (
                <ChatVoicePreview
                  audioUrl={audioUrl}
                  duration={recordingDuration}
                  onDiscard={clearAudio}
                  onSend={() => void handleDoneVoiceRecording()}
                  isUploading={sending}
                />
              ) : (
                <>
                  <ChatRichTextEditor
                    ref={editorRef}
                    placeholder={
                      !canSend
                        ? 'You have read-only access to this chat.'
                        : stagedAttachments.length > 0
                          ? 'Add an optional caption...'
                          : 'Type a message...'
                    }
                    disabled={!canSend || loading || Boolean(error)}
                    onChange={(_, plain) => setInputText(plain)}
                    onSend={() => void handleSend()}
                    onActiveStylesChange={setActiveStyles}
                  />
                  <button
                    type="submit"
                    disabled={!canSubmit}
                    className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-xs shrink-0 cursor-pointer"
                    title={!canSend ? 'Read-only access' : 'Send message'}
                  >
                    {sending ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <>
                        <span>Send</span>
                        <Send size={14} />
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          </form>
        </div>
      </div>

      {/* Image Lightbox Modal */}
      <ChatImageLightboxModal
        open={Boolean(lightboxImage)}
        onClose={() => setLightboxImage(null)}
        imageUrl={lightboxImage?.url || ''}
        fileName={lightboxImage?.name}
      />

      {/* Contact Details Modal */}
      <ChatContactDetailsModal
        open={isContactDetailsOpen}
        onClose={() => setIsContactDetailsOpen(false)}
        recipient={recipient}
      />

      {/* Clear Chat Confirmation Modal */}
      <ChatClearConfirmModal
        open={isClearConfirmOpen}
        recipientName={recipient.name}
        onConfirm={handleClearChat}
        onCancel={() => setIsClearConfirmOpen(false)}
        isClearing={isClearingChat}
      />
    </div>
  );
};

export default ChatConversationView;
