import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PatientDetailPage from '../pages/PatientDetailPage';
import { splitVisits } from '../pages/PatientOverview';
import { PatientTabs } from '../pages/PatientTabs';
import api from '../utils/api';

vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    hasRole: () => true,
    refreshPermissions: async () => {},
  }),
}));

vi.mock('../utils/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('../features/prescriptions/api/prescriptionsApi', () => ({
  prescriptionsApi: {
    getByPatient: vi.fn().mockResolvedValue([
      {
        id: 'rx-1',
        diagnosis: 'Hypertension Stage 1',
        prescription_date: '2026-05-10',
        status: 'active',
        doctor: { name: 'Dr. Narendran' },
        medicines: [{ name: 'Amlodipine 5mg' }],
      },
    ]),
    downloadPdf: vi.fn().mockResolvedValue(undefined),
  },
}));

const mockPatient = {
  id: 'pat-100',
  name: 'Kavitha Ramachandran',
  phone: '+91 98401 23456',
  email: 'kavitha.r@example.com',
  date_of_birth: '1988-04-12',
  gender: 'FEMALE',
  blood_group: 'B+',
  marital_status: 'MARRIED',
  height_cm: 162,
  weight_kg: 58,
  status: 'ACTIVE',
  hospital_id: 'hosp-1',
  hospital_name: 'Apollo Speciality Hospital',
  branch_id: 'br-1',
  branch_name: 'Greams Road Branch',
  address_line_1: '14 Gandhi Road',
  city: 'Chennai',
  state: 'Tamil Nadu',
  pincode: '600028',
  emergency_contacts: [
    {
      name: 'Ramachandran',
      phone: '+91 98401 99999',
      relation: 'Spouse',
    },
  ],
  created_at: '2026-01-10T09:00:00Z',
  updated_at: '2026-04-15T10:00:00Z',
};

describe('PatientDetailPage View', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (api.get as any).mockImplementation((url: string) => {
      if (url.startsWith('patients/pat-100')) {
        return Promise.resolve({ data: mockPatient });
      }
      if (url === 'appointments') {
        return Promise.resolve({
          data: [
            {
              id: 'appt-1',
              // Field names as the backend really sends them.
              scheduledStart: '2026-06-01T10:00:00Z',
              doctorName: 'Dr. Narendran',
              status: 'COMPLETED',
              purpose: 'Routine Follow-up',
            },
          ],
        });
      }
      if (url === 'medical-records') {
        return Promise.resolve({
          data: [
            {
              id: 'rec-1',
              title: 'Lipid Profile Report',
              record_type: 'LAB_REPORT',
              created_at: '2026-05-12T11:00:00Z',
            },
          ],
        });
      }
      if (url.includes('patient-timelines')) {
        return Promise.resolve({
          data: {
            data: {
              patient: { id: 'pat-100', name: 'Kavitha Ramachandran' },
              summary: { primary_condition: 'Hypertension', active_medications: ['Amlodipine'] },
              timeline: [
                {
                  id: 'evt-1',
                  type: 'CONSULTATION',
                  occurred_at: '2026-06-01T10:00:00Z',
                  title: 'Patient Profile Registered',
                  summary: 'Patient registered at Apollo Hospital.',
                },
              ],
              pagination: { page: 1, limit: 20, total: 1, has_next: false },
            },
          },
        });
      }
      return Promise.resolve({ data: [] });
    });
  });

  const renderComponent = (patientId = 'pat-100') => {
    return render(
      <MemoryRouter initialEntries={[`/patients/${patientId}`]}>
        <Routes>
          <Route path="/patients/:patientId" element={<PatientDetailPage />} />
        </Routes>
      </MemoryRouter>
    );
  };

  it('renders who the patient is, the clinical vitals and the contact details', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Kavitha Ramachandran' })).toBeInTheDocument();
    });

    // Verified Patient Badge & status
    expect(screen.getByText('Verified Patient Record')).toBeInTheDocument();
    expect(screen.getByText('Active Patient')).toBeInTheDocument();
    expect(screen.getAllByText('B+').length).toBeGreaterThanOrEqual(1);

    // Clinical Profile & Vitals section
    expect(screen.getByText('Clinical Profile & Vitals')).toBeInTheDocument();
    expect(screen.getAllByText('Female').length).toBeGreaterThan(0);
    expect(screen.getByText('162 cm · 58 kg')).toBeInTheDocument();

    // Direct contacts
    expect(screen.getByText('Support')).toBeInTheDocument();
    expect(screen.getByText('kavitha.r@example.com')).toBeInTheDocument();
    expect(screen.getByText('Call Me')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+91 98401 23456' })).toBeInTheDocument();

    // Action buttons
    expect(screen.getAllByRole('button', { name: /edit patient/i }).length).toBeGreaterThan(0);
  });

  it('renders the tabs and switches between them', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Kavitha Ramachandran' })).toBeInTheDocument();
    });

    // Overview Tab
    expect(screen.getByText('Hospital & Facility Assignment')).toBeInTheDocument();
    expect(screen.getByText('Apollo Speciality Hospital')).toBeInTheDocument();

    const tabs = within(screen.getByRole('navigation', { name: 'Patient record sections' }));

    // Switch to Prescriptions Tab
    fireEvent.click(tabs.getByRole('button', { name: /prescriptions/i }));
    await waitFor(() => {
      expect(screen.getByText('Hypertension Stage 1')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /new prescription/i })).toBeInTheDocument();
    });

    // Switch to Appointments Tab
    fireEvent.click(tabs.getByRole('button', { name: /appointments/i }));
    await waitFor(() => {
      expect(screen.getByText('Routine Follow-up')).toBeInTheDocument();
    });

    // Switch to Medical Documents Tab
    fireEvent.click(tabs.getByRole('button', { name: /medical documents/i }));
    await waitFor(() => {
      expect(screen.getByText('Lipid Profile Report')).toBeInTheDocument();
    });

    // Switch to Timeline History Tab
    fireEvent.click(tabs.getByRole('button', { name: /timeline history/i }));
    await waitFor(() => {
      expect(screen.getByText('Clinical Timeline & History')).toBeInTheDocument();
      expect(screen.getByText('Patient Profile Registered')).toBeInTheDocument();
    });
  });

  it('summarises the record on Overview and opens the matching tab from a tile', async () => {
    renderComponent();

    // The appointment's date reaches both the tile and the Appointments tab.
    const tile = await screen.findByRole('button', { name: /last appointment.*2026.*with dr\. narendran/i });
    fireEvent.click(tile);
    const visit = (await screen.findByText('Routine Follow-up')).closest('li');
    expect(visit).toHaveTextContent(/2026.*with dr\. narendran/i);
    fireEvent.click(screen.getByRole('button', { name: 'Overview' }));

    // Newest activity, and what is still missing from the record (only the occupation).
    expect(await screen.findByText('Patient Profile Registered')).toBeInTheDocument();
    expect(screen.getByText('1 field missing')).toBeInTheDocument();
    expect(screen.getByText('Missing: Occupation')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Profile completeness' })).toHaveAttribute(
      'aria-valuetext',
      '10 of 11 details added',
    );

    // The address can be copied.
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await screen.findByText('Copied')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith('14 Gandhi Road, Chennai, Tamil Nadu, 600028');
    vi.unstubAllGlobals();

    fireEvent.click(screen.getByRole('button', { name: /^prescriptions.*latest/i }));
    expect(await screen.findByText('Hypertension Stage 1')).toBeInTheDocument();
  });
});

