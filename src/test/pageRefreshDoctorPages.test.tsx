import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import DoctorReviewsPage from '../pages/DoctorReviewsPage';
import DoctorTodayAppointments from '../pages/DoctorTodayAppointments';
import type { DoctorScheduleSummary } from '../types/appointment';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../context/PermissionContext', async (original) => ({
  ...(await original<object>()),
  usePermission: () => ({
    canCreate: () => true,
    canView: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    roleName: 'ADMIN',
  }),
}));

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

vi.mock('../services/aiPrescriptionService', () => ({
  fetchMedicinesCatalog: vi.fn().mockResolvedValue([]),
  searchMedicinesCatalog: vi.fn().mockResolvedValue([]),
}));

/** Holds every request until the test answers them. */
function holdRequests() {
  const pending: { url: string; resolve: (v: unknown) => void }[] = [];
  vi.mocked(api.get).mockImplementation(
    (url: string) => new Promise((resolve) => pending.push({ url, resolve })),
  );
  return pending;
}

const scheduleAnswer = (patientName: string) => {
  const doctors: DoctorScheduleSummary[] = [
    {
      id: 'doc-1',
      name: 'Dr. First',
      specialization: 'General',
      branchName: 'Main',
      stats: { total: 1, scheduled: 1, completed: 0, cancelled: 0 },
      appointments: [
        {
          id: '11',
          patientId: 'patient-11',
          patientName,
          patientRecordId: 'record-11',
          patientPhone: '9000000000',
          doctorId: 'doc-1',
          scheduledStart: '2026-11-30T09:30:00.000Z',
          scheduledEnd: '2026-11-30T09:45:00.000Z',
          date: 'Nov 30, 2026',
          time: '09:30',
          tokenNumber: '#11',
          purpose: 'Consultation',
          status: 'scheduled',
          createdAt: '2026-11-01T00:00:00.000Z',
        },
      ],
    },
  ];
  return { data: { status: 'success', data: { date: '', totalAppointments: 1, doctors } } };
};

const review = (patient: string) => ({
  id: `r-${patient}`,
  appointment_id: 'a1',
  patient_id: 'p1',
  doctor_id: 'd1',
  doctor_name: 'Dr. Reviewed',
  patient_name: patient,
  rating: 4,
  review_comment: 'Good',
  status: 'ACTIVE',
  created_at: '2026-11-01T00:00:00.000Z',
  updated_at: '2026-11-01T00:00:00.000Z',
});
const reviewsAnswer = (url: string, patient: string) =>
  url === 'admin/reviews'
    ? { data: { data: [review(patient)], pagination: { totalCount: 1 } } }
    : { data: { data: [] } };

describe('Page refresh loading state on doctor pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("Today's Schedule: the page turns into its skeleton until the schedule is back", async () => {
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve(url.includes('doctor-schedules') ? scheduleAnswer('Old Patient') : { data: [] }),
    );
    const { container } = renderWithProviders(<DoctorTodayAppointments />);
    expect(await screen.findAllByText('Old Patient')).not.toHaveLength(0);
    const host = container.querySelector('.ui-busy-host')!;
    expect(host).not.toHaveClass('is-busy');

    const pending = holdRequests();
    const button = screen.getByRole('button', { name: 'Refresh' });
    fireEvent.click(button);

    await waitFor(() => expect(host).toHaveClass('is-busy'));
    expect(host).toHaveAttribute('aria-busy', 'true');
    expect(host.firstElementChild).toHaveClass('ui-heartbeat');
    expect(
      screen.getByRole('progressbar', { name: "Refreshing today's schedule…" }),
    ).toBeInTheDocument();
    expect(button).toBeDisabled();
    // The title row with Refresh stays readable.
    expect(button.closest('header')).not.toBeNull();
    // A second click while loading asks for nothing more.
    fireEvent.click(button);
    await waitFor(() => expect(pending.length).toBeGreaterThan(0));
    expect(pending.every((p) => p.url === 'appointments/doctor-schedules')).toBe(true);
    expect(pending).toHaveLength(1);

    act(() => pending.splice(0).forEach((p) => p.resolve(scheduleAnswer('New Patient'))));

    await waitFor(() => expect(host).not.toHaveClass('is-busy'), { timeout: 3000 });
    expect(host).toHaveAttribute('aria-busy', 'false');
    expect(button).not.toBeDisabled();
    expect(screen.getAllByText('New Patient')).not.toHaveLength(0);
  });

  it('Doctor reviews: stays loading until both the reviews and the summaries are back', async () => {
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve(reviewsAnswer(url, 'Old Reviewer')),
    );
    const { container } = renderWithProviders(<DoctorReviewsPage />);
    expect(await screen.findByText('Old Reviewer')).toBeInTheDocument();
    const host = container.querySelector('.ui-busy-host')!;
    expect(host).not.toHaveClass('is-busy');

    const pending = holdRequests();
    const button = screen.getByRole('button', { name: /Refresh Data/ });
    fireEvent.click(button);

    await waitFor(() => expect(host).toHaveClass('is-busy'));
    expect(host).toHaveAttribute('aria-busy', 'true');
    expect(host.firstElementChild).toHaveClass('ui-heartbeat');
    expect(screen.getByRole('progressbar', { name: 'Refreshing doctor reviews…' })).toBeInTheDocument();
    expect(button).toBeDisabled();
    expect(button.closest('.ui-busy-keep')).not.toBeNull();
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending.map((p) => p.url).sort()).toEqual([
      'admin/reviews',
      'admin/reviews/doctor-summary',
    ]);

    // Reviews back, summaries still out: the page is still loading.
    const reviews = pending.find((p) => p.url === 'admin/reviews')!;
    act(() => reviews.resolve(reviewsAnswer('admin/reviews', 'New Reviewer')));
    expect(await screen.findByText('New Reviewer')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 800));
    expect(host).toHaveClass('is-busy');

    const summaries = pending.find((p) => p.url !== 'admin/reviews')!;
    act(() => summaries.resolve({ data: { data: [] } }));
    await waitFor(() => expect(host).not.toHaveClass('is-busy'), { timeout: 3000 });
    expect(host).toHaveAttribute('aria-busy', 'false');
    expect(button).not.toBeDisabled();
  });
});
