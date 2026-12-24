import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { existingPatientsApi } from '../api/existingPatientsApi';
import {
  filterNavigationByPermissions,
  findActiveNavigation,
  NAVIGATION_CATEGORIES,
  navPages,
} from '../components/navigation/navigationConfig';
import { INITIAL_MODULES } from '../components/RoleModal';
import BedBookingModal from '../features/wards/components/BedBookingModal';
import ExistingPatientsPage from '../pages/ExistingPatientsPage';
import Patients from '../pages/Patients';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

const { mayCreate } = vi.hoisted(() => ({ mayCreate: vi.fn() }));

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock('../context/PermissionContext', async (original) => ({
  ...(await original<typeof import('../context/PermissionContext')>()),
  usePermission: () => ({
    canView: () => true,
    canCreate: mayCreate,
    canUpdate: () => true,
    canDelete: () => true,
    canManage: () => false,
  }),
}));

const ravi = {
  id: 'p1',
  name: 'Ravi',
  phone: '9000000001',
  email: null,
  gender: 'Male',
  date_of_birth: null,
  blood_group: 'O+',
  patient_code: 'PT-1',
  patient_id: null,
  hospital_id: 'h1',
  hospital_name: 'City Hospital',
  branch_id: null,
  branch_name: null,
  status: 'ACTIVE',
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};
const sita = { ...ravi, id: 'p2', name: 'Sita', patient_code: 'PT-2', status: 'INACTIVE' };

/** The patient as the admission wizard lists it: active and with no open admission. */
const raviToAdmit = {
  id: 'p1',
  name: 'Ravi',
  phone: '9000000001',
  gender: 'Male',
  date_of_birth: null,
  patient_code: 'PT-1',
  blood_group: 'O+',
  branch_id: null,
  branch_name: null,
};

const wizardRoutes: Record<string, unknown> = {
  'rooms/hospitals': [{ id: 'h1', name: 'City Hospital', hospital_code: null }],
  'rooms/branches': [
    {
      id: 'b1',
      name: 'North',
      branch_code: null,
      hospital_id: 'h1',
      hospital_name: 'City Hospital',
    },
  ],
  'bed-bookings/patients?hospital_id=h1': [raviToAdmit],
  'bed-bookings/doctors?branch_id=b1': [],
  'bed-bookings/nurses?branch_id=b1': [],
};

/** Answers GETs by their exact URL; anything else is an empty list. */
function serve(routes: Record<string, unknown>) {
  vi.mocked(api.get).mockImplementation((url: string) =>
    Promise.resolve({ data: url in routes ? routes[url] : [] }),
  );
}

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));
const rangeInputs = () => {
  const from = screen.getByLabelText(/date range/);
  return { from, to: document.getElementById(`${from.id}_to`)! };
};
const typeDate = (input: HTMLElement, value: string) => {
  fireEvent.mouseDown(input);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.keyDown(input, { key: 'Enter' });
};

const clinical = (slugs?: string[]) =>
  (slugs
    ? filterNavigationByPermissions(NAVIGATION_CATEGORIES, slugs, false)
    : NAVIGATION_CATEGORIES
  ).find((c) => c.key === 'clinical')!;
const childrenOf = (name: string, slugs?: string[]) =>
  clinical(slugs)
    .modules.find((m) => m.name === name)
    ?.children?.map((c) => [c.name, c.path]);

