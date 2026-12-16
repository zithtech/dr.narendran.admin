import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ExistingPatientDrawer } from '../components/ExistingPatientDrawer';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const visit = (id: string, date: string) => ({
  id,
  patient_id: 'p1',
  visit_date: date,
  doctor_name: 'Dr. Sample',
  department: null,
  diagnosis: null,
  symptoms: null,
  treatment_details: null,
  consultation_notes: null,
  documents: [],
});
const detail = {
  patient: {
    id: 'p1',
    patient_id: 'EP_001',
    name: 'Sample Patient',
    phone: '9876543210',
    email: null,
    gender: 'FEMALE',
  },
  previous_visits: [visit('v2', '2026-11-03'), visit('v1', '2026-08-10')],
  medical_documents: [],
};

const renderDrawer = async () => {
  renderWithProviders(<ExistingPatientDrawer open patientId="p1" onClose={vi.fn()} />);
  await screen.findByText('9876543210');
};

describe('ExistingPatientDrawer', { timeout: 30000 }, () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: detail });
    vi.mocked(api.put).mockResolvedValue({ data: {} });
  });

  it('saves an edited name and returns to the view', async () => {
    await renderDrawer();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Patient' }));
    fireEvent.change(await screen.findByDisplayValue('Sample Patient'), {
      target: { value: 'New Name' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    const [url, body] = vi.mocked(api.put).mock.calls[0]!;
    expect(url).toBe('/patients/existing/p1');
    expect(body).toMatchObject({ name: 'New Name', phone: '9876543210', email: null });
    expect(await screen.findByRole('button', { name: 'Edit Patient' })).toBeInTheDocument();
  });

  it('drops what was typed when editing is cancelled', async () => {
    await renderDrawer();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Patient' }));
    fireEvent.change(await screen.findByDisplayValue('Sample Patient'), {
      target: { value: 'Oops' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit Patient' }));
    expect(await screen.findByDisplayValue('Sample Patient')).toBeInTheDocument();
    expect(api.put).not.toHaveBeenCalled();
  });

  it('lists the visits and opens the visit form', async () => {
    await renderDrawer();
    fireEvent.click(screen.getByRole('tab', { name: /Previous Visit/ }));
    expect(await screen.findByText('Previous Visits (2)')).toBeInTheDocument();
    expect(screen.getByText('Most recent')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add Visit' }));
    expect(await screen.findByRole('button', { name: 'Save Visit' })).toBeInTheDocument();
  });
});
