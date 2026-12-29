import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EditMedicalRecordModal } from '../features/medical_records/components/EditMedicalRecordModal';
import { medicalRecordsApi } from '../features/medical_records/services/medicalRecordsApi';
import type { MedicalRecord } from '../features/medical_records/types/medicalRecords';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../features/medical_records/services/medicalRecordsApi', () => ({
  medicalRecordsApi: { updateMedicalRecord: vi.fn() },
}));

const update = vi.mocked(medicalRecordsApi.updateMedicalRecord);
const record = {
  id: 'r1',
  patientName: 'Asha',
  fileName: 'scan.pdf',
  testName: 'scan',
  reportDate: '2026-12-15T00:00:00.000Z',
  notes: null,
} as MedicalRecord;

describe('Edit medical record', () => {
  const onClose = vi.fn();
  const onSuccess = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    renderWithProviders(
      <EditMedicalRecordModal record={record} open onClose={onClose} onSuccess={onSuccess} />,
    );
  });

  it('needs a name, then saves the trimmed values', async () => {
    update.mockResolvedValue(record);
    const name = screen.getByLabelText(/^Test \/ document name/);
    expect(name).toHaveValue('scan');
    fireEvent.change(name, { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(screen.getByRole('alert')).toHaveTextContent('name is required');
    expect(name).toHaveFocus();
    expect(update).not.toHaveBeenCalled();

    fireEvent.change(name, { target: { value: ' CT scan ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith(
      'r1',
      { testName: 'CT scan', reportDate: '2026-12-15', notes: '' },
      undefined,
    );
    expect(onSuccess).toHaveBeenCalledWith(record);
  });

  it('stays open with the reason when saving fails', async () => {
    update.mockRejectedValue(new Error('Server is down'));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Server is down');
    expect(onClose).not.toHaveBeenCalled();
  });
});
