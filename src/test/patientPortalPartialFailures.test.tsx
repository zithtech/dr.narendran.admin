import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import PatientAppointmentsPage from '../pages/patient/PatientAppointmentsPage';
import PatientDashboardPage from '../pages/patient/PatientDashboardPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useNavigate: () => vi.fn(),
}));
vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const visit = (id: string, status: string, doctorName: string) => ({
  id,
  patientId: 'u3',
  doctorId: 'doc-1',
  scheduledStart: status === 'scheduled' ? '2027-01-05T04:30:00.000Z' : '2026-11-03T04:30:00.000Z',
  scheduledEnd: status === 'scheduled' ? '2027-01-05T05:00:00.000Z' : '2026-11-03T05:00:00.000Z',
  date: status === 'scheduled' ? '05 Jan 2027' : '03 Nov 2026',
  time: '10:00 AM',
  tokenNumber: `#${id}`,
  purpose: 'Review',
  status,
  doctorName,
});

type Endpoint = 'upcoming' | 'history' | 'prescriptions' | 'doctors' | 'admissions';

const DATA: Record<Endpoint, unknown> = {
  upcoming: [visit('1', 'scheduled', 'Dr. Next')],
  history: [visit('2', 'completed', 'Dr. Past'), visit('3', 'cancelled', 'Dr. Missed')],
  prescriptions: [
    { id: 'rx-000001', status: 'active', prescription_date: '2026-11-03', medicines: [] },
  ],
  doctors: [{ id: 'doc-1', name: 'Dr. Open', status: 'ACTIVE', is_active: true }],
  admissions: { patient: null, current: null, history: [] },
};

/** Serves every endpoint except the ones in `down`, which reject. */
function serve(...down: Endpoint[]) {
  vi.mocked(api.get).mockImplementation((url, config) => {
    const name = url.replace('patient-portal/', '');
    const endpoint =
      name === 'appointments' ? (config?.params as { tab: Endpoint }).tab : (name as Endpoint);
    if (!(endpoint in DATA)) return Promise.resolve({ data: {} });
    return down.includes(endpoint)
      ? Promise.reject(new Error(`${endpoint} is down`))
      : Promise.resolve({ data: { status: 'success', data: DATA[endpoint] } });
  });
}

/** The figure in the summary card with this label. */
const figure = (label: string) => {
  const card = within(screen.getByRole('list', { name: 'Your summary' }))
    .getByText(label)
    .closest('li');
  return card?.querySelector('.tabular-nums')?.textContent;
};
/** A dashboard tab with its count; other buttons there also start with "All". */
const countedTab = (label: string) =>
  screen.getByRole('button', { name: new RegExp(`^${label}\\s*(\\d+|—)$`) });
const tabName = (label: string) => screen.getByRole('button', { name: new RegExp(`^${label}`) });
/** The figure in the small overview under the next visit. */
const overview = (label: string) =>
  screen
    .getAllByText(label)
    .map((el) => el.nextElementSibling)
    .find((el) => el?.className.includes('font-bold'))?.textContent;

const FIGURES = {
  'Upcoming visits': '1',
  'Completed visits': '1',
  'Cancelled or missed': '1',
  Prescriptions: '1',
  'Available doctors': '1',
};
const TABS = { Upcoming: '1', Completed: '1', Cancelled: '1', All: '3' };
const OVERVIEW = { Upcoming: '1', Rescheduled: '0', Completed: '1', Cancelled: '1' };

/** Every figure of the dashboard: those in `unknown` are a dash, the rest have their count. */
function expectFigures(unknown: { figures?: string[]; tabs?: string[]; overview?: string[] } = {}) {
  for (const [label, value] of Object.entries(FIGURES)) {
    expect([label, figure(label)]).toEqual([label, unknown.figures?.includes(label) ? '—' : value]);
  }
  for (const [label, value] of Object.entries(TABS)) {
    expect(countedTab(label)).toHaveTextContent(
      `${label}${unknown.tabs?.includes(label) ? '—' : value}`,
    );
  }
  for (const [label, value] of Object.entries(OVERVIEW)) {
    expect([label, overview(label)]).toEqual([
      label,
      unknown.overview?.includes(label) ? '—' : value,
    ]);
  }
}

const UNKNOWN: Record<Endpoint, Parameters<typeof expectFigures>[0]> = {
  upcoming: {
    figures: ['Upcoming visits'],
    tabs: ['Upcoming', 'All'],
    overview: ['Upcoming', 'Rescheduled'],
  },
  history: {
    figures: ['Completed visits', 'Cancelled or missed'],
    tabs: ['Completed', 'Cancelled', 'All'],
    overview: ['Completed', 'Cancelled'],
  },
  prescriptions: { figures: ['Prescriptions'] },
  doctors: { figures: ['Available doctors'] },
  admissions: {},
};
const ENDPOINTS = Object.keys(UNKNOWN) as Endpoint[];

