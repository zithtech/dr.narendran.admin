import { App } from 'antd';
import { CalendarDays, FilePenLine, FileText, Loader2, StickyNote, TestTube } from 'lucide-react';
import React, { useId, useRef, useState } from 'react';

import {
  FormDrawerField,
  FormDrawerSection,
  FormDrawerTitle,
} from '../../../components/ui/FormDrawerParts';
import { Modal } from '../../../components/ui/Modal';
import { Alert } from '../../../components/ui/primitives';
import { getErrorMessage } from '../../../utils/errors';
import { medicalRecordsApi } from '../services/medicalRecordsApi';
import type { MedicalRecord, RecordListChange, RecordListParams } from '../types/medicalRecords';

interface EditMedicalRecordModalProps {
  /** Kept for the callers: every form drawer is teal. */
  teal?: boolean;
  record: MedicalRecord | null;
  open: boolean;
  onClose: () => void;
  onSuccess: (updated: MedicalRecord & RecordListChange) => void;
  /** Sent with the save, so its answer brings the list's page and figures. */
  listParams?: RecordListParams | undefined;
}

/** Mounted afresh each time it opens, so the fields always start from the record. */
export const EditMedicalRecordModal: React.FC<EditMedicalRecordModalProps> = ({
  record,
  open,
  onClose,
  onSuccess,
  listParams,
}) =>
  open && record ? (
    <EditMedicalRecordDrawer
      key={record.id}
      record={record}
      onClose={onClose}
      onSuccess={onSuccess}
      listParams={listParams}
    />
  ) : null;

function EditMedicalRecordDrawer({
  record,
  onClose,
  onSuccess,
  listParams,
}: {
  record: MedicalRecord;
  onClose: () => void;
  onSuccess: (updated: MedicalRecord & RecordListChange) => void;
  listParams?: RecordListParams | undefined;
}) {
  const { message } = App.useApp();
  const uid = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const [testName, setTestName] = useState(record.testName || '');
  const [reportDate, setReportDate] = useState(
    () => (record.reportDate || new Date().toISOString()).split('T')[0] ?? '',
  );
  const [notes, setNotes] = useState(record.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Field errors show after the first try to save, then follow what is typed. */
  const [showErrors, setShowErrors] = useState(false);

  const nameError =
    showErrors && !testName.trim() ? 'Test / document name is required.' : undefined;
  const dateError = showErrors && !reportDate ? 'Report date is required.' : undefined;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testName.trim() || !reportDate) {
      setShowErrors(true);
      (testName.trim() ? dateRef : nameRef).current?.focus();
      return;
    }
    try {
      setSaving(true);
      setError(null);
      const updated = await medicalRecordsApi.updateMedicalRecord(
        record.id,
        { testName: testName.trim(), reportDate, notes: notes.trim() },
        listParams,
      );
      void message.success('Medical record updated successfully');
      onSuccess(updated);
      onClose();
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to update medical record'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={saving ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      className="ui-form-drawer"
      title={
        <FormDrawerTitle
          icon={<FilePenLine size={19} />}
          title="Edit Medical Record"
          subtitle={`${record.patientName} · update the name, date and notes`}
        />
      }
    >
      <form
        noValidate
        className="ui-modal-form"
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
      >
        <div className="ui-modal-body">
          {error && <Alert>{error}</Alert>}

          <FormDrawerSection icon={<FileText size={13} />} title="Document information">
            <div className="ui-form-file">
              <FileText size={14} aria-hidden="true" />
              <span>Attached file</span>
              <strong title={record.fileName}>{record.fileName}</strong>
            </div>
            <div className="ui-form-grid">
              <FormDrawerField
                label="Test / document name"
                htmlFor={`${uid}-name`}
                required
                icon={<TestTube size={15} />}
                error={nameError}
              >
                <input
                  ref={nameRef}
                  id={`${uid}-name`}
                  type="text"
                  className="ui-input"
                  aria-required="true"
                  aria-invalid={Boolean(nameError)}
                  aria-describedby={nameError && `${uid}-name-note`}
                  placeholder="e.g. Complete Blood Count (CBC)"
                  value={testName}
                  onChange={(e) => setTestName(e.target.value)}
                  maxLength={255}
                />
              </FormDrawerField>
              <FormDrawerField
                label="Clinical / report date"
                htmlFor={`${uid}-date`}
                required
                icon={<CalendarDays size={15} />}
                hint="When the test or examination was done."
                error={dateError}
              >
                <input
                  ref={dateRef}
                  id={`${uid}-date`}
                  type="date"
                  className="ui-input"
                  aria-required="true"
                  aria-invalid={Boolean(dateError)}
                  aria-describedby={`${uid}-date-note`}
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                />
              </FormDrawerField>
            </div>
          </FormDrawerSection>

          <FormDrawerSection icon={<StickyNote size={13} />} title="Clinical notes">
            <FormDrawerField
              label="Notes / observations"
              htmlFor={`${uid}-notes`}
              icon={<StickyNote size={15} />}
              hint="Doctor remarks, abnormal findings or administrative observations."
            >
              <textarea
                id={`${uid}-notes`}
                rows={4}
                className="ui-textarea"
                aria-describedby={`${uid}-notes-note`}
                placeholder="Enter clinical notes or remarks…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </FormDrawerField>
          </FormDrawerSection>
        </div>

        <div className="ui-modal-foot">
          <span className="ui-form-foot-note">Fields marked * are required.</span>
          <div className="ui-form-foot-actions">
            <button
              type="button"
              className="ui-btn ui-btn-subtle"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="ui-btn ui-btn-primary" disabled={saving}>
              {saving && <Loader2 size={14} className="is-spinning" aria-hidden="true" />}
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
