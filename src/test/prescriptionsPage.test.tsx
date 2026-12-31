import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Prescription } from '../features/prescriptions/api/prescriptionsApi';
import { followUpDue, prescriptionStats } from '../features/prescriptions/lib/prescriptionStats';
import PrescriptionsPage from '../features/prescriptions/pages/PrescriptionsPage';
import api from '../utils/api';
import { figures, withPaging } from './paged';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock('../features/prescriptions/pages/PrescriptionTemplatesPage', () => ({
  PrescriptionTemplatesPage: () => <div>Template builder</div>,
}));

const rx = (id: string, more: Partial<Prescription>): Prescription => ({
  id,
  prescription_number: `RX-${id}`,
  patient_name: `Patient ${id}`,
  patient_phone: '9876543210',
  prescription_date: '2026-12-02',
  created_at: '2026-12-02T05:00:00.000Z',
  status: 'active',
  diagnosis: 'Hypertension',
  doctor: { id: 'd1', name: 'Dr. Asha Menon', specialization: 'Oncology' },
  medicines_count: 2,
  medicines: [{ medicine_name: 'Amlodipine' }, { medicine_name: 'Ondansetron' }],
  ...more,
});
const list = [
  rx('1', {}),
  rx('2', { status: 'completed', patient_name: 'Kavitha Raj', medicines: [], medicines_count: 1 }),
  rx('3', { status: 'cancelled', patient_name: 'Suresh Kumar' }),
];

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(api.get).mockImplementation(
    withPaging(() => Promise.resolve({ data: { data: list } }), PAGED),
  );
});

const PAGED = {
  prescriptions: {
    stats: { medicines: 5 },
    tabs: Object.fromEntries(
      ['active', 'completed', 'expired', 'cancelled'].map((status) => [
        status,
        (p: Prescription) => p.status === status,
      ]),
    ),
  },
};
const openPage = (path = '/prescriptions') => {
  renderWithProviders(<PrescriptionsPage />, { initialEntries: [path] });
};
const stat = (label: string) =>
  within(screen.getByRole('list', { name: 'Prescriptions summary' }))
    .getByText(label)
    .closest('li')!;

