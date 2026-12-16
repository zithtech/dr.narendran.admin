export type SenderType = 'PATIENT' | 'DOCTOR' | 'ADMIN' | 'STAFF' | string;
export type MessageStatus = 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' | string;
export type ConversationStatus = 'ACTIVE' | 'ARCHIVED' | 'BLOCKED' | string;

export interface ChatRecipient {
  id: string;
  name: string;
  role: 'DOCTOR' | 'PATIENT' | 'ADMIN' | 'STAFF' | string;
  subtitle?: string | undefined;
  specialization?: string | undefined;
  phone?: string | undefined;
  email?: string | undefined;
  avatar_url?: string | undefined;
  profile_image_url?: string | undefined;
  is_online?: boolean | undefined;
  online_status?: 'online' | 'offline' | undefined;
  unread_count?: number | undefined;
  last_message?: string | undefined;
  last_message_at?: string | undefined;
  user_account_id?: string | undefined;
  gender?: string | undefined;
  age?: number | string | undefined;
  status?: string | undefined;
  /** My Patients only: the patient's hospital ID (patient code). */
  patient_code?: string | null | undefined;
  /**
   * My Patients only: the conversation with this patient, or null when there
   * is none yet. Present (even as null) means the server resolved it, so the
   * page must not guess a conversation by name.
   */
  conversation_id?: string | null | undefined;
  last_message_type?: string | null | undefined;
}

export interface ChatConversation {
  id: string;
  conversation_id?: string | undefined;
  conversationId?: string | undefined;
  patient_id?: string | undefined;
  patientId?: string | undefined;
  doctor_id?: string | undefined;
  doctorId?: string | undefined;
  status: ConversationStatus;
  last_message_id?: string | null | undefined;
  last_message_at?: string | null | undefined;
  last_message?: string | null | undefined;
  lastMessage?: string | null | undefined;
  created_at: string;
  updated_at: string;
  doctor_name?: string | undefined;
  patient_name?: string | undefined;
  doctor_avatar?: string | undefined;
  patient_avatar?: string | undefined;
  doctor_online?: boolean | undefined;
  patient_online?: boolean | undefined;
  unread_count?: number | undefined;
  unreadCount?: number | undefined;
  recipient_id?: string | undefined;
  recipientId?: string | undefined;
  recipient_name?: string | undefined;
  recipient_avatar?: string | undefined;
  other_participant_name?: string | undefined;
  name?: string | undefined;
  avatar_url?: string | undefined;
  is_online?: boolean | undefined;
  role?: string | undefined;
  specialization?: string | undefined;
}

/** One page of a conversation's history, oldest first. */
export interface ChatMessagePage {
  messages: ChatMessage[];
  /** Whether older messages remain before this page. */
  hasMore: boolean;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  conversationId?: string;
  sender_id: string;
  senderId?: string;
  sender_name?: string;
  senderName?: string;
  sender_role?: string;
  senderRole?: string;
  sender_type?: SenderType;
  senderType?: SenderType;
  recipient_id?: string;
  recipientId?: string;
  message: string;
  content?: string;
  message_type?: string;
  messageType?: string;
  status?: MessageStatus;
  sent_at?: string;
  sentAt?: string;
  delivered_at?: string | null;
  deliveredAt?: string | null;
  read_at?: string | null;
  readAt?: string | null;
  created_at?: string;
  createdAt?: string;
  updated_at?: string;
  updatedAt?: string;
  attachment_url?: string | null | undefined;
  attachmentUrl?: string | null | undefined;
  attachment_name?: string | null | undefined;
  attachmentName?: string | null | undefined;
  attachment_type?: string | null | undefined;
  attachmentType?: string | null | undefined;
  attachment_size?: number | null | undefined;
  attachmentSize?: number | null | undefined;
  file_name?: string | null | undefined;
  fileName?: string | null | undefined;
  file_size?: number | null | undefined;
  fileSize?: number | null | undefined;
  mime_type?: string | null | undefined;
  mimeType?: string | null | undefined;
  storage_key?: string | null | undefined;
  storageKey?: string | null | undefined;
  duration?: number | null | undefined;
  reply_to_message_id?: string | null | undefined;
  replyToMessageId?: string | null | undefined;
  /** Deleted for everyone: only a placeholder is left. */
  is_deleted?: boolean | undefined;
}

export type DeleteMessageType = 'FOR_ME' | 'FOR_EVERYONE';

export type AttachmentCategory = 'image' | 'pdf' | 'spreadsheet' | 'document' | 'voice' | 'other';

export interface StagedAttachment {
  id: string;
  file: File;
  previewUrl?: string | undefined;
  name: string;
  size: number;
  type: string;
  category: AttachmentCategory;
  duration?: number | undefined;
}

export interface SendMessagePayload {
  conversationId: string;
  message: string;
  messageType?: string | undefined;
  senderId?: string | undefined;
  sender_id?: string | undefined;
  senderRole?: string | undefined;
  sender_role?: string | undefined;
  recipientId?: string | undefined;
  recipient_id?: string | undefined;
  replyToMessageId?: string | null | undefined;
  attachmentUrl?: string | null | undefined;
  attachmentName?: string | null | undefined;
  attachmentType?: string | null | undefined;
  attachmentSize?: number | null | undefined;
  duration?: number | null | undefined;
}
