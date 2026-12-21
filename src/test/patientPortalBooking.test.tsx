import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Login from '../pages/Login';
import PatientAppointmentsPage from '../pages/patient/PatientAppointmentsPage';
import PatientBookAppointmentPage from '../pages/patient/PatientBookAppointmentPage';
import PatientDashboardPage from '../pages/patient/PatientDashboardPage';
import PatientDoctorsPage from '../pages/patient/PatientDoctorsPage';
import PatientPrescriptionsPage from '../pages/patient/PatientPrescriptionsPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

const mockNavigate = vi.fn();

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../utils/api', () => {
  const fn: any = vi.fn();
  fn.get = vi.fn();
  fn.post = vi.fn();
  fn.put = vi.fn();
  fn.delete = vi.fn();
  return { default: fn };
});

function getFutureDateKey(daysAhead = 2): string {
  const dt = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return dt.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

describe('Patient Login & Appointment Booking Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  describe('Existing Login Page multi-role routing', () => {
    it('routes ADMIN to /, DOCTOR to /doctor/profile, and PATIENT to /patient/profile', async () => {
      vi.mocked(api.get).mockResolvedValue({ data: {} });

      // 1. Admin login
      vi.mocked(api.post).mockResolvedValueOnce({
        data: { token: 't-admin', role: 'SUPER_ADMIN', id: 'u1', username: 'admin' },
      });
      const { unmount: u1 } = renderWithProviders(<Login />);
      fireEvent.change(screen.getByPlaceholderText(/name@example\.com/i), {
        target: { value: 'admin' },
      });
      fireEvent.change(screen.getByPlaceholderText(/atleast 8 characters/i), {
        target: { value: 'Admin123!' },
      });
      fireEvent.click(screen.getByRole('button', { name: /^Log in$/i }));
      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/'));
      u1();
      mockNavigate.mockClear();

      // 2. Doctor login
      vi.mocked(api.post).mockResolvedValueOnce({
        data: { token: 't-doc', role: 'DOCTOR', id: 'u2', username: 'dr.smith' },
      });
      const { unmount: u2 } = renderWithProviders(<Login />);
      fireEvent.change(screen.getByPlaceholderText(/name@example\.com/i), {
        target: { value: 'dr.smith' },
      });
      fireEvent.change(screen.getByPlaceholderText(/atleast 8 characters/i), {
        target: { value: 'Doc123!' },
      });
      fireEvent.click(screen.getByRole('button', { name: /^Log in$/i }));
      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/doctor/profile'));
      u2();
      mockNavigate.mockClear();

      // 3. Patient login on existing Login page
      vi.mocked(api.post).mockResolvedValueOnce({
        data: { token: 't-pat', role: 'PATIENT', id: 'u3', username: 'patient1@test.com' },
      });
      renderWithProviders(<Login />);
      fireEvent.change(screen.getByPlaceholderText(/name@example\.com/i), {
        target: { value: 'patient1@test.com' },
      });
      fireEvent.change(screen.getByPlaceholderText(/atleast 8 characters/i), {
        target: { value: 'Pat123!' },
      });
      fireEvent.click(screen.getByRole('button', { name: /^Log in$/i }));
      await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/patient/profile'));
      expect(localStorage.getItem('adminRole')).toBe('PATIENT');
    });
  });

  describe('PatientDoctorsPage (Active Doctors Listing)', () => {
    it('renders only active doctors, filters by search/specialty, and navigates on click', async () => {
      vi.mocked(api.get).mockResolvedValueOnce({
        data: {
          status: 'success',
          data: [
            {
              id: 'doc-active-1',
              name: 'Dr. Narendran',
              specialization: 'Medical Oncology',
              qualification: 'MBBS, DM',
              years_of_experience: 15,
              hospital_name: 'Annaamalai Cancer Center',
              status: 'ACTIVE',
              is_active: true,
              fee: '800',
              rating: '5.0',
              reviews: '24',
            },
            {
              id: 'doc-active-2',
              name: 'Dr. Kavitha',
              specialization: 'Cardiology',
              qualification: 'MBBS, MD',
              years_of_experience: 10,
              hospital_name: 'City Heart Clinic',
              status: 'ACTIVE',
              is_active: true,
              fee: '700',
              rating: '4.8',
              reviews: '11',
            },
            {
              id: 'doc-inactive',
              name: 'Dr. Hidden Inactive',
              specialization: 'Neurology',
              status: 'INACTIVE',
              is_active: false,
            },
          ],
        },
      });

      renderWithProviders(<PatientDoctorsPage />);

      await waitFor(() => {
        expect(screen.getAllByText('Dr. Narendran').length).toBeGreaterThanOrEqual(1);
      });

      expect(screen.getAllByText('Dr. Kavitha').length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText('Dr. Hidden Inactive')).not.toBeInTheDocument();

      // Search filters down to Medical Oncology doctor
      const searchInput = screen.getByPlaceholderText(/Search name, specialization, hospital/i);
      fireEvent.change(searchInput, { target: { value: 'Oncology' } });

      expect(screen.getAllByText('Dr. Narendran').length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText('Dr. Kavitha')).not.toBeInTheDocument();

      // Clicking doctor opens availability & slots route
      fireEvent.click(screen.getAllByText('Dr. Narendran')[0]!);
      expect(mockNavigate).toHaveBeenCalledWith('/patient/doctors/doc-active-1');
    });
  });

  describe('PatientBookAppointmentPage (Availability, Slots & Booking)', () => {
    it('shows available, booked, and blocked slots cleanly and completes booking', async () => {
      const date1 = getFutureDateKey(1);
      const date2 = getFutureDateKey(2);

      vi.mocked(api.get).mockResolvedValue({
        data: {
          status: 'success',
          data: {
            doctor: {
              id: 'doc-1',
              name: 'Dr. Narendran',
              specialization: 'Medical Oncology',
              qualification: 'MBBS, DM',
              hospital_name: 'Adyar Clinic',
              status: 'ACTIVE',
              fee: '800',
            },
            locations: [],
            summaries: [
              {
                date: date1,
                dayName: 'Mon',
                dayNumber: Number(date1.split('-')[2]),
                availableCount: 1,
                isDoctorAvailable: true,
                slots: [
                  {
                    id: 'slot-booked',
                    doctorId: 'doc-1',
                    slotTime: `${date1}T09:00:00`,
                    session: 'morning',
                    maxCapacity: 1,
                    isBooked: true,
                    isPast: false,
                    start_time: '09:00:00',
                    end_time: '09:30:00',
                  },
                  {
                    id: 'slot-free',
                    doctorId: 'doc-1',
                    slotTime: `${date1}T10:00:00`,
                    session: 'morning',
                    maxCapacity: 1,
                    isBooked: false,
                    isPast: false,
                    start_time: '10:00:00',
                    end_time: '10:30:00',
                  },
                ],
              },
              {
                date: date2,
                dayName: 'Tue',
                dayNumber: Number(date2.split('-')[2]),
                availableCount: 0,
                isDoctorAvailable: false,
                blockedReason: 'Annual Conference',
                slots: [],
              },
            ],
          },
        },
      });

      vi.mocked(api.post).mockResolvedValueOnce({
        data: {
          status: 'success',
          data: {
            id: 'appt-new-1',
            patientId: 'u3',
            doctorId: 'doc-1',
            slotId: 'slot-free',
            scheduledStart: `${date1}T04:30:00.000Z`,
            scheduledEnd: `${date1}T04:55:00.000Z`,
            tokenNumber: '#04',
            purpose: 'General Consultation',
            status: 'scheduled',
          },
        },
      });

      renderWithProviders(
        <Routes>
          <Route path="/patient/doctors/:doctorId" element={<PatientBookAppointmentPage />} />
        </Routes>,
        { initialEntries: ['/patient/doctors/doc-1'] },
      );

      await waitFor(() => {
        expect(screen.getAllByText('Dr. Narendran').length).toBeGreaterThanOrEqual(1);
      });

      // Booked slot button should be disabled
      const bookedBtn = screen.getByRole('button', { name: /9:00 AM/i });
      expect(bookedBtn).toBeDisabled();

      // Free slot button should be enabled
      const freeBtn = screen.getByRole('button', { name: /10:00 AM/i });
      expect(freeBtn).not.toBeDisabled();

      // Check blocked date handling
      fireEvent.click(screen.getByRole('button', { name: /Blocked/i }));
      expect(screen.getByText(/Doctor Unavailable on This Date/i)).toBeInTheDocument();
      expect(screen.getByText(/Annual Conference/i)).toBeInTheDocument();

      // Switch back to available day & select free slot
      fireEvent.click(screen.getByRole('button', { name: /1 slots/i }));
      fireEvent.click(screen.getByRole('button', { name: /10:00 AM/i }));
      fireEvent.change(screen.getByLabelText(/Notes or Symptoms/i), {
        target: { value: 'Routine checkup notes' },
      });

      const confirmBtn = screen.getByRole('button', { name: /Confirm Appointment Booking/i });
      expect(confirmBtn).not.toBeDisabled();
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(api.post).toHaveBeenCalledWith('patient-portal/appointments', {
          doctorId: 'doc-1',
          slotId: 'slot-free',
          purpose: 'General Consultation',
          patientNote: 'Routine checkup notes',
        });
        expect(screen.getByText(/Appointment Confirmed!/i)).toBeInTheDocument();
        expect(screen.getByText(/Token #04/i)).toBeInTheDocument();
      });
    });

    it('displays duplicate booking conflict error cleanly in Alert', async () => {
      const date1 = getFutureDateKey(1);

      vi.mocked(api.get).mockResolvedValue({
        data: {
          status: 'success',
          data: {
            doctor: {
              id: 'doc-1',
              name: 'Dr. Narendran',
              specialization: 'Medical Oncology',
              status: 'ACTIVE',
            },
            locations: [],
            summaries: [
              {
                date: date1,
                dayName: 'Mon',
                dayNumber: Number(date1.split('-')[2]),
                availableCount: 1,
                isDoctorAvailable: true,
                slots: [
                  {
                    id: 'slot-free',
                    doctorId: 'doc-1',
                    slotTime: `${date1}T10:00:00`,
                    session: 'morning',
                    maxCapacity: 1,
                    isBooked: false,
                    isPast: false,
                    start_time: '10:00:00',
                    end_time: '10:30:00',
                  },
                ],
              },
            ],
          },
        },
      });

      vi.mocked(api.post).mockRejectedValueOnce({
        isAxiosError: true,
        response: {
          status: 409,
          data: {
            error: 'You already have an active appointment with Dr. Narendran on this date.',
          },
        },
      });

      renderWithProviders(
        <Routes>
          <Route path="/patient/doctors/:doctorId" element={<PatientBookAppointmentPage />} />
        </Routes>,
        { initialEntries: ['/patient/doctors/doc-1'] },
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /10:00 AM/i })).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /10:00 AM/i }));
      fireEvent.click(screen.getByRole('button', { name: /Confirm Appointment Booking/i }));

      await waitFor(() => {
        expect(
          screen.getByText(
            /You already have an active appointment with Dr\. Narendran on this date\./i,
          ),
        ).toBeInTheDocument();
      });
    });
  });

  describe('PatientAppointmentsPage', () => {
    it('renders patient upcoming appointments and allows tab switching', async () => {
      vi.mocked(api.get).mockResolvedValueOnce({
        data: {
          status: 'success',
          data: [
            {
              id: 'appt-1',
              patientId: 'u3',
              doctorId: 'doc-1',
              scheduledStart: new Date(Date.now() + 86400000).toISOString(),
              scheduledEnd: new Date(Date.now() + 86400000 + 1800000).toISOString(),
              date: '03 Dec 2026',
              time: '10:00 AM',
              tokenNumber: '#02',
              purpose: 'Follow-up Visit',
              status: 'scheduled',
              doctorName: 'Dr. Narendran',
              doctorSpecialty: 'Medical Oncology',
            },
          ],
        },
      });

      renderWithProviders(<PatientAppointmentsPage />);

      await waitFor(() => {
        expect(screen.getAllByText('Dr. Narendran').length).toBeGreaterThanOrEqual(1);
      });

      expect(screen.getByText('#02')).toBeInTheDocument();
      expect(screen.getByText('Follow-up Visit')).toBeInTheDocument();
    });
  });

  describe('PatientPrescriptionsPage & Reused Prescription View Template', () => {
    it('displays prescriptions created for the patient and opens ViewPrescriptionModal letterhead preview', async () => {
      const sampleRx = {
        id: 'rx-10000000-0000-0000-0000-000000000001',
        prescription_number: 'RX-2026-001',
        patient_id: 'pat-1',
        patient_name: 'John Doe',
        prescription_date: '2026-12-01',
        status: 'active',
        diagnosis: 'Adjuvant Chemotherapy Review',
        doctor: {
          id: 'doc-1',
          name: 'Dr. Narendran',
          specialization: 'Medical Oncology',
        },
        medicines_count: 1,
        medicines: [
          {
            id: 'med-1',
            medicine_name: 'Paracetamol 650mg',
            dosage: '1 tab',
            frequency: '1-0-1',
            duration: '5 days',
          },
        ],
        lab_tests: [],
        created_at: '2026-12-01T09:00:00.000Z',
      };

      vi.mocked(api.get).mockImplementation((url: string) => {
        if (url === 'patient-portal/prescriptions') {
          return Promise.resolve({
            data: { status: 'success', data: [sampleRx] },
          }) as any;
        }
        if (url === `/prescriptions/${sampleRx.id}`) {
          return Promise.resolve({
            data: { status: 'success', data: sampleRx },
          }) as any;
        }
        return Promise.resolve({ data: {} }) as any;
      });

      renderWithProviders(<PatientPrescriptionsPage />);

      await waitFor(() => {
        expect(screen.getByText('#RX-2026-001')).toBeInTheDocument();
      });

      expect(screen.getByText('Dr. Narendran')).toBeInTheDocument();
      expect(screen.getByText('Adjuvant Chemotherapy Review')).toBeInTheDocument();
      expect(screen.getByText(/1 medicine/i)).toBeInTheDocument();

      // The view drawer (Client Portals look) opens first, then the letterhead from its footer
      fireEvent.click(screen.getByRole('button', { name: 'View #RX-2026-001' }));
      const drawer = within(await screen.findByRole('dialog'));
      expect(drawer.getAllByText(/Paracetamol 650mg/).length).toBeGreaterThan(0);
      fireEvent.click(drawer.getByRole('button', { name: /View Prescription/i }));

      await waitFor(() => {
        expect(screen.getByText('Prescription Preview')).toBeInTheDocument();
        expect(screen.getByText('Official A4 Letterhead Preview')).toBeInTheDocument();
        expect(screen.getByTitle('Prescription PDF Preview')).toBeInTheDocument();
      });

      // Patients do not get Edit Prescription button inside the shared ViewPrescriptionModal
      expect(screen.queryByRole('button', { name: /Edit Prescription/i })).not.toBeInTheDocument();
      expect(
        screen.getAllByRole('button', { name: /Download PDF/i }).length,
      ).toBeGreaterThanOrEqual(2);
    });
  });

  describe('PatientAppointmentsPage Reschedule & Linked Prescription', () => {
    it('allows rescheduling an upcoming appointment using available non-blocked slots', async () => {
      const date1 = getFutureDateKey(2);

      vi.mocked(api.get).mockImplementation((url: string) => {
        if (url === 'patient-portal/appointments') {
          return Promise.resolve({
            data: {
              status: 'success',
              data: [
                {
                  id: 'appt-upcoming-1',
                  patientId: 'u3',
                  doctorId: 'doc-1',
                  slotId: 'slot-old',
                  scheduledStart: new Date(Date.now() + 86400000).toISOString(),
                  scheduledEnd: new Date(Date.now() + 86400000 + 1800000).toISOString(),
                  date: '03 Dec 2026',
                  time: '9:00 AM',
                  tokenNumber: '#03',
                  purpose: 'Follow-up Visit',
                  status: 'scheduled',
                  doctorName: 'Dr. Narendran',
                  doctorSpecialty: 'Medical Oncology',
                },
              ],
            },
          }) as any;
        }
        if (url.startsWith('patient-portal/doctors/doc-1/slots')) {
          return Promise.resolve({
            data: {
              status: 'success',
              data: {
                doctor: { id: 'doc-1', name: 'Dr. Narendran' },
                locations: [],
                summaries: [
                  {
                    date: date1,
                    dayName: 'Thu',
                    dayNumber: Number(date1.split('-')[2]),
                    availableCount: 1,
                    isDoctorAvailable: true,
                    slots: [
                      {
                        id: 'slot-old',
                        doctorId: 'doc-1',
                        slotTime: `${date1}T09:00:00`,
                        session: 'morning',
                        maxCapacity: 1,
                        isBooked: false,
                        isPast: false,
                        start_time: '09:00:00',
                        end_time: '09:30:00',
                      },
                      {
                        id: 'slot-new',
                        doctorId: 'doc-1',
                        slotTime: `${date1}T11:00:00`,
                        session: 'morning',
                        maxCapacity: 1,
                        isBooked: false,
                        isPast: false,
                        start_time: '11:00:00',
                        end_time: '11:30:00',
                      },
                    ],
                  },
                ],
              },
            },
          }) as any;
        }
        return Promise.resolve({ data: {} }) as any;
      });

      vi.mocked(api.post).mockResolvedValueOnce({
        data: {
          status: 'success',
          data: {
            id: 'appt-upcoming-1',
            status: 'rescheduled',
            slotId: 'slot-new',
          },
        },
      });

      renderWithProviders(<PatientAppointmentsPage />);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Reschedule/i })).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /Reschedule/i }));

      await waitFor(() => {
        expect(screen.getByText('Reschedule Appointment')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /11:00 AM/i })).toBeInTheDocument();
      });

      // Current slot should be disabled
      expect(screen.getByRole('button', { name: /9:00 AM/i })).toBeDisabled();

      fireEvent.click(screen.getByRole('button', { name: /11:00 AM/i }));
      fireEvent.click(screen.getByRole('button', { name: /Confirm Reschedule/i }));

      await waitFor(() => {
        expect(api.post).toHaveBeenCalledWith(
          'patient-portal/appointments/appt-upcoming-1/reschedule',
          { newSlotId: 'slot-new' },
        );
      });
    });

    it('opens ViewPrescriptionModal when clicking linked Prescription action on completed visit', async () => {
      const sampleRx = {
        id: 'rx-completed-1',
        prescription_number: 'RX-2026-099',
        patient_id: 'pat-1',
        patient_name: 'John Doe',
        prescription_date: '2026-11-30',
        status: 'completed',
        doctor: {
          id: 'doc-1',
          name: 'Dr. Narendran',
          specialization: 'Medical Oncology',
        },
        medicines_count: 1,
        medicines: [],
        lab_tests: [],
        created_at: '2026-11-30T10:00:00.000Z',
      };

      vi.mocked(api.get).mockImplementation((url: string, config?: any) => {
        if (url === 'patient-portal/appointments' && config?.params?.tab === 'history') {
          return Promise.resolve({
            data: {
              status: 'success',
              data: [
                {
                  id: 'appt-hist-1',
                  patientId: 'u3',
                  doctorId: 'doc-1',
                  scheduledStart: '2026-11-30T05:00:00.000Z',
                  scheduledEnd: '2026-11-30T05:30:00.000Z',
                  date: '30 Nov 2026',
                  time: '10:30 AM',
                  tokenNumber: '#05',
                  purpose: 'Review Visit',
                  status: 'completed',
                  doctorName: 'Dr. Narendran',
                  doctorSpecialty: 'Medical Oncology',
                  prescriptionId: 'rx-completed-1',
                  prescriptionNumber: 'RX-2026-099',
                },
              ],
            },
          }) as any;
        }
        if (url === 'patient-portal/appointments') {
          return Promise.resolve({ data: { status: 'success', data: [] } }) as any;
        }
        if (
          url === 'patient-portal/prescriptions/rx-completed-1' ||
          url === '/prescriptions/rx-completed-1'
        ) {
          return Promise.resolve({ data: { status: 'success', data: sampleRx } }) as any;
        }
        return Promise.resolve({ data: {} }) as any;
      });

      renderWithProviders(<PatientAppointmentsPage />);

      fireEvent.click(screen.getByRole('button', { name: /Past & Cancelled/i }));

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Prescription/i })).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /Prescription/i }));

      await waitFor(() => {
        expect(screen.getByText('Prescription Preview')).toBeInTheDocument();
        expect(screen.getByText('Official A4 Letterhead Preview')).toBeInTheDocument();
      });
    });
  });

  describe('PatientDashboardPage', () => {
    it('shows personalized welcome, upcoming appointments, status counts, recent prescriptions, and quick doctor booking', async () => {
      const sampleRx = {
        id: 'rx-dash-1',
        prescription_number: 'RX-2026-555',
        patient_id: 'pat-1',
        patient_name: 'Karthik Rajan',
        prescription_date: '2026-12-01',
        status: 'active',
        diagnosis: 'Routine Oncology Follow-Up',
        follow_up_date: '2026-12-15',
        doctor: {
          id: 'doc-1',
          name: 'Dr. Narendran',
          specialization: 'Medical Oncology',
        },
        medicines_count: 2,
        medicines: [],
        lab_tests: [],
        created_at: '2026-12-01T08:00:00.000Z',
      };

      vi.mocked(api.get).mockImplementation((url: string, config?: any) => {
        if (url === 'patient-portal/me') {
          return Promise.resolve({
            data: {
              status: 'success',
              data: {
                userId: 'u3',
                linkedPatientId: 'pat-1',
                patientIds: ['u3', 'pat-1'],
                username: 'karthik@test.com',
                name: 'Karthik Rajan',
                phone: '9876543210',
                email: 'karthik@test.com',
                patientCode: 'PAT001',
              },
            },
          }) as any;
        }
        if (url === 'patient-portal/appointments' && config?.params?.tab === 'upcoming') {
          return Promise.resolve({
            data: {
              status: 'success',
              data: [
                {
                  id: 'appt-dash-up-1',
                  patientId: 'u3',
                  doctorId: 'doc-1',
                  slotId: 'slot-1',
                  scheduledStart: new Date(Date.now() + 86400000).toISOString(),
                  scheduledEnd: new Date(Date.now() + 86400000 + 1800000).toISOString(),
                  date: '03 Dec 2026',
                  time: '10:30 AM',
                  tokenNumber: '#07',
                  purpose: 'Annual Checkup',
                  status: 'confirmed',
                  doctorName: 'Dr. Narendran',
                  doctorSpecialty: 'Medical Oncology',
                  clinicName: 'Annaamalai Cancer Center',
                },
              ],
            },
          }) as any;
        }
        if (url === 'patient-portal/appointments' && config?.params?.tab === 'history') {
          return Promise.resolve({
            data: {
              status: 'success',
              data: [
                {
                  id: 'appt-dash-hist-1',
                  patientId: 'u3',
                  doctorId: 'doc-1',
                  scheduledStart: '2026-11-20T05:00:00.000Z',
                  scheduledEnd: '2026-11-20T05:30:00.000Z',
                  date: '20 Nov 2026',
                  time: '10:30 AM',
                  tokenNumber: '#01',
                  purpose: 'Initial Consultation',
                  status: 'completed',
                  doctorName: 'Dr. Narendran',
                  prescriptionId: 'rx-dash-1',
                },
              ],
            },
          }) as any;
        }
        if (url === 'patient-portal/prescriptions') {
          return Promise.resolve({
            data: { status: 'success', data: [sampleRx] },
          }) as any;
        }
        if (url === 'patient-portal/doctors') {
          return Promise.resolve({
            data: {
              status: 'success',
              data: [
                {
                  id: 'doc-1',
                  name: 'Dr. Narendran',
                  specialization: 'Medical Oncology',
                  qualification: 'MBBS, DM',
                  hospital_name: 'Annaamalai Cancer Center',
                  status: 'ACTIVE',
                  is_active: true,
                },
              ],
            },
          }) as any;
        }
        if (url === `/prescriptions/${sampleRx.id}`) {
          return Promise.resolve({ data: { status: 'success', data: sampleRx } }) as any;
        }
        return Promise.resolve({ data: {} }) as any;
      });

      renderWithProviders(<PatientDashboardPage />);

      await waitFor(() => {
        expect(screen.getByText('Karthik Rajan')).toBeInTheDocument();
      });

      expect(screen.getAllByText('PAT001').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('#RX-2026-555').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Annual Checkup').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('Confirmed').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/Follow-up due: 2026-12-15/i)).toBeInTheDocument();

      // Quick access Book button navigates to doctor's booking page
      fireEvent.click(screen.getByRole('button', { name: /^Book$/i }));
      expect(mockNavigate).toHaveBeenCalledWith('/patient/doctors/doc-1');

      // Recent prescription View button opens exact ViewPrescriptionModal letterhead
      fireEvent.click(screen.getByRole('button', { name: /^View$/i }));
      await waitFor(() => {
        expect(screen.getByText('Prescription Preview')).toBeInTheDocument();
        expect(screen.getByText('Official A4 Letterhead Preview')).toBeInTheDocument();
      });
    });
  });
});