describe('patient dashboard – one endpoint failing', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows every figure when everything loads', async () => {
    serve();
    renderWithProviders(<PatientDashboardPage />);
    await waitFor(() => expectFigures());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each(ENDPOINTS)('marks only what needs %s as unknown, then recovers', async (endpoint) => {
    serve(endpoint);
    renderWithProviders(<PatientDashboardPage />);
    expect((await screen.findAllByText(/could not be loaded/)).length).toBeGreaterThan(0);
    expectFigures(UNKNOWN[endpoint]);

    serve();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expectFigures();
  });

  it.each(ENDPOINTS)('does not keep an old figure when a refresh of %s fails', async (endpoint) => {
    serve();
    renderWithProviders(<PatientDashboardPage />);
    await waitFor(() => expectFigures());

    serve(endpoint);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh Dashboard' }));
    expect(await screen.findByText(/could not be refreshed; those shown/)).toBeInTheDocument();
    expectFigures(UNKNOWN[endpoint]);
    expect(screen.getAllByText('Could not refresh: may be out of date').length).toBeGreaterThan(0);
  });

  it('does not call a failed list empty', async () => {
    serve('history', 'prescriptions', 'doctors', 'admissions');
    renderWithProviders(<PatientDashboardPage />);
    await screen.findAllByText(/could not be loaded/);

    for (const tab of ['Completed', 'Cancelled']) {
      fireEvent.click(tabName(tab));
      expect(screen.queryByText('No appointments found in this view')).toBeNull();
      expect(screen.getByText('history is down')).toBeInTheDocument();
    }
    expect(screen.queryByText('No prescriptions yet')).toBeNull();
    expect(screen.queryByText('No active doctors available right now.')).toBeNull();
    expect(screen.queryByText('Not admitted now')).toBeNull();
  });
});

describe('patient appointments – a list that fails while the other has rows', () => {
  beforeEach(() => vi.clearAllMocks());

  const count = () => screen.queryByTestId('workspace-count')?.textContent;
  const retryButtons = () => screen.getAllByRole('button', { name: 'Retry' });
  const LISTS = [
    ['upcoming', 'Upcoming', 'Your upcoming appointments could not be loaded.', 'Dr. Next'],
    ['history', 'Past & Cancelled', 'Your past appointments could not be loaded.', 'Dr. Past'],
  ] as const;

  it.each(LISTS)('shows the retry state for %s, then recovers', async (list, tab, text, doctor) => {
    serve(list);
    renderWithProviders(<PatientAppointmentsPage />);
    await screen.findByText(/The figures that need them are shown as —/);
    fireEvent.click(tabName(tab));

    const expectRetryState = () => {
      expect(screen.getByText(text)).toBeInTheDocument();
      expect(screen.queryByText('No matching appointments')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
      // One in the alert, one in the list itself.
      expect(retryButtons()).toHaveLength(2);
    };
    expectRetryState();
    expect(screen.getByRole('button', { name: tab })).toBeInTheDocument();
    expect(count()).toBeUndefined();

    // A search does not turn the failure into "no matches".
    const search = screen.getByPlaceholderText('Search doctor, token, purpose…');
    fireEvent.change(search, { target: { value: 'zzz' } });
    expectRetryState();
    fireEvent.change(search, { target: { value: '' } });

    serve();
    fireEvent.click(retryButtons()[1]!);
    expect((await screen.findAllByText(doctor)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
    expect(count()).toBe('3');
  });

  it('still offers to clear filters in the list that loaded', async () => {
    serve('upcoming');
    renderWithProviders(<PatientAppointmentsPage />);
    await screen.findByText(/The figures that need them are shown as —/);
    fireEvent.click(tabName('Past & Cancelled'));
    fireEvent.change(screen.getByPlaceholderText('Search doctor, token, purpose…'), {
      target: { value: 'zzz' },
    });
    expect(await screen.findByText('No matching appointments')).toBeInTheDocument();
  });

  it('shows no counts and a retry when both lists fail, first or on a refresh', async () => {
    serve('upcoming', 'history');
    renderWithProviders(<PatientAppointmentsPage />);
    expect(
      await screen.findByText('Your upcoming appointments could not be loaded.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upcoming' })).toBeInTheDocument();
    expect(screen.queryByText('No upcoming appointments')).toBeNull();

    serve();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(count()).toBe('3'));

    serve('upcoming', 'history');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(count()).toBeUndefined());
    expect(screen.getByRole('button', { name: 'Upcoming' })).toBeInTheDocument();
    // The rows loaded before stay on screen, under the error.
    expect(screen.getAllByText('Dr. Next').length).toBeGreaterThan(0);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});
