import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DoctorTodayAppointments from '../pages/DoctorTodayAppointments';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('../services/aiPrescriptionService', () => ({
  fetchMedicinesCatalog: vi.fn().mockResolvedValue([]),
  searchMedicinesCatalog: vi.fn().mockResolvedValue([]),
}));

const mockDoctorSchedules = {
  date: '2026-11-30',
  doctors: [
    {
      id: 'doc-1',
      name: 'Dr. Narendran',
      specialization: 'Cardiology',
      phone: '9876543210',
      email: 'narendran@test.com',
      hospitalName: 'Main Hospital',
      branchName: 'Downtown Branch',
      stats: { total: 2, scheduled: 1, completed: 1, cancelled: 0 },
      appointments: [
        {
          id: 'appt-1',
          tokenNumber: 1,
          time: '09:30 AM',
          patientName: 'Jane Smith',
          patientPhone: '9876543210',
          patientEmail: 'jane@test.com',
          purpose: 'Cardiology Consultation',
          status: 'scheduled',
          date: '2026-11-30',
          doctorId: 'doc-1',
          doctorName: 'Dr. Narendran',
        },
        {
          id: 'appt-2',
          tokenNumber: 2,
          time: '10:00 AM',
          patientName: 'John Doe',
          patientPhone: '9876543211',
          patientEmail: 'john@test.com',
          purpose: 'Follow-up',
          status: 'completed',
          date: '2026-11-30',
          doctorId: 'doc-1',
          doctorName: 'Dr. Narendran',
        },
      ],
    },
  ],
};

describe('Today Schedule Responsive Layout & Filter Minimization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url.includes('doctor-schedules')) {
        return Promise.resolve({ data: { status: 'success', data: mockDoctorSchedules } });
      }
      return Promise.resolve({ data: [] });
    });
  });

  it('renders Today Schedule with minimized filter header and summary pill when closed', async () => {
    renderWithProviders(<DoctorTodayAppointments />);

    await waitFor(() => {
      expect(screen.getByText('Doctors Today Appointments')).toBeInTheDocument();
      expect(screen.getByText('Dr. Narendran')).toBeInTheDocument();
    });

    // Check Filter header
    expect(screen.getByText('Filters')).toBeInTheDocument();

    // Toggle button exists with aria-label
    const toggleBtn = document.querySelector('.dta-filters-mobile-toggle') as HTMLButtonElement;
    expect(toggleBtn).toBeInTheDocument();
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');

    // Check filter card has is-collapsed class initially
    const filterCard = toggleBtn.closest('.dta-filters-card');
    expect(filterCard).toHaveClass('is-collapsed');
  });

  it('toggles mobile filter panel when Show/Hide button is clicked', async () => {
    renderWithProviders(<DoctorTodayAppointments />);

    await waitFor(() => {
      expect(screen.getByText('Doctors Today Appointments')).toBeInTheDocument();
    });

    const toggleBtn = document.querySelector('.dta-filters-mobile-toggle') as HTMLButtonElement;
    const filterCard = toggleBtn.closest('.dta-filters-card');

    // Click to open filters
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(filterCard).not.toHaveClass('is-collapsed');

    // Click again to close filters
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(filterCard).toHaveClass('is-collapsed');
  });

  it('provides compact horizontal date navigation and date picker', async () => {
    renderWithProviders(<DoctorTodayAppointments />);

    await waitFor(() => {
      expect(screen.getByText('Dr. Narendran')).toBeInTheDocument();
    });

    // Check date navigation controls exist
    const prevDayBtn = screen.getByTitle('Previous Day');
    const nextDayBtn = screen.getByTitle('Next Day');
    const todayBtn = screen.getByRole('button', { name: /today/i });
    const dateInput = document.getElementById('doctor-today-date-input');

    expect(prevDayBtn).toBeInTheDocument();
    expect(nextDayBtn).toBeInTheDocument();
    expect(todayBtn).toBeInTheDocument();
    expect(dateInput).toBeInTheDocument();

    // Click previous day
    fireEvent.click(prevDayBtn);
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(
        'appointments/doctor-schedules',
        expect.objectContaining({
          params: expect.objectContaining({ date: expect.any(String) }),
        })
      );
    });
  });

  it('renders compact appointment status filters and allows filtering', async () => {
    renderWithProviders(<DoctorTodayAppointments />);

    await waitFor(() => {
      expect(screen.getByText('Dr. Narendran')).toBeInTheDocument();
    });

    // Status filter buttons
    expect(screen.getByRole('button', { name: /all statuses/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /scheduled \/ active/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /completed/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /cancelled/i })).toBeInTheDocument();

    // Click "Completed" filter
    fireEvent.click(screen.getByRole('button', { name: /completed/i }));

    // Active status filter should update UI
    await waitFor(() => {
      const activeBtn = screen.getByRole('button', { name: /completed/i });
      expect(activeBtn).toHaveClass('is-active');
    });
  });

  it('renders Doctors with Appointments section with compact banner and responsive doctor card', async () => {
    renderWithProviders(<DoctorTodayAppointments />);

    await waitFor(() => {
      expect(screen.getByText('Doctors with Appointments')).toBeInTheDocument();
    });

    // Banner counts
    expect(screen.getByText('1 Doctor')).toBeInTheDocument();
    expect(screen.getByText('2 Appointments')).toBeInTheDocument();

    // Doctor card details
    expect(screen.getByText('Dr. Narendran')).toBeInTheDocument();
    expect(screen.getByText('Cardiology')).toBeInTheDocument();
    expect(screen.getByText('Downtown Branch')).toBeInTheDocument();

    // Doctor stats pills
    expect(screen.getByText('2 total')).toBeInTheDocument();
    expect(screen.getByText('1 scheduled')).toBeInTheDocument();
    expect(screen.getByText('1 done')).toBeInTheDocument();

    // "Book For Doctor" button
    expect(screen.getByRole('button', { name: /book for doctor/i })).toBeInTheDocument();
  });

  it('renders all table columns clearly with clean patient formatting and no hidden columns', async () => {
    renderWithProviders(<DoctorTodayAppointments />);

    await waitFor(() => {
      expect(screen.getByText('Dr. Narendran')).toBeInTheDocument();
    });

    // Check that all 6 table column headers are rendered
    expect(screen.getByRole('columnheader', { name: /time & token/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /patient/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /contact/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /purpose \/ remarks/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /status/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /actions/i })).toBeInTheDocument();

    // Check table scroll container
    const scrollContainer = document.querySelector('.dta-table-scroll-container');
    expect(scrollContainer).toBeInTheDocument();
    expect(scrollContainer).not.toHaveClass('no-scrollbar');

    // Patient name formatting: "John Doe" should be displayed cleanly
    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('Jane Smith')).toBeInTheDocument();

    // Token & Time are rendered
    expect(screen.getAllByText('1').length).toBeGreaterThan(0);
    expect(screen.getByText('09:30 AM')).toBeInTheDocument();
    expect(screen.getByText('10:00 AM')).toBeInTheDocument();
  });
});
