import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LabReportsPage from '../pages/client/LabReportsPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

/** The value a stat card shows, found by its label. */
const statValue = (summary: HTMLElement, label: string) =>
  within(within(summary).getByText(label).closest('li') as HTMLElement).getByText(/^([0-9]+|—)$/)
    .textContent;

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as any).get = vi.fn();
  (fn as any).post = vi.fn();
  (fn as any).put = vi.fn();
  (fn as any).delete = vi.fn();
  return { default: fn };
});

const response = {
  patient: { id: 'pat-1', name: 'Asha Kumar', phone: '9876543210', gender: 'FEMALE' },
  requiredTests: [
    {
      id: 'plt-1',
      prescriptionId: 'rx-1',
      patientId: 'pat-1',
      testName: 'Complete Blood Count',
      instructions: 'Fasting not required',
      prescriptionDate: '2026-12-01',
      doctorName: 'Dr. Meera',
      doctorSpecialization: 'Physician',
      status: 'Pending',
      reportsCount: 0,
      reports: [],
      createdAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'plt-2',
      prescriptionId: 'rx-1',
      patientId: 'pat-1',
      testName: 'Lipid Profile',
      instructions: null,
      prescriptionDate: '2026-12-01',
      doctorName: 'Dr. Meera',
      status: 'Uploaded',
      reportsCount: 1,
      reports: [
        {
          id: 'rep-1',
          patientId: 'pat-1',
          fileName: 'lipid.pdf',
          fileType: 'application/pdf',
          fileSize: 2048,
          reportDate: '2026-12-02',
          documentUrl: 'https://files.example.com/lipid.pdf',
          uploadedBy: 'LAB',
          uploadedById: 'lab-1',
          isExternal: false,
          testName: 'Lipid Profile',
          createdAt: '2026-12-02T10:00:00.000Z',
          updatedAt: '2026-12-02T10:00:00.000Z',
        },
      ],
      createdAt: '2026-12-01T10:00:00.000Z',
    },
  ],
};

describe('Lab client reports page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(api.get).mockResolvedValue({ data: response });
  });

  it('asks for a patient before any test is listed', () => {
    renderWithProviders(<LabReportsPage />);
    expect(screen.getByText('Search Patient by Name or Phone Number')).toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('counts the report files uploaded this month', async () => {
    // lipid.pdf was uploaded on 2 Dec 2026.
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-21T06:00:00.000Z'));
      renderWithProviders(<LabReportsPage />, {
        initialEntries: ['/client/reports?patientId=pat-1'],
      });
      await screen.findByText('Complete Blood Count');
      const summary = screen.getByRole('list', { name: 'Prescribed lab tests summary' });
      expect(statValue(summary, 'Uploaded this month')).toBe('1');
    } finally {
      vi.useRealTimers();
    }
  });

  it('lists the prescribed tests of the linked patient in the DataView', async () => {
    renderWithProviders(<LabReportsPage />, {
      initialEntries: ['/client/reports?patientId=pat-1'],
    });

    expect(await screen.findByText('Complete Blood Count')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('lab-portal/patients/pat-1/tests-and-reports');
    expect(screen.getByText('Lipid Profile')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /lipid\.pdf/ })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Upload report for Complete Blood Count' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Re-upload report for Lipid Profile' }),
    ).toBeInTheDocument();
    const summary = screen.getByRole('list', { name: 'Prescribed lab tests summary' });
    expect(within(summary).getAllByRole('listitem')).toHaveLength(6);
    // Both tests are from Dr. Meera.
    expect(statValue(summary, 'Prescribing doctors')).toBe('1');

    // The Pending Upload tab keeps only the test without a report.
    fireEvent.click(screen.getByRole('button', { name: /Pending Upload/, pressed: false }));
    await waitFor(() => expect(screen.queryByText('Lipid Profile')).not.toBeInTheDocument());
    expect(screen.getByText('Complete Blood Count')).toBeInTheDocument();
  });
});