describe('Bed Booking from the Patients module', { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mayCreate.mockReturnValue(true);
  });

  it('lists Bed Booking under Patients as well as under Admission', () => {
    expect(childrenOf('Patients')).toContainEqual(['Bed Booking', '/patients/bed-booking']);
    expect(childrenOf('Admission')).toContainEqual(['Bed Booking', '/bed-bookings']);
    // Each page belongs to the menu it was opened from.
    expect(
      findActiveNavigation('/patients/bed-booking', NAVIGATION_CATEGORIES).activeModule?.name,
    ).toBe('Patients');
    expect(findActiveNavigation('/bed-bookings', NAVIGATION_CATEGORIES).activeModule?.name).toBe(
      'Admission',
    );
  });

  it('shows it only to users who may see Bed Booking, and keeps one permission for it', () => {
    expect(childrenOf('Patients', ['PATIENTS'])?.map(([name]) => name)).not.toContain(
      'Bed Booking',
    );
    expect(childrenOf('Patients', ['PATIENTS', 'BED_BOOKINGS'])?.map(([name]) => name)).toContain(
      'Bed Booking',
    );
    // The role editor lists the Bed Booking permission once, as the Admission page.
    const listed = INITIAL_MODULES.filter((m) => m.slug === 'BED_BOOKINGS');
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      name: 'Bed Booking',
      description: 'Patient admissions, discharges & bed bookings',
    });
    const pages = NAVIGATION_CATEGORIES.flatMap((c) => navPages(c.modules));
    expect(pages.filter((p) => p.slug === 'BED_BOOKINGS').map((p) => p.path)).toEqual([
      '/bed-bookings',
    ]);
  });

  it('books a bed for the patient of a row, in the Admission wizard', async () => {
    serve({ patients: [ravi, sita], ...wizardRoutes });
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    renderWithProviders(<Patients />);

    // Active patients only: an inactive one cannot be admitted.
    fireEvent.click(await screen.findByRole('button', { name: 'Book bed for Ravi' }));
    expect(screen.queryByRole('button', { name: 'Book bed for Sita' })).toBeNull();

    // The wizard starts with Ravi, their hospital and branch chosen.
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Book a bed for Ravi/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Patient')).toHaveValue('p1'));
    expect(screen.getByLabelText('Hospital')).toHaveValue('h1');
    expect(screen.getByLabelText('Branch')).toHaveValue('b1');
    // The patient's details are shown, as when they are picked from the list.
    expect(await within(dialog).findByText('O+')).toBeInTheDocument();
    next();

    fireEvent.click(screen.getByRole('button', { name: /^Add to To Admit/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Elective/ }));
    typeDate(rangeInputs().from, '30 Dec 2098, 09:00');
    typeDate(rangeInputs().to, '01 Jan 2099, 12:00');
    next();
    fireEvent.click(screen.getByRole('button', { name: 'Add to To Admit' }));

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.post).mock.calls[0]).toEqual([
      'bed-bookings',
      expect.objectContaining({ mode: 'request', branch_id: 'b1', patient_id: 'p1' }),
    ]);
    expect(await screen.findByText('Added to the To Admit list: Ravi')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('books a bed for an existing patient too, with their hospital and branch', async () => {
    serve(wizardRoutes);
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    const existing = {
      ...ravi,
      patient_id: 'PT-1',
      address: null,
      address_line_1: null,
      address_line_2: null,
      city: null,
      state: null,
      pincode: null,
      total_previous_visits: 2,
      last_visit_date: '2026-11-20',
    };
    vi.spyOn(existingPatientsApi, 'list').mockResolvedValue({
      items: [
        existing,
        { ...existing, id: 'p2', name: 'Sita', patient_id: 'PT-2', status: 'INACTIVE' },
      ],
      total: 2,
      page: 1,
      limit: 100,
      totalPages: 1,
    });
    renderWithProviders(<ExistingPatientsPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Book bed for Ravi' }));
    expect(screen.queryByRole('button', { name: 'Book bed for Sita' })).toBeNull();
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Book a bed for Ravi/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Patient')).toHaveValue('p1'));
    expect(screen.getByLabelText('Hospital')).toHaveValue('h1');
    expect(await within(dialog).findByText('O+')).toBeInTheDocument();
    next();

    fireEvent.click(screen.getByRole('button', { name: /^Add to To Admit/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Elective/ }));
    typeDate(rangeInputs().from, '30 Dec 2098, 09:00');
    typeDate(rangeInputs().to, '01 Jan 2099, 12:00');
    next();
    fireEvent.click(screen.getByRole('button', { name: 'Add to To Admit' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.post).mock.calls[0]?.[1]).toMatchObject({
      mode: 'request',
      patient_id: 'p1',
    });
    expect(await screen.findByText('Added to the To Admit list: Ravi')).toBeInTheDocument();
  });

  it('offers no Book Bed without the Bed Booking create permission', async () => {
    mayCreate.mockImplementation((slug: string) => slug !== 'BED_BOOKINGS');
    serve({ patients: [ravi] });
    renderWithProviders(<Patients />);
    expect(await screen.findByText('Ravi')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Book bed for Ravi' })).toBeNull();
  });

  it('says so when the patient already has an open admission', async () => {
    serve({ ...wizardRoutes, 'bed-bookings/patients?hospital_id=h1': [] });
    renderWithProviders(
      <BedBookingModal
        booking={null}
        patient={{ id: 'p1', name: 'Ravi', hospitalId: 'h1', branchId: null }}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    const text =
      'Ravi already has an open admission (admitted or on the To Admit list). Open it from Bed Booking.';
    expect(await screen.findByText(text)).toBeInTheDocument();
    next();
    // Still on the first step: the booking cannot go on.
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('Patient');
    expect(screen.getAllByText(text).length).toBeGreaterThan(1);
  });
});
