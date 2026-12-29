import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UploadMedicalRecordModal } from '../features/medical_records/components/UploadMedicalRecordModal';
import { medicalRecordsApi } from '../features/medical_records/services/medicalRecordsApi';
import type {
  MedicalRecord,
  PatientDossier,
  PrescribedPendingTest,
} from '../features/medical_records/types/medicalRecords';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../features/medical_records/services/medicalRecordsApi', () => ({
  medicalRecordsApi: {
    getAllPatients: vi.fn(),
    searchPatients: vi.fn(),
    getPatientDossier: vi.fn(),
    uploadMedicalRecord: vi.fn(),
  },
}));

const upload = vi.mocked(medicalRecordsApi.uploadMedicalRecord);
const test1 = {
  id: 't1',
  testName: 'Liver function',
  status: 'Pending',
  doctorName: 'Dr. Demo',
} as PrescribedPendingTest;
const pdf = new File(['x'], 'report.pdf', { type: 'application/pdf' });

const chooseFile = (file: File) => {
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
};
const save = (name = 'Upload record') => {
  fireEvent.click(screen.getByRole('button', { name }));
};

describe('Upload medical record', () => {
  const onClose = vi.fn();
  const onSuccess = vi.fn();
  const open = (props: Partial<Parameters<typeof UploadMedicalRecordModal>[0]> = {}) =>
    renderWithProviders(
      <UploadMedicalRecordModal open onClose={onClose} onSuccess={onSuccess} {...props} />,
    );

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(medicalRecordsApi.getAllPatients).mockResolvedValue([{ id: 'p1', name: 'Asha' }]);
    vi.mocked(medicalRecordsApi.searchPatients).mockResolvedValue([]);
    vi.mocked(medicalRecordsApi.getPatientDossier).mockResolvedValue({
      pendingPrescribedTests: [test1],
    } as PatientDossier);
    upload.mockResolvedValue({ testName: 'Done' } as MedicalRecord);
  });

  it('says what is missing, then uploads a prescribed test report', async () => {
    open();
    save();
    expect(screen.getAllByRole('alert')).toHaveLength(3);
    expect(upload).not.toHaveBeenCalled();

    await waitFor(() => {
      fireEvent.change(screen.getByRole('combobox', { name: 'Patient' }), {
        target: { value: 'p1' },
      });
      expect(medicalRecordsApi.getPatientDossier).toHaveBeenCalledWith('p1');
    });
    fireEvent.click(screen.getByRole('button', { name: /^Prescribed lab test/ }));
    await waitFor(() => {
      fireEvent.change(screen.getByRole('combobox', { name: 'Prescribed test' }), {
        target: { value: 't1' },
      });
      expect(screen.getByLabelText(/^Record \/ test name/)).toHaveValue('Liver function');
    });

    chooseFile(new File(['x'], 'notes.txt', { type: 'text/plain' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a PDF, PNG or JPG file.');
    chooseFile(pdf);
    save();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(upload).toHaveBeenCalledWith(
      expect.objectContaining({
        file: pdf,
        patientId: 'p1',
        testName: 'Liver function',
        prescriptionLabTestId: 't1',
        isExternal: false,
        allowDuplicate: false,
      }),
      undefined,
    );
  });

  it('asks before uploading a duplicate', async () => {
    upload.mockRejectedValueOnce({
      response: { status: 409, data: { error: 'Same file already uploaded.' } },
    });
    open({ defaultPatient: { id: 'p1', name: 'Asha' }, defaultPrescribedTest: test1 });
    chooseFile(pdf);
    save();
    expect(await screen.findByText('Same file already uploaded.')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox'));
    save('Upload anyway');
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(upload.mock.calls[1]?.[0]).toMatchObject({ allowDuplicate: true });
  });
});
