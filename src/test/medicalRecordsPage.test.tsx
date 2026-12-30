import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import MedicalRecordsPage from '../features/medical_records/pages/MedicalRecordsPage';
import { medicalRecordsApi } from '../features/medical_records/services/medicalRecordsApi';
import type { MedicalRecord } from '../features/medical_records/types/medicalRecords';

vi.mock('../features/medical_records/services/medicalRecordsApi', () => ({
  medicalRecordsApi: {
    getMedicalRecords: vi.fn(),
    getPatientDossier: vi.fn(),
    getAllPatients: vi.fn(),
    deleteMedicalRecord: vi.fn(),
    getCounts: vi.fn(),
  },
}));
vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canUpdate: () => true,
    canDelete: () => true,
  }),
}));

const record: MedicalRecord = {
  id: 'r1',
  prescriptionLabTestId: null,
  patientId: 'p1',
  patientName: 'Demo Patient',
  patientPhone: '9000010',
  patientEmail: null,
  fileName: 'cbc.pdf',
  fileType: 'application/pdf',
  fileSize: 2048,
  reportDate: '2026-12-01',
  documentUrl: '/uploads/cbc.pdf',
  storageKey: null,
  notes: null,
  uploadedBy: 'ADMIN',
  uploadedById: 'a1',
  uploaderName: 'Demo Admin',
  isExternal: true,
  testName: 'Blood count',
  prescriptionId: null,
  prescriptionDate: null,
  doctorName: 'Dr. Demo',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const list = vi.mocked(medicalRecordsApi.getMedicalRecords);
/** Requests for the list itself; the one-row requests are the counts. */
const listCalls = () => list.mock.calls.map(([p]) => p).filter((p) => p?.limit !== 1);

const renderPage = (path: string) =>
  render(
    <AntApp>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/medical-records" element={<MedicalRecordsPage />} />
          <Route path="/medical-records/:patientId" element={<MedicalRecordsPage />} />
        </Routes>
      </MemoryRouter>
    </AntApp>,
  );

describe('MedicalRecordsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    list.mockImplementation((p = {}) =>
      Promise.resolve({
        records: [record],
        pagination: {
          page: 1,
          limit: p.limit ?? 10,
          total: p.type ? 30 : p.uploadedBy ? 10 : 40,
          totalPages: 2,
        },
      }),
    );
    vi.mocked(medicalRecordsApi.getAllPatients).mockResolvedValue([]);
    // An older backend: the figures are counted one by one.
    vi.mocked(medicalRecordsApi.getCounts).mockRejectedValue(new Error('Not found'));
    vi.mocked(medicalRecordsApi.deleteMedicalRecord).mockResolvedValue({
      success: true,
      message: '',
    });
    vi.mocked(medicalRecordsApi.getPatientDossier).mockResolvedValue({
      patient: {
        id: 'p1',
        name: 'Demo Patient',
        phone: null,
        email: null,
        dateOfBirth: null,
        gender: null,
        bloodGroup: null,
        address: null,
        profileImageUrl: null,
      },
      pendingPrescribedTests: [],
      records: [record],
    });
  });

  it('shows the summary cards and keeps the search while a dossier is open', async () => {
    renderPage('/medical-records');
    const summary = await screen.findByRole('list', { name: 'Medical records summary' });
    await waitFor(() => {
      expect(summary).toHaveTextContent('Total records40');
    });
    expect(summary).toHaveTextContent('External records1025% of records');
    expect(within(summary).getByText('10 admin · 10 doctor · 10 lab')).toBeInTheDocument();

    const search = screen.getByPlaceholderText('Search record, file, patient…');
    fireEvent.change(search, { target: { value: 'blood' } });
    await waitFor(() => {
      expect(listCalls().at(-1)).toMatchObject({ search: 'blood', page: 1 });
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Demo Patient' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Back to Medical Records' }));
    expect(screen.getByPlaceholderText('Search record, file, patient…')).toHaveValue('blood');
  });

  it('opens the dossier straight from a patient link, without loading the list', async () => {
    renderPage('/medical-records/p1');
    expect(
      await screen.findByRole('button', { name: 'Back to Medical Records' }),
    ).toBeInTheDocument();
    expect(medicalRecordsApi.getPatientDossier).toHaveBeenCalledWith('p1');
    expect(list).not.toHaveBeenCalled();
  });

  it('filters the patient’s records and lists their prescribed tests', async () => {
    const dossier = await medicalRecordsApi.getPatientDossier('p1');
    vi.mocked(medicalRecordsApi.getPatientDossier).mockResolvedValue({
      ...dossier,
      records: [record, { ...record, id: 'r2', testName: 'Chest X-ray', isExternal: false }],
      pendingPrescribedTests: [
        {
          id: 't1',
          prescriptionId: 'rx1',
          patientId: 'p1',
          labTestId: null,
          testName: 'Liver function',
          instructions: null,
          prescriptionDate: '2026-12-02',
          doctorName: 'Dr. Demo',
          doctorSpecialization: null,
          status: 'Pending',
          reportsCount: 0,
          createdAt: '2026-12-02T00:00:00Z',
        },
      ],
    });
    renderPage('/medical-records?patientId=p1');
    const summary = await screen.findByRole('list', { name: 'Patient records summary' });
    await waitFor(() => {
      expect(summary).toHaveTextContent('Total records2');
    });
    expect(summary).toHaveTextContent('Awaiting a report1');

    fireEvent.change(screen.getByPlaceholderText('Search record or file…'), {
      target: { value: 'chest' },
    });
    await waitFor(() => {
      expect(screen.queryByText('Blood count')).not.toBeInTheDocument();
    });
    expect(screen.getAllByText('Chest X-ray').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /^Prescribed Tests/ }));
    expect(
      screen.getByRole('button', { name: 'Upload report for Liver function' }),
    ).toBeInTheDocument();
  });

  it('deletes a record only after confirming, then reloads the list', async () => {
    renderPage('/medical-records');
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Blood count' }));
    expect(medicalRecordsApi.deleteMedicalRecord).not.toHaveBeenCalled();
    const before = listCalls().length;
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Record' }));
    await waitFor(() => {
      expect(medicalRecordsApi.deleteMedicalRecord).toHaveBeenCalledWith(
        'r1',
        expect.objectContaining({ with: 'list', page: 1 }),
      );
    });
    await waitFor(() => {
      expect(listCalls().length).toBe(before + 1);
    });
  });

  // BUG-0289: a save sends only its own request; its answer brings the page and figures.
  describe('saves without loading again', () => {
    const counts = {
      total: 39,
      prescribed: 29,
      admin: 9,
      doctor: 10,
      lab: 10,
      patient: 10,
      month: 3,
      lastMonth: 2,
    };
    beforeEach(() => {
      vi.mocked(medicalRecordsApi.getCounts).mockResolvedValue({ ...counts, total: 40 });
    });

    it('loads every figure in one request', async () => {
      renderPage('/medical-records');
      const summary = await screen.findByRole('list', { name: 'Medical records summary' });
      await waitFor(() => expect(summary).toHaveTextContent('Total records40'));
      expect(medicalRecordsApi.getCounts).toHaveBeenCalledTimes(1);
      // Only the list itself: no one-row requests for the figures.
      expect(list.mock.calls.length).toBe(listCalls().length);
    });

    it('a delete shows the page and figures from its answer', async () => {
      vi.mocked(medicalRecordsApi.deleteMedicalRecord).mockResolvedValue({
        success: true,
        message: '',
        list: {
          records: [{ ...record, id: 'r9', testName: 'Thyroid panel' }],
          pagination: { page: 1, limit: 10, total: 39, totalPages: 4 },
        },
        counts,
      });
      renderPage('/medical-records');
      const summary = await screen.findByRole('list', { name: 'Medical records summary' });
      await waitFor(() => expect(summary).toHaveTextContent('Total records40'));
      fireEvent.click(await screen.findByRole('button', { name: 'Delete Blood count' }));
      const before = list.mock.calls.length;
      fireEvent.click(await screen.findByRole('button', { name: 'Delete Record' }));
      expect((await screen.findAllByText('Thyroid panel')).length).toBeGreaterThan(0);
      await waitFor(() => expect(summary).toHaveTextContent('Total records39'));
      expect(list.mock.calls.length).toBe(before);
      expect(medicalRecordsApi.getCounts).toHaveBeenCalledTimes(1);
      expect(vi.mocked(medicalRecordsApi.deleteMedicalRecord).mock.calls[0]![1]).toMatchObject({
        with: 'list',
        page: 1,
        limit: 25,
        monthFrom: expect.stringMatching(/^\d{4}-\d{2}-01$/),
      });
    });
  });
});
