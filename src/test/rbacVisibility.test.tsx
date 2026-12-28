import { screen, waitFor } from '@testing-library/react';
import { Building2 } from 'lucide-react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  filterNavigationByPermissions,
  NAVIGATION_CATEGORIES,
} from '../components/navigation/navigationConfig';
import { DataView, PrimaryCell } from '../components/ui/DataView';
import { PermissionProvider, usePermission } from '../context/PermissionContext';
import type { Resource } from '../hooks/useResource';
import AllianceDoctorsPage from '../pages/AllianceDoctorsPage';
import DoctorAvailabilityPage from '../pages/DoctorAvailabilityPage';
import Patients from '../pages/Patients';
import api from '../utils/api';
import { withPaging } from './paged';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as unknown as { get: ReturnType<typeof vi.fn> }).get = vi.fn();
  (fn as unknown as { post: ReturnType<typeof vi.fn> }).post = vi.fn();
  (fn as unknown as { put: ReturnType<typeof vi.fn> }).put = vi.fn();
  (fn as unknown as { delete: ReturnType<typeof vi.fn> }).delete = vi.fn();
  return { default: fn };
});

interface SampleRow {
  id: string;
  name: string;
  created_at: string;
}

function PermissionProbe() {
  const { canView, canCreate, canUpdate, canDelete, isLoading } = usePermission();
  if (isLoading) return <div>loading</div>;
  return (
    <div>
      <span data-testid="avail-view">{String(canView('AVAILABILITY'))}</span>
      <span data-testid="avail-create">{String(canCreate('AVAILABILITY'))}</span>
      <span data-testid="avail-update">{String(canUpdate('AVAILABILITY'))}</span>
      <span data-testid="avail-delete">{String(canDelete('AVAILABILITY'))}</span>
      <span data-testid="docs-delete">{String(canDelete('DOCTORS'))}</span>
    </div>
  );
}

