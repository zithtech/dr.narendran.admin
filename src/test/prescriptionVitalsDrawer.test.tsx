import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PermissionProvider } from '../context/PermissionContext';
import CreatePrescriptionModal from '../features/prescriptions/components/CreatePrescriptionModal';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  Object.assign(fn, { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() });
  return { default: fn };
});

const patient = { id: 'p1', patient_id: 'PT-1', name: 'Ravi Kumar' };
const savedVitals = {
  blood_pressure: '130/85',
  blood_sugar: '110 mg/dL',
  body_temperature: '98.6 °F',
  height_cm: 172,
  weight_kg: 68,
  blood_group: 'O +ve',
};

function serve(vitals: object) {
  vi.mocked(api.get).mockImplementation((url: string) => {
    if (url.includes('rbac/portal-modules/me'))
      return Promise.resolve({
        data: {
          name: 'DOCTOR',
          is_system_role: false,
          permissions: [
            {
              module_slug: 'PRESCRIPTIONS',
              can_read: true,
              can_create: true,
              can_update: true,
              can_delete: false,
              can_manage: false,
            },
          ],
        },
      });
    if (url === 'patients/p1') return Promise.resolve({ data: { ...patient, ...vitals } });
    if (url === 'doctors') return Promise.resolve({ data: [{ id: 'd1', name: 'Dr. Asha' }] });
    if (url === '/medicines' || url === 'medicines')
      return Promise.resolve({ data: { medicines: [] } });
    return Promise.resolve({ data: [] });
  });
  vi.mocked(api.post).mockResolvedValue({ data: { data: { id: 'rx1' } } });
}

const open = async () => {
  renderWithProviders(
    <PermissionProvider>
      <CreatePrescriptionModal
        open
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        preselectedPatient={patient}
        appointmentDoctorId="d1"
      />
    </PermissionProvider>,
  );
  await waitFor(() => expect(screen.getByLabelText('Systolic (mmHg)')).toHaveValue('130'));
};

const field = (name: string) => screen.getByLabelText(name);
const type = (name: string, value: string) => {
  fireEvent.focus(field(name));
  fireEvent.change(field(name), { target: { value } });
  fireEvent.blur(field(name));
};
const addMedicine = () =>
  fireEvent.change(document.querySelector<HTMLInputElement>('.rx-select-compact input')!, {
    target: { value: 'Paracetamol 650' },
  });
const save = () => fireEvent.click(screen.getByRole('button', { name: /Save Prescription/ }));
const posted = () =>
  vi.mocked(api.post).mock.calls.find(([url]) => url === '/prescriptions')?.[1] as
    { vitals: Record<string, unknown> } | undefined;

describe('Prescription drawer: patient vitals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('adminRole', 'DOCTOR');
  });

  it("shows the patient's saved vitals in their own fields and units", async () => {
    serve(savedVitals);
    await open();
    expect(field('Diastolic (mmHg)')).toHaveValue('85');
    expect(field('Blood Sugar (mg/dL)')).toHaveValue('110');
    expect(field('Body Temperature (°F)')).toHaveValue('98.6');
    expect(field('Temperature unit')).toHaveValue('F');
    expect(field('Height (cm)')).toHaveValue('172');
    expect(field('Weight (kg)')).toHaveValue('68');
    expect(screen.getByRole('combobox', { name: 'Blood Group' })).toHaveValue('O+');
  });

  it('takes digits only in number fields, and says so', async () => {
    serve(savedVitals);
    await open();
    fireEvent.change(field('Height (cm)'), { target: { value: '17a' } });
    expect(field('Height (cm)')).toHaveValue('172');
    expect(screen.getByText(/Numbers only/)).toBeInTheDocument();
  });

  it('shows an invalid reading under its field and does not save it', async () => {
    serve(savedVitals);
    await open();
    type('Systolic (mmHg)', '80');
    type('Diastolic (mmHg)', '90');
    expect(screen.getByText('Systolic must be higher than diastolic.')).toBeInTheDocument();
    addMedicine();
    save();
    await waitFor(() => expect(field('Systolic (mmHg)')).toHaveFocus());
    expect(posted()).toBeUndefined();
  });

  it('saves an unusual reading only once it is confirmed, with every unit', async () => {
    serve(savedVitals);
    await open();
    type('Blood Sugar (mg/dL)', '420');
    expect(screen.getAllByText(/Blood sugar 420 mg\/dL is unusual/).length).toBeGreaterThan(0);
    addMedicine();
    save();
    expect(await screen.findByText(/Confirm the readings above/)).toBeInTheDocument();
    expect(posted()).toBeUndefined();

    fireEvent.click(screen.getByRole('checkbox', { name: /confirm it is correct/ }));
    save();
    await waitFor(() => expect(posted()).toBeDefined());
    expect(posted()!.vitals).toMatchObject({
      blood_pressure: '130/85 mmHg',
      blood_sugar: '420 mg/dL',
      body_temperature: '98.6 °F',
      height_cm: 172,
      weight_kg: 68,
      blood_group: 'O+',
    });
  });

  it('keeps a saved value it cannot read, unchanged', async () => {
    serve({ ...savedVitals, blood_pressure: 'normal' });
    renderWithProviders(
      <PermissionProvider>
        <CreatePrescriptionModal
          open
          onClose={vi.fn()}
          onSuccess={vi.fn()}
          preselectedPatient={patient}
          appointmentDoctorId="d1"
        />
      </PermissionProvider>,
    );
    expect(await screen.findByText(/Saved earlier as “normal”/)).toBeInTheDocument();
    expect(field('Systolic (mmHg)')).toHaveValue('');
    addMedicine();
    save();
    await waitFor(() => expect(posted()).toBeDefined());
    expect(posted()!.vitals).toMatchObject({ blood_pressure: 'normal' });
  });
});
