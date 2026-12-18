import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PatientOwnProfile } from '../api/patientPortalApi';
import { SubNavbar } from '../components/navigation/SubNavbar';
import PatientProfilePage from '../pages/patient/PatientProfilePage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

const { navigate, canView } = vi.hoisted(() => ({ navigate: vi.fn(), canView: vi.fn() }));

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
vi.mock('react-router', async (original) => ({
  ...(await original<typeof import('react-router')>()),
  useNavigate: () => navigate,
}));
vi.mock('../context/PermissionContext', async (original) => ({
  ...(await original<typeof import('../context/PermissionContext')>()),
  usePermission: () => ({ canView }),
}));

const profile: PatientOwnProfile = {
  id: 'p1',
  patient_code: 'PAT-001',
  name: 'Asha Kumar',
  phone: '9876543210',
  email: 'asha@example.com',
  date_of_birth: '1990-05-15',
  gender: 'female',
  marital_status: 'SINGLE',
  occupation: null,
  blood_group: 'B+',
  height_cm: '160.00',
  weight_kg: '55.50',
  address: '12 Lake Road, Chennai',
  address_line_1: '12 Lake Road',
  address_line_2: null,
  city: 'Chennai',
  state: 'Tamil Nadu',
  pincode: '600040',
  profile_image_url: null,
  status: 'ACTIVE',
  hospital_name: 'City Hospital',
  branch_name: 'North',
  created_at: '2026-01-10T06:00:00Z',
  emergency_contact: { name: 'Ravi', relation: 'Brother', phone: '9000000001' },
};

const HOUR = 3_600_000;
const appointment = (id: string, status: string, startsIn: number) => ({
  id,
  status,
  doctorId: 'd1',
  doctorName: `Dr. ${id}`,
  date: '20 Dec 2026',
  time: '10:00 AM',
  purpose: 'Review',
  scheduledStart: new Date(Date.now() + startsIn).toISOString(),
  scheduledEnd: new Date(Date.now() + startsIn + HOUR).toISOString(),
});