describe('RBAC UI Action Visibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps implementations: reset api.get so one test's
    // rbac/portal-modules/me mock cannot leak into the next test.
    vi.mocked(api.get).mockReset();
    localStorage.clear();
  });

  it('enforces exact AVAILABILITY permissions for Doctor without inheriting from DOCTORS or fallback overrides', async () => {
    localStorage.setItem('adminRole', 'DOCTOR');

    vi.mocked(api.get).mockImplementationOnce(withPaging(() => Promise.resolve({
      data: {
        name: 'DOCTOR',
        is_system_role: false,
        permissions: [
          { module_slug: 'AVAILABILITY', can_read: true, can_write: false, can_delete: false },
          { module_slug: 'DOCTORS', can_read: true, can_write: true, can_delete: true },
        ],
      },
    })));

    renderWithProviders(
      <PermissionProvider>
        <PermissionProbe />
      </PermissionProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('avail-view')).toHaveTextContent('true');
    });

    expect(screen.getByTestId('avail-create')).toHaveTextContent('false');
    expect(screen.getByTestId('avail-update')).toHaveTextContent('false');
    expect(screen.getByTestId('avail-delete')).toHaveTextContent('false');
    expect(screen.getByTestId('docs-delete')).toHaveTextContent('true');
  });

  it('completely hides Create, Edit, and Delete controls in DataView when user only has Read permission', async () => {
    localStorage.setItem('adminRole', 'DOCTOR');

    vi.mocked(api.get).mockImplementationOnce(withPaging(() => Promise.resolve({
      data: {
        name: 'DOCTOR',
        is_system_role: false,
        permissions: [
          { module_slug: 'HOSPITALS', can_read: true, can_write: false, can_delete: false },
        ],
      },
    })));

    const resource: Resource<SampleRow> = {
      items: [{ id: 'h-1', name: 'Main Hospital', created_at: '2026-11-01T10:00:00.000Z' }],
      loading: false,
      error: '',
      syncedAt: Date.now(),
      refresh: vi.fn(async () => {}),
    };

    renderWithProviders(
      <PermissionProvider>
        <DataView
          moduleSlug="HOSPITALS"
          title="Hospitals"
          subtitle="Manage hospitals"
          icon={Building2}
          noun="hospital"
          nounPlural="hospitals"
          resource={resource}
          searchPlaceholder="Search..."
          searchFields={(r) => [r.name]}
          facets={[]}
          dateOf={(r) => r.created_at}
          columns={[
            {
              id: 'name',
              header: 'Hospital',
              cell: (r) => <PrimaryCell name={r.name} />,
            },
          ]}
          createLabel="Add Hospital"
          onCreate={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn(async () => {})}
          nameOf={(r) => r.name}
        />
      </PermissionProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Main Hospital')).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: /Add Hospital/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit Main Hospital/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delete Main Hospital/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Select Main Hospital')).not.toBeInTheDocument();
  });

  it('shows Edit but hides Delete in DataView when user has Read and Write without Delete permission', async () => {
    localStorage.setItem('adminRole', 'DOCTOR');

    vi.mocked(api.get).mockImplementationOnce(withPaging(() => Promise.resolve({
      data: {
        name: 'DOCTOR',
        is_system_role: false,
        permissions: [
          { module_slug: 'HOSPITALS', can_read: true, can_write: true, can_delete: false },
        ],
      },
    })));

    const resource: Resource<SampleRow> = {
      items: [{ id: 'h-1', name: 'Main Hospital', created_at: '2026-11-01T10:00:00.000Z' }],
      loading: false,
      error: '',
      syncedAt: Date.now(),
      refresh: vi.fn(async () => {}),
    };

    renderWithProviders(
      <PermissionProvider>
        <DataView
          moduleSlug="HOSPITALS"
          title="Hospitals"
          subtitle="Manage hospitals"
          icon={Building2}
          noun="hospital"
          nounPlural="hospitals"
          resource={resource}
          searchPlaceholder="Search..."
          searchFields={(r) => [r.name]}
          facets={[]}
          dateOf={(r) => r.created_at}
          columns={[
            {
              id: 'name',
              header: 'Hospital',
              cell: (r) => <PrimaryCell name={r.name} />,
            },
          ]}
          createLabel="Add Hospital"
          onCreate={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn(async () => {})}
          nameOf={(r) => r.name}
        />
      </PermissionProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Edit Main Hospital/i })).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: /Add Hospital/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delete Main Hospital/i })).not.toBeInTheDocument();
  });

  it('hides Add, Edit, Delete, and Apply Slot Duration controls on DoctorAvailabilityPage when AVAILABILITY is Read-only', async () => {
    localStorage.setItem('adminRole', 'DOCTOR');

    vi.mocked(api.get).mockImplementation(withPaging((url: string) => {
      if (url.includes('rbac/portal-modules/me')) {
        return Promise.resolve({
          data: {
            name: 'DOCTOR',
            is_system_role: false,
            permissions: [
              { module_slug: 'AVAILABILITY', can_read: true, can_write: false, can_delete: false },
              { module_slug: 'DOCTORS', can_read: true, can_write: true, can_delete: true },
            ],
          },
        });
      }
      if (url === 'doctors') {
        return Promise.resolve({
          data: [
            {
              id: 'doc-1',
              name: 'Dr. Bharathi',
              specialization: 'Haematology',
              hospital_id: 'h-1',
              hospital_name: 'Narendran Hospital',
              branch_name: 'Chennai',
            },
          ],
        });
      }
      if (url === 'branches') {
        return Promise.resolve({
          data: [{ id: 'br-1', name: 'Chennai', hospital_id: 'h-1' }],
        });
      }
      if (url === 'doctor-availability/doctor/doc-1') {
        return Promise.resolve({
          data: [
            {
              id: 'slot-1',
              doctor_id: 'doc-1',
              branch_id: 'br-1',
              branch_name: 'Chennai',
              day_of_week: 'MONDAY',
              start_time: '09:00:00',
              end_time: '17:00:00',
              slot_length: 30,
              status: 'ACTIVE',
            },
          ],
        });
      }
      if (url === 'doctor-availability/doctor/doc-1/blocked-dates') {
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({ data: [] });
    }));

    renderWithProviders(
      <PermissionProvider>
        <DoctorAvailabilityPage />
      </PermissionProvider>,
    );

    await waitFor(
      () => {
        expect(screen.getByText(/9:00 AM/i)).toBeInTheDocument();
      },
      { timeout: 5000 },
    );

    expect(screen.queryByRole('button', { name: /Add Availability Slot/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Block Date \/ Time/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add another session/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save changes/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Starts')).toBeDisabled();
    expect(screen.getByRole('switch', { name: /Open for bookings/i })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^Delete Monday/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /for every day/i }),
    ).not.toBeInTheDocument();
  });

  it('shows Edit and Add but hides Delete controls on DoctorAvailabilityPage when AVAILABILITY has Read and Write only', async () => {
    localStorage.setItem('adminRole', 'DOCTOR');

    vi.mocked(api.get).mockImplementation(withPaging((url: string) => {
      if (url.includes('rbac/portal-modules/me')) {
        return Promise.resolve({
          data: {
            name: 'DOCTOR',
            is_system_role: false,
            permissions: [
              { module_slug: 'AVAILABILITY', can_read: true, can_write: true, can_delete: false },
            ],
          },
        });
      }
      if (url === 'doctors') {
        return Promise.resolve({
          data: [
            {
              id: 'doc-1',
              name: 'Dr. Bharathi',
              specialization: 'Haematology',
              hospital_id: 'h-1',
              hospital_name: 'Narendran Hospital',
              branch_name: 'Chennai',
            },
          ],
        });
      }
      if (url === 'branches') {
        return Promise.resolve({
          data: [{ id: 'br-1', name: 'Chennai', hospital_id: 'h-1' }],
        });
      }
      if (url === 'doctor-availability/doctor/doc-1') {
        return Promise.resolve({
          data: [
            {
              id: 'slot-1',
              doctor_id: 'doc-1',
              branch_id: 'br-1',
              branch_name: 'Chennai',
              day_of_week: 'MONDAY',
              start_time: '09:00:00',
              end_time: '17:00:00',
              slot_length: 30,
              status: 'ACTIVE',
            },
          ],
        });
      }
      if (url === 'doctor-availability/doctor/doc-1/blocked-dates') {
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({ data: [] });
    }));

    renderWithProviders(
      <PermissionProvider>
        <DoctorAvailabilityPage />
      </PermissionProvider>,
    );

    await waitFor(
      () => {
        expect(screen.getByText(/9:00 AM/i)).toBeInTheDocument();
      },
      { timeout: 5000 },
    );

    expect(screen.getByRole('button', { name: /Add Availability Slot/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add another session/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save changes/i })).toBeInTheDocument();
    expect(screen.getByLabelText('Starts')).toBeEnabled();
    expect(screen.queryByRole('button', { name: /^Delete Monday/i })).not.toBeInTheDocument();
  });

  it('distinguishes granular Create vs Update vs Manage permissions in DataView', async () => {
    localStorage.setItem('adminRole', 'DOCTOR');

    vi.mocked(api.get).mockImplementationOnce(withPaging(() => Promise.resolve({
      data: {
        name: 'DOCTOR',
        is_system_role: false,
        permissions: [
          {
            module_slug: 'HOSPITALS',
            can_read: true,
            can_create: false,
            can_update: true,
            can_delete: false,
            can_manage: false,
          },
        ],
      },
    })));

    const resource: Resource<SampleRow> = {
      items: [{ id: 'h-1', name: 'Main Hospital', created_at: '2026-11-01T10:00:00.000Z' }],
      loading: false,
      error: '',
      syncedAt: Date.now(),
      refresh: vi.fn(async () => {}),
    };

    renderWithProviders(
      <PermissionProvider>
        <DataView
          moduleSlug="HOSPITALS"
          title="Hospitals"
          subtitle="Manage hospitals"
          icon={Building2}
          noun="hospital"
          nounPlural="hospitals"
          resource={resource}
          searchPlaceholder="Search..."
          searchFields={(r) => [r.name]}
          facets={[]}
          dateOf={(r) => r.created_at}
          columns={[
            {
              id: 'name',
              header: 'Hospital',
              cell: (r) => <PrimaryCell name={r.name} />,
            },
          ]}
          createLabel="Add Hospital"
          onCreate={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn(async () => {})}
          nameOf={(r) => r.name}
        />
      </PermissionProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Edit Main Hospital/i })).toBeInTheDocument();
    });

    // Update is granted, while Create and Delete remain hidden
    expect(screen.queryByRole('button', { name: /Add Hospital/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delete Main Hospital/i })).not.toBeInTheDocument();
  });

  it('correctly evaluates granular permissions for PATIENT_TIMELINES, MEDICAL_RECORDS, and LOCATIONS', async () => {
    localStorage.setItem('adminRole', 'STAFF');

    vi.mocked(api.get).mockImplementationOnce(withPaging(() => Promise.resolve({
      data: {
        name: 'STAFF',
        is_system_role: false,
        permissions: [
          {
            module_slug: 'PATIENT_TIMELINES',
            can_read: true,
            can_create: false,
            can_update: false,
            can_delete: false,
          },
          {
            module_slug: 'MEDICAL_RECORDS',
            can_read: true,
            can_create: true,
            can_update: false,
            can_delete: false,
          },
          {
            module_slug: 'LOCATIONS',
            can_read: true,
            can_create: true,
            can_update: true,
            can_delete: true,
            can_manage: true,
          },
        ],
      },
    })));

    function NewModulesProbe() {
      const { canView, canCreate, canUpdate, canDelete } = usePermission();
      return (
        <div>
          <span data-testid="timeline-view">{String(canView('PATIENT_TIMELINES', ['PATIENTS']))}</span>
          <span data-testid="timeline-create">{String(canCreate('PATIENT_TIMELINES', ['PATIENTS']))}</span>
          <span data-testid="medrecords-view">{String(canView('MEDICAL_RECORDS', ['PATIENTS']))}</span>
          <span data-testid="medrecords-create">{String(canCreate('MEDICAL_RECORDS', ['PATIENTS']))}</span>
          <span data-testid="medrecords-update">{String(canUpdate('MEDICAL_RECORDS', ['PATIENTS']))}</span>
          <span data-testid="medrecords-delete">{String(canDelete('MEDICAL_RECORDS', ['PATIENTS']))}</span>
          <span data-testid="locations-create">{String(canCreate('LOCATIONS', ['DOCTORS']))}</span>
          <span data-testid="locations-update">{String(canUpdate('LOCATIONS', ['DOCTORS']))}</span>
          <span data-testid="locations-delete">{String(canDelete('LOCATIONS', ['DOCTORS']))}</span>
        </div>
      );
    }

    renderWithProviders(
      <PermissionProvider>
        <NewModulesProbe />
      </PermissionProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('timeline-view')).toHaveTextContent('true');
    });

    expect(screen.getByTestId('timeline-create')).toHaveTextContent('false');
    expect(screen.getByTestId('medrecords-view')).toHaveTextContent('true');
    expect(screen.getByTestId('medrecords-create')).toHaveTextContent('true');
    expect(screen.getByTestId('medrecords-update')).toHaveTextContent('false');
    expect(screen.getByTestId('medrecords-delete')).toHaveTextContent('false');
    expect(screen.getByTestId('locations-create')).toHaveTextContent('true');
    expect(screen.getByTestId('locations-update')).toHaveTextContent('true');
    expect(screen.getByTestId('locations-delete')).toHaveTextContent('true');
  });

  it('does not leak permissions from parent or fallback slugs when a module permission is not assigned', async () => {
    localStorage.setItem('adminRole', 'NURSE');

    vi.mocked(api.get).mockImplementationOnce(withPaging(() => Promise.resolve({
      data: {
        name: 'NURSE',
        is_system_role: false,
        permissions: [
          {
            module_slug: 'PATIENTS',
            can_read: true,
            can_create: true,
            can_update: false,
            can_delete: false,
          },
          {
            module_slug: 'DOCTORS',
            can_read: true,
            can_create: false,
            can_update: true,
            can_delete: false,
          },
        ],
      },
    })));

    function StrictProbe() {
      const { canView, canCreate, canUpdate, canDelete } = usePermission();
      return (
        <div>
          <span data-testid="direct-patients-view">{String(canView('PATIENTS'))}</span>
          <span data-testid="direct-doctors-view">{String(canView('DOCTORS'))}</span>
          <span data-testid="fb-timeline-view">{String(canView('PATIENT_TIMELINES', ['PATIENTS']))}</span>
          <span data-testid="fb-timeline-create">{String(canCreate('PATIENT_TIMELINES', ['PATIENTS']))}</span>
          <span data-testid="fb-medrec-view">{String(canView('MEDICAL_RECORDS', ['PATIENTS']))}</span>
          <span data-testid="fb-medrec-update">{String(canUpdate('MEDICAL_RECORDS', ['PATIENTS']))}</span>
          <span data-testid="fb-loc-view">{String(canView('LOCATIONS', ['DOCTORS']))}</span>
          <span data-testid="fb-loc-update">{String(canUpdate('LOCATIONS', ['DOCTORS']))}</span>
          <span data-testid="fb-loc-delete">{String(canDelete('LOCATIONS', ['DOCTORS']))}</span>
        </div>
      );
    }

    renderWithProviders(
      <PermissionProvider>
        <StrictProbe />
      </PermissionProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('direct-patients-view')).toHaveTextContent('true');
    });

    expect(screen.getByTestId('direct-doctors-view')).toHaveTextContent('true');
    expect(screen.getByTestId('fb-timeline-view')).toHaveTextContent('false');
    expect(screen.getByTestId('fb-timeline-create')).toHaveTextContent('false');
    expect(screen.getByTestId('fb-medrec-view')).toHaveTextContent('false');
    expect(screen.getByTestId('fb-medrec-update')).toHaveTextContent('false');
    expect(screen.getByTestId('fb-loc-view')).toHaveTextContent('false');
    expect(screen.getByTestId('fb-loc-update')).toHaveTextContent('false');
    expect(screen.getByTestId('fb-loc-delete')).toHaveTextContent('false');
  });

  it('hides Edit, Create, Delete, and Settings in AllianceDoctorsPage when Doctor role only has Read permission on ALLIANCE_DOCTORS', async () => {
    localStorage.setItem('adminRole', 'Doctor');

    vi.mocked(api.get).mockImplementation(withPaging((url: string) => {
      if (url.includes('rbac/portal-modules/me')) {
        return Promise.resolve({
          data: {
            name: 'Doctor',
            is_system_role: false,
            permissions: [
              {
                module_slug: 'DOCTORS',
                can_read: true,
                can_create: true,
                can_update: true,
                can_delete: true,
                can_manage: true,
              },
              {
                module_slug: 'ALLIANCE_DOCTORS',
                can_read: true,
                can_create: false,
                can_update: false,
                can_delete: false,
                can_manage: false,
              },
            ],
          },
        });
      }
      if (url.includes('alliances/doctors')) {
        return Promise.resolve({
          data: [
            {
              id: 'ad-1',
              name: 'Dr. Kavitha Rao',
              category: 'Oncologist',
              specialization: 'Medical Oncology',
              qualification: 'MD, DM',
              hospital_clinic_name: 'City Cancer Institute',
              mobile_number: '9876543210',
              email: 'kavitha@example.com',
              city: 'Chennai',
              status: 'ACTIVE',
              created_at: new Date().toISOString(),
            },
          ],
        });
      }
      return Promise.resolve({ data: [] });
    }));

    renderWithProviders(
      <PermissionProvider>
        <AllianceDoctorsPage />
      </PermissionProvider>,
    );

    expect(await screen.findByText(/Dr\.\s*Kavitha Rao/i)).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: /add alliance doctor/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Settings' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
    expect(screen.getAllByTitle('View Doctor Details').length).toBeGreaterThan(0);
  });

  it('hides Patient Settings and mutation buttons on Patients page when role has Read-only access', async () => {
    localStorage.setItem('adminRole', 'FrontDesk');

    vi.mocked(api.get).mockImplementation(withPaging((url: string) => {
      if (url.includes('rbac/portal-modules/me')) {
        return Promise.resolve({
          data: {
            name: 'FrontDesk',
            is_system_role: false,
            permissions: [
              {
                module_slug: 'PATIENTS',
                can_read: true,
                can_create: false,
                can_update: false,
                can_delete: false,
                can_manage: false,
              },
            ],
          },
        });
      }
      if (url === 'patients') {
        return Promise.resolve({
          data: [
            {
              id: 'pat-1',
              patient_id: 'PAT-001',
              name: 'Arun Kumar',
              phone: '9988776655',
              email: 'arun@example.com',
              status: 'ACTIVE',
              created_at: new Date().toISOString(),
            },
          ],
        });
      }
      return Promise.resolve({ data: [] });
    }));

    renderWithProviders(
      <PermissionProvider>
        <Patients />
      </PermissionProvider>,
    );

    expect(await screen.findByText(/Arun Kumar/i)).toBeInTheDocument();

    expect(screen.queryByRole('button', { name: /new patient/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /patient settings/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
  });

  it('excludes explicitly denied navigation modules even when fallback slugs are allowed', () => {
    const filtered = filterNavigationByPermissions(
      NAVIGATION_CATEGORIES,
      ['DOCTORS', 'HOSPITALS'],
      false,
      ['ALLIANCE_DOCTORS'],
    );
    const networkCategory = filtered.find((c) => c.key === 'network');
    const allianceNav = networkCategory?.modules.find((m) => m.slug === 'ALLIANCE_DOCTORS');
    expect(allianceNav).toBeUndefined();
  });
});

