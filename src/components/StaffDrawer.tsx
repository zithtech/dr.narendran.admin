import { App } from 'antd';
import {
  AlertCircle,
  Briefcase,
  Download,
  ExternalLink,
  FileText,
  History,
  LayoutGrid,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useState } from 'react';

import { usePermission } from '../context/PermissionContext';
import { formatDate, titleCase } from '../lib/format';
import type { Resolution } from '../pages/shifts/shiftTypes';
import { ResolutionChip } from '../pages/shifts/shiftUi';
import {
  formatWorkDays,
  type StaffDocument,
  type StaffMember,
  type StaffStatus,
} from '../types/staff';
import api from '../utils/api';
import { getErrorMessage } from '../utils/errors';
import { getUploadSizeError } from '../utils/uploadLimits';
import { CopyableCode } from './ui/CopyableCode';
import { Modal } from './ui/Modal';
import { cx, StatusDot } from './ui/primitives';
import { addressRow, emailRow, phoneRow, type ProfileRowData } from './ui/ProfileDrawer';
import { SearchableSelect, type SearchableSelectOption } from './ui/SearchableSelect';
import { type AttentionItem, SectionDrawer } from './ui/SectionDrawer';

const DRAWER_DOC_TYPE_OPTIONS: SearchableSelectOption[] = [
  { value: 'ID_PROOF', label: 'ID Proof', badge: 'ID' },
  { value: 'CERTIFICATION', label: 'Degree / Certification', badge: 'Cert' },
  { value: 'RESUME', label: 'Resume / CV', badge: 'CV' },
  { value: 'CONTRACT', label: 'Employment Contract', badge: 'Contract' },
  { value: 'OTHER', label: 'Other', badge: 'Other' },
];

