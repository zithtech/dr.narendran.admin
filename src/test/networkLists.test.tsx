import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { addressLines } from '../lib/address';
import AllianceDoctorsPage from '../pages/AllianceDoctorsPage';
import Branches from '../pages/Branches';
import Dashboard from '../pages/Dashboard';
import Labs from '../pages/Labs';
import LinkedMedicals from '../pages/LinkedMedicals';
import { hospitalStats, labStats } from '../pages/networkStats';
import Referrals from '../pages/Referrals';
import api from '../utils/api';
import { figures, withPaging } from './paged';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    canManage: () => true,
  }),
}));

const record = {
  id: 'r1',
  name: 'Demo Record',
  status: 'ACTIVE',
  created_at: '2026-01-03T00:00:00.000Z',
  phone: '9000000001',
  mobile_number: '9000000001',
  email: 'demo@example.com',
  address_line_1: '12 Demo Street',
  city: 'Demo City',
  state: 'Demo State',
  pincode: '600001',
  hospital_id: 'h1',
  hospital_code: 'HSP-001',
  branch_code: 'BR-001',
  start_time: null,
  end_time: null,
  services: [
    { id: 's1', name: 'Blood Test' },
    { id: 's2', name: 'Urine Test' },
  ],
};

const values = (stats: ReturnType<typeof labStats>) =>
  Object.fromEntries(stats.map((s) => [s.id, [s.value, s.note]]));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(api.get).mockImplementation(
    withPaging((url: string) =>
      Promise.resolve({
        data:
          url === 'hospitals'
            ? {
                data: [record],
                meta: {
                  total: 1,
                  overall: 1,
                  facets: { status: { ACTIVE: 1 }, contact: { complete: 1 }, added: {} },
                },
              }
            : [record],
      }),
    ),
  );
});