describe('Prescriptions page', () => {
  it('asks the server for the page, the search and the status', async () => {
    const all = Array.from({ length: 230 }, (_, i) => rx(String(i + 1), {}));
    vi.mocked(api.get).mockImplementation(
      withPaging(() => Promise.resolve({ data: { data: all } }), PAGED),
    );
    openPage();
    await waitFor(() => expect(stat('Prescriptions')).toHaveTextContent('230'));
    expect(api.get).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByPlaceholderText(/^Search/), { target: { value: 'Patient 230' } });
    expect(await screen.findByText('Patient 230')).toBeInTheDocument();
    expect(api.get).toHaveBeenLastCalledWith('prescriptions', {
      params: expect.objectContaining({ paged: 'true', page: 1, search: 'Patient 230' }),
    });
    fireEvent.click(within(stat('Active')).getByRole('button'));
    await waitFor(() =>
      expect(api.get).toHaveBeenLastCalledWith('prescriptions', {
        params: expect.objectContaining({ tab: 'active' }),
      }),
    );
  });

  it('lists the prescriptions under the figures', async () => {
    openPage();
    await screen.findByText('Patient 1');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Prescriptions & Consultations' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(4);
    expect(stat('Prescriptions')).toHaveTextContent('3');
    expect(stat('Medicines prescribed')).toHaveTextContent('5');
    expect(screen.getByRole('button', { name: /Create Prescription/ })).toBeInTheDocument();
  });

  it('shows only cancelled prescriptions from the Cancelled card', async () => {
    openPage();
    await screen.findByText('Patient 1');
    fireEvent.click(within(stat('Cancelled')).getByRole('button'));
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(2));
    expect(screen.getByText('Suresh Kumar')).toBeInTheDocument();
  });

  it('offers Edit only on active prescriptions', async () => {
    openPage();
    await screen.findByText('Patient 1');
    expect(
      screen.getByRole('button', { name: 'Edit prescription for Patient 1' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Edit prescription for Kavitha Raj' }),
    ).not.toBeInTheDocument();
  });

  it('has a View button on each card that opens the prescription', async () => {
    // The drawer loads the full prescription.
    vi.mocked(api.get).mockImplementation(
      withPaging(
        (url: string) =>
          Promise.resolve({ data: { data: url === '/prescriptions/1' ? list[0] : list } }),
        PAGED,
      ),
    );
    openPage();
    await screen.findByText('Patient 1');
    fireEvent.click(screen.getByRole('button', { name: 'Cards' }));
    const card = within(await screen.findByTestId('prescription-card-1'));
    fireEvent.click(card.getByRole('button', { name: 'View prescription for Patient 1' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Patient 1');
  });

  it('lays a prescription out in the section drawer and flags what is missing', async () => {
    vi.mocked(api.get).mockImplementation(
      withPaging(
        (url: string) =>
          Promise.resolve({ data: { data: url === '/prescriptions/1' ? list[0] : list } }),
        PAGED,
      ),
    );
    openPage();
    fireEvent.click((await screen.findAllByText('Patient 1'))[0]!);
    const drawer = await screen.findByRole('dialog', { name: 'Patient 1' });
    expect(drawer).toHaveClass('sd-drawer');
    const menu = within(drawer).getByRole('navigation', { name: 'Prescription sections' });
    expect(within(menu).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Overview',
      'Patient',
      'Vitals0',
      'Diagnosis',
      'Medicines2',
      'Lab tests0',
      'Letterhead',
    ]);
    expect(within(drawer).getByText('Amlodipine')).toBeInTheDocument();
    const bar = within(drawer).getByRole('region', { name: 'Needs attention' });
    expect(bar).toHaveTextContent('1 item needs attention');
    expect(bar).toHaveTextContent('No vitals recorded');
    expect(within(drawer).getByTitle('Prescription PDF Preview')).toBeInTheDocument();
    for (const name of ['Edit prescription', 'Download PDF', 'Print']) {
      expect(within(drawer).getByRole('button', { name })).toBeInTheDocument();
    }
    fireEvent.click(within(drawer).getByRole('button', { name: 'Edit prescription' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Patient 1' })).toBeNull());
  });

  it('keeps one View per row in the table', async () => {
    openPage();
    await screen.findByText('Patient 1');
    const row = screen.getAllByText('Patient 1')[0]!.closest('tr')!;
    expect(
      within(row).queryByRole('button', { name: 'View prescription for Patient 1' }),
    ).toBeNull();
  });

  it('opens the Template & Layout tab from the address', async () => {
    openPage('/prescriptions?tab=templates');
    expect(await screen.findByText('Template builder')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Template & Layout' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

describe('prescription figures', () => {
  const now = new Date(2026, 11, 14, 10);

  it('finds follow-ups that are overdue or due within a week', () => {
    expect(followUpDue(rx('a', { follow_up_date: '2026-12-10' }), now)).toBe('overdue');
    expect(followUpDue(rx('b', { follow_up_date: '2026-12-20' }), now)).toBe('soon');
    expect(followUpDue(rx('c', { follow_up_date: '2026-12-30' }), now)).toBeNull();
    expect(
      followUpDue(rx('d', { follow_up_date: '2026-12-10', status: 'completed' }), now),
    ).toBeNull();
  });

  it('counts this month and the follow-ups', () => {
    const list = figures(
      4,
      { tab: { active: 2, completed: 1, expired: 0, cancelled: 1 } },
      { thisMonth: 3, followUpsOverdue: 1, followUpsSoon: 0 },
    );
    const items = prescriptionStats(list, '', vi.fn());
    const byId = Object.fromEntries(items.map((i) => [i.id, i]));
    expect(byId.total?.note).toBe('3 this month');
    expect(byId['follow-up']?.value).toBe(1);
    expect(byId['follow-up']?.note).toBe('1 overdue');
    expect(byId.active?.value).toBe(2);
  });
});

describe('Prescriptions page for a signed-in doctor', () => {
  const doctors = [
    { id: 'd1', name: 'Dr. Asha Menon', specialization: 'Oncology', status: 'ACTIVE' },
    { id: 'd2', name: 'Dr. Ravi Iyer', specialization: 'Cardiology', status: 'ACTIVE' },
  ];
  const openAs = async (roleName: string) => {
    const permissions = await import('../context/PermissionContext');
    vi.spyOn(permissions, 'usePermission').mockReturnValue({
      roleName,
      canView: () => true,
      canCreate: () => true,
      canUpdate: () => true,
      canDelete: () => true,
    } as unknown as ReturnType<typeof permissions.usePermission>);
    vi.mocked(api.get).mockImplementation(
      withPaging((url: string) => {
        if (url === 'doctors/me') return Promise.resolve({ data: { id: 'd2' } });
        if (url === 'doctors') return Promise.resolve({ data: doctors });
        if (url === 'prescriptions') return Promise.resolve({ data: { data: list } });
        return Promise.resolve({ data: [] });
      }),
    );
    openPage('/prescriptions?create=true');
    await screen.findByText('Patient 1');
  };

  it('has no doctor filter and prescribes as that doctor', async () => {
    await openAs('DOCTOR');
    expect(await screen.findByText('Dr. Ravi Iyer (Cardiology)')).toBeInTheDocument();
    expect(screen.queryByText('All doctors')).not.toBeInTheDocument();
  });

  it('keeps the doctor filter for an admin', async () => {
    await openAs('ADMIN');
    expect(screen.getAllByText('All doctors').length).toBeGreaterThan(0);
  });
});