interface StaffDrawerProps {
  staff: StaffMember | null;
  /** Today's shift from Shift Management; omitted when the viewer may not see shifts. */
  todayShift?: Resolution | undefined;
  onClose: () => void;
  onEdit: (staff: StaffMember) => void;
  onStatusChange: (staff: StaffMember, newStatus: StaffStatus) => void;
  /** Sends the status change (in place of a plain PATCH), e.g. with the table's view. */
  saveStatus?: ((staff: StaffMember, status: StaffStatus) => Promise<unknown>) | undefined;
  onRefresh: () => void;
  onDelete?: (staff: StaffMember) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

export function validateDocumentTitle(val: string): string | undefined {
  const trimmed = val.trim();
  if (!trimmed) {
    return 'Document title is required.';
  }
  if (trimmed.length < 2) {
    return 'Document title must be at least 2 characters.';
  }
  if (trimmed.length > 100) {
    return 'Document title cannot exceed 100 characters.';
  }
  if (/[^a-zA-Z0-9\s._()&/ -]/i.test(trimmed)) {
    return 'Document title can only contain letters, numbers, spaces, and punctuation (._-()&).';
  }
  if (!/[a-zA-Z]/.test(trimmed)) {
    return 'Document title must contain at least one letter (e.g. ID Card, Certificate).';
  }
  return undefined;
}

export default function StaffDrawer({
  staff,
  todayShift,
  onClose,
  onEdit,
  onStatusChange,
  saveStatus,
  onRefresh,
  onDelete,
}: StaffDrawerProps) {
  const { message } = App.useApp();
  const { canUpdate, canDelete } = usePermission();

  // Document upload state inside drawer
  const [isUploading, setIsUploading] = useState(false);
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docName, setDocName] = useState('');
  const [docNameError, setDocNameError] = useState<string | null>(null);
  const [docType, setDocType] = useState('ID_PROOF');
  const [isDeletingDocId, setIsDeletingDocId] = useState<string | null>(null);
  const [docToDelete, setDocToDelete] = useState<{ id: string; name: string } | null>(null);
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);
  const [viewingDocId, setViewingDocId] = useState<string | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  const isUpdatable = canUpdate('STAFF');
  const isDeletable = canDelete('STAFF');

  if (!staff) return null;

  const isActive = staff.status === 'ACTIVE';

  const handleDownloadDocument = async (doc: StaffDocument) => {
    setDownloadingDocId(doc.id);
    try {
      const res = await api.get(`staff/${staff.id}/documents/${doc.id}/download`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: doc.mimeType || 'application/octet-stream' });
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = doc.fileName || `${doc.name}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      // Revoking synchronously after click() can cancel the download in some
      // browsers; give it a moment to start, as prescriptionsApi.ts does.
      window.setTimeout(() => {
        window.URL.revokeObjectURL(downloadUrl);
      }, 1000);
      message?.success?.(`Downloaded "${doc.name}" successfully.`);
    } catch (err) {
      console.error('Download error:', err);
      if (doc.fileUrl && doc.fileUrl.startsWith('http') && !doc.fileUrl.includes('s3.local')) {
        window.open(doc.fileUrl, '_blank');
      } else {
        message?.error?.(getErrorMessage(err, 'Failed to download staff document.'));
      }
    } finally {
      setDownloadingDocId(null);
    }
  };

  const handleViewDocument = async (doc: StaffDocument) => {
    setViewingDocId(doc.id);
    try {
      const res = await api.get(`staff/${staff.id}/documents/${doc.id}/view`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: doc.mimeType || 'application/pdf' });
      const viewUrl = window.URL.createObjectURL(blob);
      window.open(viewUrl, '_blank');
      // The new tab has loaded the document well before this; free the blob.
      window.setTimeout(() => {
        window.URL.revokeObjectURL(viewUrl);
      }, 60_000);
    } catch (err) {
      console.error('View error:', err);
      if (doc.fileUrl && doc.fileUrl.startsWith('http') && !doc.fileUrl.includes('s3.local')) {
        window.open(doc.fileUrl, '_blank');
      } else {
        message?.error?.(getErrorMessage(err, 'Failed to open staff document.'));
      }
    } finally {
      setViewingDocId(null);
    }
  };

  const handleUploadDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile) {
      message?.warning?.('Please select a document file to upload.');
      return;
    }

    const titleCandidate = docName.trim() || docFile.name.replace(/\.[^/.]+$/, '').trim();
    const titleErr = validateDocumentTitle(titleCandidate);
    if (titleErr) {
      setDocNameError(titleErr);
      message?.error?.(titleErr);
      return;
    }

    setIsUploading(true);
    setDocNameError(null);
    try {
      const formData = new FormData();
      formData.append('file', docFile);
      formData.append('name', titleCandidate);
      formData.append('documentType', docType);

      await api.post(`staff/${staff.id}/documents`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      message?.success?.('Document uploaded and stored securely .');
      setDocFile(null);
      setDocName('');
      setDocType('ID_PROOF');
      setDocNameError(null);
      onRefresh();
    } catch (err: unknown) {
      message?.error?.(getErrorMessage(err, 'Failed to upload staff document.'));
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteDocument = (docId: string, docTitle: string) => {
    setDocToDelete({ id: docId, name: docTitle });
  };

  const handleConfirmDeleteDocument = async () => {
    if (!docToDelete || !staff) return;

    setIsDeletingDocId(docToDelete.id);
    try {
      await api.delete(`staff/${staff.id}/documents/${docToDelete.id}`);
      message?.success?.('Document deleted successfully.');
      setDocToDelete(null);
      onRefresh();
    } catch (err: unknown) {
      message?.error?.(getErrorMessage(err, 'Failed to delete document.'));
    } finally {
      setIsDeletingDocId(null);
    }
  };

  const handleToggleStatus = async () => {
    const nextStatus: StaffStatus = isActive ? 'INACTIVE' : 'ACTIVE';
    setIsUpdatingStatus(true);
    try {
      if (saveStatus) await saveStatus(staff, nextStatus);
      else await api.patch(`staff/${staff.id}/status`, { status: nextStatus });
      message?.success?.(`Staff profile ${nextStatus === 'ACTIVE' ? 'activated' : 'deactivated'}.`);
      onStatusChange(staff, nextStatus);
    } catch (err: unknown) {
      message?.error?.(getErrorMessage(err, 'Failed to update staff status.'));
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const days = staff.workDays ?? staff.work_days;
  const documents = staff.documents ?? [];

  const documentRow = (doc: StaffDocument): ProfileRowData => ({
    label: titleCase(doc.documentType.replace(/_/g, ' ')),
    value: doc.name,
    sub: [formatBytes(doc.fileSize), doc.uploadedAt && formatDate(doc.uploadedAt)]
      .filter(Boolean)
      .join(' · '),
    extra: (
      <span className="flex shrink-0 items-center gap-1.5">
        <a
          href={doc.fileUrl || `/api/staff/${staff.id}/documents/${doc.id}/view`}
          target="_blank"
          rel="noreferrer"
          className="ui-icon-btn"
          title="View / Open Document"
          aria-label={`Open ${doc.name}`}
          onClick={(e) => {
            e.preventDefault();
            void handleViewDocument(doc);
          }}
        >
          {viewingDocId === doc.id ? (
            <Loader2 size={14} className="is-spinning" />
          ) : (
            <ExternalLink size={14} />
          )}
        </a>
        <a
          href={`/api/staff/${staff.id}/documents/${doc.id}/download`}
          download={doc.fileName || `${doc.name}.pdf`}
          className="ui-icon-btn"
          title="Download Document"
          aria-label={`Download ${doc.name}`}
          onClick={(e) => {
            e.preventDefault();
            void handleDownloadDocument(doc);
          }}
        >
          {downloadingDocId === doc.id ? (
            <Loader2 size={14} className="is-spinning" />
          ) : (
            <Download size={14} />
          )}
        </a>
        {isDeletable && (
          <button
            type="button"
            className="ui-icon-btn ui-icon-btn-danger"
            title="Delete Document"
            aria-label={`Delete ${doc.name}`}
            disabled={isDeletingDocId === doc.id}
            onClick={() => handleDeleteDocument(doc.id, doc.name)}
          >
            {isDeletingDocId === doc.id ? (
              <Loader2 size={14} className="is-spinning" />
            ) : (
              <Trash2 size={14} />
            )}
          </button>
        )}
      </span>
    ),
  });

  const uploadForm = isUpdatable && (
    <form onSubmit={handleUploadDocument} className="flex flex-col gap-3">
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: 10,
        }}
      >
        <div>
          <label
            htmlFor="staff-drawer-doc-title"
            style={{
              fontSize: 11.5,
              fontWeight: 600,
              color: '#475569',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 4,
            }}
          >
            <span>Document Title</span>
            <span style={{ fontSize: 10, fontWeight: 400, color: '#94a3b8' }}>
              Letters & numbers
            </span>
          </label>
          <input
            id="staff-drawer-doc-title"
            type="text"
            className="ui-input"
            placeholder="e.g. Nursing Council License"
            value={docName}
            onKeyDown={(e) => {
              if (
                e.key === 'Backspace' ||
                e.key === 'Tab' ||
                e.key === 'Enter' ||
                e.key === 'Delete' ||
                e.key === 'Escape' ||
                e.key.startsWith('Arrow') ||
                e.ctrlKey ||
                e.metaKey
              ) {
                return;
              }
              if (!/^[a-zA-Z0-9\s._()&/ -]$/.test(e.key)) {
                e.preventDefault();
              }
            }}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/[^a-zA-Z0-9\s._()&/ -]/g, '');
              setDocName(cleaned);
              if (docNameError) {
                setDocNameError(validateDocumentTitle(cleaned) ?? null);
              }
            }}
            onBlur={() => {
              if (docName.trim()) {
                setDocNameError(validateDocumentTitle(docName) ?? null);
              }
            }}
            style={{
              height: 34,
              fontSize: 12.5,
              borderColor: docNameError ? '#ef4444' : undefined,
              boxShadow: docNameError ? '0 0 0 2px rgba(239, 68, 68, 0.15)' : undefined,
            }}
          />
          {docNameError && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                marginTop: 4,
                color: '#dc2626',
                fontSize: 11.5,
              }}
            >
              <AlertCircle size={12} style={{ flexShrink: 0 }} />
              <span>{docNameError}</span>
            </div>
          )}
        </div>

        <div>
          <label
            htmlFor="staff-drawer-doc-type"
            style={{
              fontSize: 11.5,
              fontWeight: 600,
              color: '#475569',
              display: 'block',
              marginBottom: 4,
            }}
          >
            Category
          </label>
          <SearchableSelect
            id="staff-drawer-doc-type"
            name="docType"
            aria-label="Category"
            options={DRAWER_DOC_TYPE_OPTIONS}
            value={docType}
            onChange={(val) => setDocType(val)}
            searchable={false}
            size="sm"
            placeholder="Select category..."
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="staff-drawer-file-input"
          style={{
            fontSize: 11.5,
            fontWeight: 600,
            color: '#475569',
            display: 'block',
            marginBottom: 4,
          }}
        >
          File (PDF, PNG, JPG, DOCX)
        </label>
        <input
          id="staff-drawer-file-input"
          type="file"
          className="ui-input"
          onChange={(e) => {
            const file = e.target.files?.[0] || null;
            const sizeError = file ? getUploadSizeError(file) : null;
            if (sizeError) {
              message.error(sizeError);
              e.target.value = '';
              setDocFile(null);
              return;
            }
            setDocFile(file);
            if (file && !docName) {
              setDocName(file.name.replace(/\.[^/.]+$/, ''));
            }
          }}
          accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
          style={{ height: 34, fontSize: 12, padding: '4px 8px' }}
        />
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="submit"
          className="ui-btn ui-btn-primary"
          disabled={isUploading || !docFile}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12.5,
            height: 34,
            padding: '0 14px',
            background: 'var(--color-blue-600)',
            borderColor: 'var(--color-blue-700)',
            color: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 118, 110, 0.24)',
          }}
        >
          {isUploading ? <Loader2 size={13.5} className="is-spinning" /> : <Upload size={13.5} />}
          <span>Upload Document</span>
        </button>
      </div>
    </form>
  );

  const attention: AttentionItem[] = [];
  if (!staff.phone?.trim()) {
    attention.push({
      label: 'Phone not added',
      action: isUpdatable ? { label: 'Add phone', onClick: () => onEdit(staff) } : undefined,
    });
  }
  if (!staff.email?.trim()) {
    attention.push({
      label: 'Email not added',
      action: isUpdatable ? { label: 'Add email', onClick: () => onEdit(staff) } : undefined,
    });
  }
  if (!staff.hospitalName) {
    attention.push({
      label: 'No hospital set',
      action: isUpdatable ? { label: 'Set hospital', onClick: () => onEdit(staff) } : undefined,
    });
  }
  if (documents.length === 0) {
    attention.push({
      label: 'No documents uploaded',
      action: isUpdatable ? { label: 'Upload', section: 'documents' } : undefined,
    });
  }

  return (
    <>
      <SectionDrawer
        onClose={onClose}
        label="Staff member"
        name={staff.name}
        status={{ label: isActive ? 'Active' : 'Inactive', active: isActive }}
        facts={[
          staff.staffCode && <CopyableCode code={staff.staffCode} label="staff code" />,
          [staff.hospitalName, staff.branchName].filter(Boolean).join(' · '),
          staff.joiningDate && `Joined ${formatDate(staff.joiningDate)}`,
        ].filter(Boolean)}
        summary={{
          title: staff.name,
          lines: [
            [staff.staffCode, isActive ? 'Active' : 'Inactive'].filter(Boolean).join(' · '),
            [staff.role, staff.branchName ?? staff.hospitalName].filter(Boolean).join(' · '),
          ].filter(Boolean),
        }}
        attention={attention}
        actions={
          <>
            {isUpdatable && (
              <button type="button" className="sd-btn is-primary" onClick={() => onEdit(staff)}>
                Edit Staff
              </button>
            )}
            {isUpdatable && (
              <button
                type="button"
                className={cx('sd-btn', isActive && 'is-danger')}
                onClick={() => void handleToggleStatus()}
                disabled={isUpdatingStatus}
              >
                {isActive ? 'Deactivate' : 'Activate'}
              </button>
            )}
            {onDelete && isDeletable && (
              <button type="button" className="sd-btn is-danger" onClick={() => onDelete(staff)}>
                Delete
              </button>
            )}
          </>
        }
        sections={[
          {
            id: 'overview',
            nav: 'Overview',
            title: 'Reach out',
            icon: LayoutGrid,
            rows: [phoneRow(staff.phone), emailRow(staff.email), addressRow(staff)],
          },
          {
            id: 'work',
            nav: 'Work',
            title: 'Work details',
            icon: Briefcase,
            rows: [
              { label: 'Staff role', value: staff.role },
              ...(todayShift
                ? [{ label: "Today's shift", value: <ResolutionChip r={todayShift} /> }]
                : []),
              {
                label: 'Hospital & branch',
                value: staff.hospitalName,
                empty: 'No hospital',
                sub: staff.branchName ?? 'No specific branch',
              },
              { label: 'Work days', value: formatWorkDays(days) },
              { label: 'Joined on', value: staff.joiningDate && formatDate(staff.joiningDate) },
              ...(staff.notes ? [{ label: 'Internal notes', value: staff.notes }] : []),
            ],
          },
          {
            id: 'documents',
            nav: 'Documents',
            title: `Documents (${documents.length})`,
            icon: FileText,
            count: documents.length,
            rows: documents.map(documentRow),
            children: (
              <>
                {documents.length === 0 && <p className="m-0 mb-3">No documents uploaded yet.</p>}
                {uploadForm && (
                  <div
                    className={documents.length > 0 ? 'border-t border-slate-100 pt-3' : undefined}
                  >
                    <h4 className="m-0 mb-2 text-[12.5px] font-semibold text-slate-700">
                      Upload a document
                    </h4>
                    {uploadForm}
                  </div>
                )}
              </>
            ),
          },
          {
            id: 'record',
            nav: 'Record',
            title: 'Status & changes',
            icon: History,
            rows: [
              { label: 'Status', value: <StatusDot active={isActive} /> },
              { label: 'Added on', value: formatDate(staff.createdAt) },
              { label: 'Staff ID', value: <CopyableCode code={staff.id} label="staff ID" /> },
            ],
          },
        ]}
      />

      <style>{`
        .delete-doc-modal {
          max-width: 480px !important;
          border-radius: 14px !important;
          overflow: hidden !important;
        }
        .delete-doc-modal .ui-modal-head {
          padding: 18px 24px 16px !important;
          border-bottom: 1px solid #f1f5f9;
        }
        .delete-doc-modal .ui-modal-body {
          padding: 22px 24px !important;
          background: #ffffff;
        }
        .delete-doc-modal .ui-modal-foot {
          padding: 14px 24px !important;
          background: #f8fafc;
          border-top: 1px solid #f1f5f9;
        }
      `}</style>

      {/* Delete Document Confirmation Modal */}
      <Modal
        open={docToDelete !== null}
        onClose={isDeletingDocId !== null ? () => undefined : () => setDocToDelete(null)}
        size="sm"
        className="delete-doc-modal"
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 9,
                background: '#fef2f2',
                color: '#dc2626',
                border: '1px solid #fee2e2',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <Trash2 size={16} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>Delete Document</div>
              <div style={{ fontSize: 11.5, color: '#64748b' }}>
                Permanently remove staff credential document
              </div>
            </div>
          </div>
        }
      >
        <div
          className="ui-modal-body"
          style={{
            padding: '22px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            background: '#ffffff',
          }}
        >
          <div style={{ fontSize: 13, color: '#475569', lineHeight: 1.55 }}>
            Are you sure you want to permanently delete{' '}
            <strong style={{ color: '#0f172a' }}>"{docToDelete?.name}"</strong>? This will remove
            the file from storage and cannot be undone.
          </div>

          <div
            style={{
              padding: '10px 14px',
              borderRadius: 8,
              background: '#fef2f2',
              border: '1px solid #fee2e2',
              fontSize: 12,
              color: '#b91c1c',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>This action cannot be undone.</span>
          </div>
        </div>

        <div
          className="ui-modal-foot"
          style={{
            padding: '14px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 10,
            background: '#f8fafc',
            borderTop: '1px solid #f1f5f9',
          }}
        >
          <button
            type="button"
            className="ui-btn ui-btn-neutral"
            onClick={() => setDocToDelete(null)}
            disabled={isDeletingDocId !== null}
            style={{ height: 36, padding: '0 16px', fontSize: 12.5 }}
          >
            Cancel
          </button>
          <button
            type="button"
            className="ui-btn ui-btn-danger"
            disabled={isDeletingDocId !== null}
            onClick={handleConfirmDeleteDocument}
            style={{
              height: 36,
              padding: '0 16px',
              fontSize: 12.5,
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
            }}
          >
            {isDeletingDocId !== null ? (
              <>
                <Loader2 size={13} className="is-spinning" />
                <span>Deleting...</span>
              </>
            ) : (
              <>
                <Trash2 size={13} />
                <span>Delete Permanently</span>
              </>
            )}
          </button>
        </div>
      </Modal>
    </>
  );
}