describe('Network list pages', () => {
  it.each([
    ['Hospitals', <Dashboard key="p" />],
    ['Branches', <Branches key="p" />],
    ['Linked Labs', <Labs key="p" />],
    ['Linked Medicals', <LinkedMedicals key="p" />],
    ['Referrals', <Referrals key="p" />],
    ['Alliances', <AllianceDoctorsPage key="p" />],
  ])('%s shows six figures above the list', async (_name, page) => {
    const { container } = renderWithProviders(page);
    expect((await screen.findAllByText('Demo Record')).length).toBeGreaterThan(0);
    const summary = screen.getByRole('list', { name: /summary$/ });
    expect(summary.querySelectorAll(':scope > li, :scope > [role="listitem"]')).toHaveLength(6);
    await waitFor(() => {
      expect(summary).toHaveTextContent(/Active10 inactive/);
    });
    expect(container.querySelector('.ui-page--workspace')).not.toBeNull();
  });

  it.each([
    ['Linked Labs', <Labs key="p" inClientPortal />],
    ['Linked Medicals', <LinkedMedicals key="p" inClientPortal />],
  ])('%s keeps its own layout in the client portal', async (_name, page) => {
    const { container } = renderWithProviders(page);
    expect((await screen.findAllByText('Demo Record')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('list', { name: /summary$/ })).toBeNull();
    expect(container.querySelector('.ui-page--workspace')).toBeNull();
  });

  it.each([
    ['hospital', <Dashboard key="p" />, 'HSP-001'],
    ['branch', <Branches key="p" />, 'BR-001'],
    ['lab', <Labs key="p" />, 'Blood Test'],
    ['medical', <LinkedMedicals key="p" />, 'Demo Record'],
    ['referral', <Referrals key="p" />, 'Demo Record'],
  ])('opens the %s details, not the form, from the row and the name', async (_noun, page, code) => {
    renderWithProviders(page);
    const name = await screen.findByRole('button', { name: 'Demo Record' });
    const row = name.closest('tr');
    if (!row) throw new Error('row not found');

    for (const target of [within(row).getByText(/^12 Demo Street/), name]) {
      fireEvent.click(target);
      const drawer = await screen.findByRole('dialog');
      expect(within(drawer).queryByRole('textbox')).not.toBeInTheDocument();
      expect(drawer).toHaveTextContent('Reach out');
      expect(drawer).toHaveTextContent(code);
      fireEvent.click(within(drawer).getAllByRole('button', { name: 'Close' })[0]!);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    }
  });

  it('leaves no drawer open when an edit started from the details is cancelled', async () => {
    renderWithProviders(<AllianceDoctorsPage />);
    const [view] = await screen.findAllByRole('button', { name: 'View details for Demo Record' });
    fireEvent.click(view!);
    fireEvent.click(await screen.findByRole('button', { name: /^Edit Doctor/ }));
    const form = await screen.findByRole('dialog');
    fireEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('opens the portal form of the lab named in the link', async () => {
    renderWithProviders(<Labs />, { initialEntries: ['/labs?portalLabId=r1'] });
    expect(await screen.findByRole('dialog')).toHaveTextContent('Demo Record');
  });

  it.each([
    ['Hospitals', <Dashboard key="p" />, 'hospital-card-r1'],
    ['Branches', <Branches key="p" />, 'branch-card-r1'],
    ['Linked Labs', <Labs key="p" />, 'lab-card-r1'],
    ['Linked Medicals', <LinkedMedicals key="p" />, 'medical-card-r1'],
  ])('%s shows a View icon in Cards view and opens the view drawer', async (_name, page, cardTestId) => {
    renderWithProviders(page);
    expect((await screen.findAllByText('Demo Record')).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Cards' }));
    const card = await screen.findByTestId(cardTestId);
    fireEvent.click(within(card).getByRole('button', { name: 'View details for Demo Record' }));

    const drawer = await screen.findByRole('dialog');
    expect(drawer).toHaveClass('ui-drawer');
    expect(within(drawer).getAllByText('Demo Record').length).toBeGreaterThan(0);
  });
});

describe('networkStats', () => {
  const now = new Date(2026, 0, 15);

  it('takes the hospital figures from the counts of the whole list', () => {
    const stats = hospitalStats(
      40,
      {
        status: { ACTIVE: 30, INACTIVE: 10 },
        contact: { complete: 10, partial: 25, missing: 5 },
        added: { '2026-01': 3, '2025-12': 7 },
      },
      now,
    );
    expect(values(stats)).toEqual({
      total: [40, '3 added this year'],
      active: [30, '10 inactive'],
      new: [3, '7 last month'],
      reachable: [10, '25% of hospitals'],
      partial: [25, 'Email or phone missing'],
      'no-contact': [5, 'No email and no phone'],
    });
  });

  it('counts lab portals, different services and missing details', () => {
    const list = figures(
      3,
      { status: { ACTIVE: 2, INACTIVE: 1 }, added: { '2026-01': 3 } },
      { withPortal: 1, services: 2, withoutServices: 1, missing: 1 },
    );
    const stats = labStats(list, now);
    expect(values(stats)).toMatchObject({
      total: [3, '3 added this year'],
      active: [2, '1 inactive'],
      portal: [1, '2 without a portal'],
      services: [2, '1 lab list none'],
      missing: [1, 'No phone or address'],
    });
  });
});

describe('addressLines', () => {
  it('splits street and city, and falls back to what there is', () => {
    expect(addressLines(record)).toEqual({
      main: '12 Demo Street',
      sub: 'Demo City, Demo State, 600001',
      full: '12 Demo Street, Demo City, Demo State, 600001',
    });
    expect(addressLines({ city: 'Demo City' })).toEqual({
      main: 'Demo City',
      sub: '',
      full: 'Demo City',
    });
    expect(addressLines({ address: 'Old address' }).main).toBe('Old address');
    expect(addressLines({}).full).toBe('');
  });
});
