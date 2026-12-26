import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import PatientDetailPage from '../pages/PatientDetailPage';
import SettingsPage from '../pages/SettingsPage';
import CalendarTab from '../pages/shifts/CalendarTab';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  Object.assign(fn, { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() });
  return { default: fn };
});

vi.mock('../context/PermissionContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../context/PermissionContext')>()),
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    hasRole: () => true,
    refreshPermissions: () => Promise.resolve(),
  }),
}));

vi.mock('../features/prescriptions/api/prescriptionsApi', () => ({
  prescriptionsApi: {
    getByPatient: vi.fn().mockResolvedValue([]),
    downloadPdf: vi.fn().mockResolvedValue(undefined),
  },
}));

type Answer = (url: string) => unknown;

/** Answers each GET with `answer(url)` straight away. */
const serve = (answer: Answer) =>
  vi.mocked(api.get).mockImplementation((url: string) => Promise.resolve({ data: answer(url) }));

/** Holds every GET until the test answers them all with `answer(url)`. */
function holdRequests() {
  const pending: { url: string; resolve: (v: unknown) => void }[] = [];
  vi.mocked(api.get).mockImplementation(
    (url: string) => new Promise((resolve) => pending.push({ url, resolve })),
  );
  return {
    pending,
    answer: (answer: Answer) =>
      pending.splice(0).forEach((p) => p.resolve({ data: answer(p.url) })),
  };
}

/** Clicks Refresh and checks the page shows its loading state while the data is out. */
async function expectBusyWhileRefreshing(
  host: Element,
  button: HTMLElement,
  label: string,
  held: ReturnType<typeof holdRequests>,
) {
  expect(host).toHaveAttribute('aria-busy', 'false');
  fireEvent.click(button);
  await waitFor(() => expect(host).toHaveClass('is-busy'));
  expect(host).toHaveAttribute('aria-busy', 'true');
  expect(host.firstElementChild).toHaveClass('ui-heartbeat', 'is-active');
  expect(screen.getByRole('progressbar', { name: label })).toBeInTheDocument();
  expect(button).toBeDisabled();
  await waitFor(() => expect(held.pending.length).toBeGreaterThan(0));
}

async function expectSettled(host: Element, button: HTMLElement, label: string) {
  await waitFor(() => expect(host).not.toHaveClass('is-busy'), { timeout: 3000 });
  expect(host).toHaveAttribute('aria-busy', 'false');
  expect(screen.queryByRole('progressbar', { name: label })).toBeNull();
  expect(button).not.toBeDisabled();
}

describe('Settings: Refresh shows the page skeleton until the settings are back', () => {
  const settings = (firstName: string) => (url: string) =>
    url === 'settings' ? { firstName, lastName: 'Admin', logoUrl: '' } : {};

  beforeEach(() => {
    vi.clearAllMocks();
    serve(settings('System'));
  });

  it('keeps the form on screen as its skeleton, header readable, then shows the new values', async () => {
    const { container } = renderWithProviders(<SettingsPage />);
    expect(await screen.findByDisplayValue('System')).toBeInTheDocument();
    const host = container.querySelector('.ui-busy-host')!;
    const button = screen.getByRole('button', { name: 'Refresh settings' });
    expect(button.closest('header')).not.toBeNull();

    const held = holdRequests();
    await expectBusyWhileRefreshing(host, button, 'Refreshing settings…', held);
    // The page keeps its layout (no full-page spinner swap).
    expect(screen.getByDisplayValue('System')).toBeInTheDocument();
    expect(held.pending.map((p) => p.url)).toEqual(['settings']);

    act(() => held.answer(settings('Ravi')));
    await expectSettled(host, button, 'Refreshing settings…');
    expect(screen.getByDisplayValue('Ravi')).toBeInTheDocument();
  });
});

describe('Patient detail: Refresh shows the record skeleton until every section is back', () => {
  const patient = (name: string) => ({
    id: 'pat-100',
    name,
    status: 'ACTIVE',
    created_at: '2026-01-10T09:00:00Z',
  });
  const answer = (name: string) => (url: string) => {
    if (url.startsWith('patients/pat-100')) return patient(name);
    if (url.includes('patient-timelines')) {
      return { data: { patient: { id: 'pat-100', name }, timeline: [], pagination: { page: 1, limit: 20, total: 0, has_next: false } } };
    }
    return [];
  };

  beforeEach(() => {
    vi.clearAllMocks();
    serve(answer('Kavitha Ramachandran'));
  });

  it('turns the record into its skeleton while reloading, then shows the new data', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/patients/pat-100']}>
        <Routes>
          <Route path="/patients/:patientId" element={<PatientDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Kavitha Ramachandran' }),
    ).toBeInTheDocument();
    const host = container.querySelector('.ui-busy-host')!;
    expect(host).toHaveClass('patient-record');
    const button = screen.getByRole('button', { name: /Refresh/ });
    expect(button.closest('header')).not.toBeNull();

    const held = holdRequests();
    await expectBusyWhileRefreshing(host, button, 'Refreshing patient record…', held);
    // The patient, appointments, records and timeline all reload (prescriptions are mocked apart).
    await waitFor(() => {
      const urls = held.pending.map((p) => p.url);
      expect(urls).toEqual(expect.arrayContaining(['patients/pat-100', 'appointments', 'medical-records']));
      expect(urls.some((u) => u.includes('patient-timelines'))).toBe(true);
    });

    act(() => held.answer(answer('Kavitha R.')));
    await expectSettled(host, button, 'Refreshing patient record…');
    expect(screen.getByRole('heading', { level: 1, name: 'Kavitha R.' })).toBeInTheDocument();
  });
});

describe('Shift calendar: Refresh shows the tab skeleton until the calendar is back', () => {
  const meta = {
    roles: [],
    departments: [],
    branches: [],
    categories: [],
    assignmentTypes: [],
    today: '2026-12-22',
  };
  const calendar = (users: number) => () => ({
    data: {
      from: '2026-12-21',
      to: '2026-12-27',
      dates: [],
      users: [],
      summary: { users, unassignedCells: 0, conflictCells: 0 },
    },
  });
  const peopleFigure = () =>
    screen.getByText('People').closest<HTMLElement>('[class]')!.parentElement!;

  beforeEach(() => {
    vi.clearAllMocks();
    serve(calendar(3));
  });

  it('keeps the header readable while the calendar reloads, then shows the new figures', async () => {
    const { container } = renderWithProviders(
      <CalendarTab tabs={null} meta={meta} canAssign={false} reloadKey={0} onAssign={vi.fn()} />,
    );
    await waitFor(() => expect(peopleFigure()).toHaveTextContent('3'));
    const host = container.querySelector('.ui-busy-host')!;
    const button = screen.getByRole('button', { name: 'Refresh' });
    expect(button.closest('header')).not.toBeNull();

    const held = holdRequests();
    await expectBusyWhileRefreshing(host, button, 'Refreshing shift calendar…', held);
    expect(held.pending.map((p) => p.url)).toEqual([
      'shifts/calendar?from=2026-12-21&to=2026-12-27',
    ]);

    act(() => held.answer(calendar(9)));
    await expectSettled(host, button, 'Refreshing shift calendar…');
    expect(peopleFigure()).toHaveTextContent('9');
  });
});
