import { Loader2, Trash2 } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

import type { DeleteMessageType } from '../types/chat';

export interface ChatDeleteMessageModalProps {
  /** Only offered for the user's own messages. */
  canDeleteForEveryone: boolean;
  recipientName: string;
  /** Rejects when the message could not be deleted. */
  onDelete: (type: DeleteMessageType) => Promise<void>;
  onCancel: () => void;
}

export const ChatDeleteMessageModal: React.FC<ChatDeleteMessageModalProps> = ({
  canDeleteForEveryone,
  recipientName,
  onDelete,
  onCancel,
}) => {
  const [deleting, setDeleting] = useState<DeleteMessageType | null>(null);
  const [failed, setFailed] = useState(false);
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => { window.removeEventListener('keydown', handleKeyDown); };
  }, [onCancel, deleting]);

  const handleDelete = async (type: DeleteMessageType) => {
    setDeleting(type);
    setFailed(false);
    try {
      await onDelete(type);
    } catch {
      setFailed(true);
      setDeleting(null);
    }
  };

  const label = (type: DeleteMessageType, text: string) => (
    <>
      {deleting === type ? (
        <Loader2 size={14} className="animate-spin" aria-hidden="true" />
      ) : (
        <Trash2 size={14} aria-hidden="true" />
      )}
      {text}
    </>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-message-title"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={() => {
        if (!deleting) onCancel();
      }}
    >
      <div
        className="w-full max-w-sm bg-white rounded-2xl shadow-xl border border-slate-200 p-6 animate-in zoom-in-95 duration-150"
        onClick={(e) => { e.stopPropagation(); }}
      >
        <h3 id="delete-message-title" className="m-0 text-base font-bold text-slate-900">
          Delete message?
        </h3>
        <p className="mt-1.5 mb-0 text-xs text-slate-500 leading-relaxed">
          {canDeleteForEveryone
            ? `Delete for me removes it only from your chat. Delete for everyone also removes it for ${recipientName}.`
            : `It will be removed only from your chat. ${recipientName} will still see it.`}{' '}
          This can&apos;t be undone.
        </p>
        {failed && (
          <p role="alert" className="mt-3 mb-0 text-xs font-medium text-rose-600">
            Couldn&apos;t delete the message. Please try again.
          </p>
        )}

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => void handleDelete('FOR_ME')}
            disabled={deleting !== null}
            className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 disabled:cursor-wait disabled:opacity-60"
          >
            {label('FOR_ME', 'Delete for me')}
          </button>
          {canDeleteForEveryone && (
            <button
              type="button"
              onClick={() => void handleDelete('FOR_EVERYONE')}
              disabled={deleting !== null}
              className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border-0 bg-rose-600 text-xs font-semibold text-white transition-colors hover:bg-rose-700 disabled:cursor-wait disabled:opacity-60"
            >
              {label('FOR_EVERYONE', 'Delete for everyone')}
            </button>
          )}
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={deleting !== null}
            className="inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-60"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