function serve(own: PatientOwnProfile | null) {
  let currentOwn = own;
  let profileGetHandler: (() => Promise<{ data: { status: string; data: unknown } }>) | null = null;
  vi.mocked(api.get).mockImplementation((url: string, config) => {
    if (url === 'patient-portal/profile' && profileGetHandler) {
      return profileGetHandler();
    }
    let data: unknown = [];
    if (url === 'patient-portal/me') {
      data = { name: 'asha.login', email: 'login@example.com', phone: null };
    } else if (url === 'patient-portal/profile') {
      data = currentOwn;
    } else if (url === 'patient-portal/appointments') {
      data =
        (config?.params as { tab?: string } | undefined)?.tab === 'upcoming'
          ? [appointment('Later', 'confirmed', 5 * HOUR), appointment('Sooner', 'scheduled', HOUR)]
          : [
              appointment('Done', 'completed', -50 * HOUR),
              appointment('Off', 'cancelled', -9 * HOUR),
            ];
    } else if (url === 'patient-portal/prescriptions') {
      data = [{ id: 'rx1' }];
    }
    return Promise.resolve({ data: { status: 'success', data } });
  });
  return {
    setProfile: (next: PatientOwnProfile | null) => {
      currentOwn = next;
    },
    onProfileGetOnce: (handler: () => Promise<{ data: { status: string; data: unknown } }>) => {
      profileGetHandler = async () => {
        profileGetHandler = null;
        return handler();
      };
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** The figure of one summary card. */
const count = (label: string) =>
  screen.getByText(label).closest('li')?.querySelector('.tabular-nums');

describe('PatientProfilePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    canView.mockReturnValue(true);
    serve(profile);
  });

  it('shows the patient record, the counts and the next appointments first', async () => {
    renderWithProviders(<PatientProfilePage />);
    expect(await screen.findByRole('heading', { name: 'Asha Kumar' })).toBeInTheDocument();
    expect(screen.getByText('PAT-001')).toBeInTheDocument();
    expect(screen.getByText('B+')).toBeInTheDocument();
    expect(screen.getByText('160 cm')).toBeInTheDocument();
    expect(screen.getByText('Female')).toBeInTheDocument();
    expect(screen.getByText('City Hospital')).toBeInTheDocument();
    expect(screen.getByText('Ravi')).toBeInTheDocument();

    await waitFor(() => expect(count('Total Appointments')).toHaveTextContent('4'));
    expect(count('Upcoming Scheduled')).toHaveTextContent('2');
    expect(count('Completed Consultations')).toHaveTextContent('1');
    expect(count('Cancelled / No-show')).toHaveTextContent('1');
    expect(screen.getAllByText(/^Dr\. /).map((e) => e.textContent)).toEqual([
      'Dr. Sooner',
      'Dr. Later',
    ]);
    // Phone and email identify the patient's records, so they cannot be edited here.
    expect(screen.queryByRole('button', { name: /edit (email|phone)/i })).toBeNull();
  });

  it('saves personal details, clearing emptied fields, and shows the saved record', async () => {
    const server = serve(profile);
    const saved = { ...profile, marital_status: 'MARRIED', occupation: 'Teacher' };
    vi.mocked(api.put).mockImplementation(async () => {
      server.setProfile(saved);
      return { data: { data: saved } };
    });
    renderWithProviders(<PatientProfilePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Personal Details' }));
    fireEvent.change(screen.getByLabelText('Date of Birth'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Marital Status'), { target: { value: 'MARRIED' } });
    fireEvent.change(screen.getByLabelText('Occupation'), { target: { value: ' Teacher ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(await screen.findByText('Teacher')).toBeInTheDocument();
    expect(api.put).toHaveBeenCalledWith('patient-portal/profile', {
      date_of_birth: null,
      gender: 'FEMALE',
      marital_status: 'MARRIED',
      occupation: 'Teacher',
    });
  });

  it('prevents an older delayed save response from overwriting a newer photo update and refreshes authoritatively', async () => {
    const server = serve(profile);
    const putDeferred = deferred<{ data: { data: PatientOwnProfile } }>();
    const postDeferred = deferred<{ data: { data: PatientOwnProfile } }>();
    const refreshDeferred = deferred<{ data: { status: string; data: PatientOwnProfile } }>();

    vi.mocked(api.put).mockReturnValueOnce(putDeferred.promise);
    vi.mocked(api.post).mockReturnValueOnce(postDeferred.promise);

    const { container } = renderWithProviders(<PatientProfilePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Personal Details' }));
    fireEvent.change(screen.getByLabelText('Occupation'), { target: { value: 'Surgeon' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['img'], 'avatar.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(api.put).toHaveBeenCalledTimes(1);
      expect(api.post).toHaveBeenCalledTimes(1);
    });

    // Newer photo mutation completes first and updates screen immediately.
    const withPhoto: PatientOwnProfile = {
      ...profile,
      profile_image_url: 'https://cdn.example/new.jpg',
    };
    postDeferred.resolve({ data: { data: withPhoto } });

    await waitFor(() => {
      expect(screen.getByRole('img', { name: 'Asha Kumar' })).toHaveAttribute(
        'src',
        'https://cdn.example/new.jpg',
      );
    });

    // Prepare authoritative GET after both mutations settle so we can inspect state right
    // after the stale PUT response arrives, before refresh settles.
    server.onProfileGetOnce(() => refreshDeferred.promise);

    // Delayed older PUT response (missing the new photo) resolves second — must not wipe out photo.
    putDeferred.resolve({
      data: {
        data: {
          ...profile,
          occupation: 'Surgeon',
          profile_image_url: null,
        },
      },
    });

    await waitFor(() => {
      const profileGetCount = vi
        .mocked(api.get)
        .mock.calls.filter(([url]) => url === 'patient-portal/profile').length;
      expect(profileGetCount).toBe(2);
    });
    expect(screen.getByRole('img', { name: 'Asha Kumar' })).toHaveAttribute(
      'src',
      'https://cdn.example/new.jpg',
    );

    // Authoritative server refresh converges both edits on screen.
    refreshDeferred.resolve({
      data: {
        status: 'success',
        data: {
          ...profile,
          occupation: 'Surgeon',
          profile_image_url: 'https://cdn.example/new.jpg',
        },
      },
    });

    expect(await screen.findByText('Surgeon')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Asha Kumar' })).toHaveAttribute(
      'src',
      'https://cdn.example/new.jpg',
    );
  });

  it('keeps the form open with the reason when a save is refused', async () => {
    vi.mocked(api.put).mockRejectedValue({
      isAxiosError: true,
      response: { status: 400, data: { error: 'Contact name is required' } },
    });
    renderWithProviders(<PatientProfilePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Emergency Contact' }));
    fireEvent.change(screen.getByLabelText('Contact Name'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText('Contact name is required')).toBeInTheDocument();
    expect(screen.getByLabelText('Contact Phone')).toHaveValue('9000000001');
  });

  it('explains an unlinked login and offers nothing to edit', async () => {
    serve(null);
    renderWithProviders(<PatientProfilePage />);
    expect(await screen.findByText('No patient record linked yet')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'asha.login' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit|photo/i })).toBeNull();
  });

  it('does not request modules the role cannot view', async () => {
    canView.mockReturnValue(false);
    renderWithProviders(<PatientProfilePage />);
    await screen.findByRole('heading', { name: 'Asha Kumar' });
    expect(screen.queryByText('Appointment Summary')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Book Appointment' })).toBeNull();
    expect(vi.mocked(api.get).mock.calls.map(([url]) => url)).toEqual([
      'patient-portal/me',
      'patient-portal/profile',
    ]);
  });

  it.each([
    ['Patient', '/patient/profile'],
    ['Doctor', '/doctor/profile'],
  ])('opens the %s profile from the sidebar', (role, path) => {
    renderWithProviders(
      <SubNavbar
        activeCategory={null}
        activeModule={null}
        onSelectModule={vi.fn()}
        currentRole={role}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: `${role} Profile` }));
    expect(navigate).toHaveBeenCalledWith(path);
  });
});
