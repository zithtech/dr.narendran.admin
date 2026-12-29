import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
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

const john = {
  phone: '9000000001',
  email: null,
  dateOfBirth: null,
  gender: 'Male',
  bloodGroup: null,
  lastPrescribedAt: '2026-12-01T10:00:00.000Z',
};

/** The lab's patients with prescribed tests, and each patient's tests and reports. */
const serveLab = (patients: unknown[]) =>
  vi
    .mocked(api.get)
    .mockImplementation((url: string) =>
      Promise.resolve({ data: url === 'lab-portal/patients-with-tests' ? patients : response }),
    );

describe('Lab client reports page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.mocked(api.get).mockResolvedValue({ data: response });
  });

  it('asks for a patient when no lab test is prescribed for the lab', async () => {
    serveLab([]);
    renderWithProviders(<LabReportsPage />);
    expect(
      await screen.findByText(/No lab tests are prescribed for your lab yet/),
    ).toBeInTheDocument();
    expect(screen.getByText('Search Patient by Name or Phone Number')).toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalledWith(expect.stringMatching(/tests-and-reports$/));
  });

  it("opens on the lab's first patient with prescribed tests, without a search", async () => {
    serveLab([
      { ...john, id: 'pat-1', name: 'Asha', testCount: 2, pendingCount: 1 },
      { ...john, id: 'pat-2', name: 'Ravi', testCount: 1, pendingCount: 0 },
    ]);
    renderWithProviders(<LabReportsPage />);

    // The table fills with the first patient's tests.
    expect(await screen.findByText('Complete Blood Count')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('lab-portal/patients-with-tests');
    expect(api.get).toHaveBeenCalledWith('lab-portal/patients/pat-1/tests-and-reports');

    // The pickers step aside while a patient is open, so the table keeps its room.
    expect(
      screen.queryByRole('region', { name: 'Patients with prescribed tests' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Recent patients' })).not.toBeInTheDocument();

    // "Change Patient" brings them back.
    fireEvent.click(screen.getByRole('button', { name: /Change Patient/ }));
    const picks = within(
      await screen.findByRole('region', { name: 'Patients with prescribed tests' }),
    );
    expect(picks.getByRole('button', { name: /Asha/ })).toHaveTextContent('1 pending');
    expect(picks.getByRole('button', { name: /Ravi/ })).toHaveTextContent('Done');

    // Another patient is one click away.
    fireEvent.click(picks.getByRole('button', { name: /Ravi/ }));
    await waitFor(() =>
      expect(api.get).toHaveBeenCalledWith('lab-portal/patients/pat-2/tests-and-reports'),
    );
  });

  it('drops the tests of one patient as soon as another is chosen, even if theirs fail to load', async () => {
    let failRavi: (reason: Error) => void = () => undefined;
    const ravi = new Promise<never>((_resolve, reject) => {
      failRavi = reject;
    });
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === 'lab-portal/patients-with-tests') {
        return Promise.resolve({
          data: [
            { ...john, id: 'pat-1', name: 'Asha', testCount: 2, pendingCount: 1 },
            { ...john, id: 'pat-2', name: 'Ravi', testCount: 1, pendingCount: 1 },
          ],
        });
      }
      if (url === 'lab-portal/patients/search') {
        return Promise.resolve({ data: [{ ...john, id: 'pat-2', name: 'Ravi' }] });
      }
      return url.includes('pat-2') ? ravi : Promise.resolve({ data: response });
    });
    renderWithProviders(<LabReportsPage />);
    await screen.findByText('Complete Blood Count');

    // The search box stays on screen, so a patient can be changed without closing the first.
    fireEvent.change(screen.getByLabelText('Search patient'), { target: { value: 'Ravi' } });
    fireEvent.click(await screen.findByRole('button', { name: /Ravi/ }));
    const gone = () => {
      expect(screen.queryByText('Complete Blood Count')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /pload report for/ })).not.toBeInTheDocument();
    };
    gone();
    failRavi(new Error('offline'));
    expect(await screen.findByText(/Failed to fetch patient records|offline/)).toBeInTheDocument();
    gone();
  });

  it('ignores the answer for a patient left before it came', async () => {
    let answerAsha: (value: { data: unknown }) => void = () => undefined;
    const asha = new Promise<{ data: unknown }>((resolve) => {
      answerAsha = resolve;
    });
    const raviTests = {
      patient: { id: 'pat-2', name: 'Ravi', phone: '9000000001' },
      requiredTests: [{ ...response.requiredTests[0], id: 'plt-9', testName: 'Thyroid Panel' }],
    };
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === 'lab-portal/patients-with-tests') {
        return Promise.resolve({
          data: [{ ...john, id: 'pat-2', name: 'Ravi', testCount: 1, pendingCount: 1 }],
        });
      }
      return url.includes('pat-2') ? Promise.resolve({ data: raviTests }) : asha;
    });
    renderWithProviders(<LabReportsPage />, {
      initialEntries: ['/client/reports?patientId=pat-1'],
    });
    fireEvent.click(await screen.findByRole('button', { name: /Ravi/ }));
    expect(await screen.findByText('Thyroid Panel')).toBeInTheDocument();
    await act(async () => {
      answerAsha({ data: response });
      await asha;
    });
    expect(screen.getByText('Thyroid Panel')).toBeInTheDocument();
    expect(screen.queryByText('Complete Blood Count')).not.toBeInTheDocument();
  });

  it('keeps the patient of the link instead of opening the first one', async () => {
    serveLab([{ ...john, id: 'pat-9', name: 'Other', testCount: 1, pendingCount: 1 }]);
    renderWithProviders(<LabReportsPage />, {
      initialEntries: ['/client/reports?patientId=pat-1'],
    });
    await screen.findByText('Complete Blood Count');
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('lab-portal/patients-with-tests'));
    expect(api.get).not.toHaveBeenCalledWith('lab-portal/patients/pat-9/tests-and-reports');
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

  it('offers a card view next to the list, with the upload on each card', async () => {
    renderWithProviders(<LabReportsPage />, {
      initialEntries: ['/client/reports?patientId=pat-1'],
    });
    await screen.findByText('Complete Blood Count');
    fireEvent.click(screen.getByRole('button', { name: 'Cards' }));

    const pending = await screen.findByTestId('lab-report-card-plt-1');
    expect(within(pending).getByText('Fasting not required')).toBeInTheDocument();
    expect(within(pending).getByText('Not yet uploaded')).toBeInTheDocument();
    expect(
      within(pending).getByRole('button', { name: 'Upload report for Complete Blood Count' }),
    ).toBeInTheDocument();
    const uploaded = screen.getByTestId('lab-report-card-plt-2');
    expect(within(uploaded).getByText('lipid.pdf')).toBeInTheDocument();

    // The figure cards still filter the cards.
    fireEvent.click(screen.getByRole('button', { name: 'Show pending upload' }));
    await waitFor(() => expect(screen.queryByTestId('lab-report-card-plt-2')).toBeNull());

    fireEvent.click(within(pending).getByRole('button', { name: 'View Complete Blood Count' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('filters by report files, this month and doctor from the other figure cards', async () => {
    const [cbc, lipid] = response.requiredTests as Record<string, unknown>[];
    const olderReport = {
      ...(lipid?.reports as Record<string, unknown>[])[0],
      id: 'rep-2',
      fileName: 'thyroid.pdf',
      testName: 'Thyroid Panel',
      createdAt: '2026-10-05T10:00:00.000Z',
    };
    const tests = [
      cbc,
      lipid,
      {
        ...lipid,
        id: 'plt-3',
        testName: 'Thyroid Panel',
        doctorName: 'Dr. Arun',
        reports: [olderReport],
      },
    ];
    vi.mocked(api.get).mockResolvedValue({ data: { ...response, requiredTests: tests } });
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-21T06:00:00.000Z'));
      renderWithProviders(<LabReportsPage />, {
        initialEntries: ['/client/reports?patientId=pat-1'],
      });
      await screen.findByText('Thyroid Panel');
      const shown = (name: string) => screen.queryByText(name) !== null;

      // Report files: the tests with a file, so not the pending blood count.
      fireEvent.click(screen.getByRole('button', { name: 'Show report files' }));
      await waitFor(() => expect(shown('Complete Blood Count')).toBe(false));
      expect(shown('Lipid Profile')).toBe(true);
      expect(shown('Thyroid Panel')).toBe(true);
      expect(screen.getByRole('button', { name: /With Report Files/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      );

      // Uploaded this month: the thyroid file is from October.
      fireEvent.click(screen.getByRole('button', { name: 'Show uploaded this month' }));
      await waitFor(() => expect(shown('Thyroid Panel')).toBe(false));
      expect(shown('Lipid Profile')).toBe(true);

      // Prescribing doctors: every test, under a heading per doctor.
      fireEvent.click(screen.getByRole('button', { name: 'Show prescribing doctors' }));
      const arun = await screen.findByRole('button', { name: 'Hide 1 row of Dr. Arun' });
      expect(screen.getByRole('button', { name: 'Hide 2 rows of Dr. Meera' })).toBeInTheDocument();
      expect(shown('Complete Blood Count')).toBe(true);
      fireEvent.click(arun);
      await waitFor(() => expect(shown('Thyroid Panel')).toBe(false));

      // Back to all tests, without the headings.
      fireEvent.click(screen.getByRole('button', { name: 'Show prescribed tests' }));
      await waitFor(() => expect(shown('Thyroid Panel')).toBe(true));
      expect(screen.queryByRole('button', { name: /rows? of Dr\./ })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