describe('PatientTabs', () => {
  const tabs = [
    { key: 'a', label: 'First' },
    { key: 'b', label: 'Second', count: 2 },
  ];
  const sizes = (rowWidth: number, barWidth: number) => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(rowWidth);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(barWidth);
  };
  afterEach(() => vi.restoreAllMocks());

  it('has no arrows while every tab fits', () => {
    sizes(500, 500);
    render(<PatientTabs tabs={tabs} active="a" onSelect={() => {}} />);
    expect(screen.queryByRole('button', { name: /scroll tabs/i })).not.toBeInTheDocument();
  });

  it('scrolls with the arrows, each disabled at its own end', () => {
    sizes(900, 500);
    render(<PatientTabs tabs={tabs} active="a" onSelect={() => {}} />);
    const left = screen.getByRole('button', { name: 'Scroll tabs left' });
    const right = screen.getByRole('button', { name: 'Scroll tabs right' });
    const row = screen.getByRole('button', { name: 'First' }).parentElement!;
    row.scrollLeft = 0;
    fireEvent.scroll(row);
    expect(left).toBeDisabled();

    fireEvent.click(right);
    expect(row.scrollLeft).toBe(300);
    row.scrollLeft = 400;
    fireEvent.scroll(row);
    expect(right).toBeDisabled();
    expect(left).toBeEnabled();
  });
});

describe('splitVisits', () => {
  const now = new Date('2026-06-10T00:00:00Z').getTime();
  const visit = (scheduled_start: string, status = 'SCHEDULED') => ({ scheduled_start, status });

  it('picks the soonest future visit and the latest past one, ignoring cancelled', () => {
    const { next, last } = splitVisits(
      [
        visit('2026-08-01T10:00:00Z'),
        visit('2026-06-12T10:00:00Z', 'CANCELLED'),
        visit('2026-07-01T10:00:00Z'),
        visit('2026-01-01T10:00:00Z', 'COMPLETED'),
        visit('2026-05-01T10:00:00Z', 'COMPLETED'),
      ],
      now,
    );
    expect(next?.scheduled_start).toBe('2026-07-01T10:00:00Z');
    expect(last?.scheduled_start).toBe('2026-05-01T10:00:00Z');
  });

  it('has neither when nothing is booked', () => {
    expect(splitVisits([], now)).toEqual({ next: undefined, last: undefined });
  });
});
