import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LabDashboardPage from '../pages/client/LabDashboardPage';
import LabReportsPage from '../pages/client/LabReportsPage';
import LabServicesPage from '../pages/client/LabServicesPage';
import LabUpcomingTestsPage from '../pages/client/LabUpcomingTestsPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  Object.assign(fn, { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() });
  return { default: fn };
});

/** The open drawer, checked to be the Web App's view drawer (the one of Client Portals). */
async function viewDrawer(name: string) {
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveClass('profile-drawer');
  expect(within(dialog).getByText(name, { selector: '.profile-name' })).toBeInTheDocument();
  return within(dialog);
}

const service = {
  id: 'svc-1',
  name: 'Complete Blood Count',
  service_code: 'CBC-1',
  category: 'Hematology',
  sample_type: 'Serum',
  price: 450,
  status: 'ACTIVE',
  created_at: '2026-11-01T10:00:00.000Z',
  description: 'Fasting not needed',
};

describe('Client Portal view drawers use the Web App view drawer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('Dashboard: a recent service', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        lab: { id: 'lab-1', name: 'Acme Diagnostics', status: 'ACTIVE' },
        profileCompletion: 50,
        checklist: [],
        totalServices: 1,
        recentServices: [service],
      },
    });
    renderWithProviders(<LabDashboardPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'View Investigation Details' }));

    const drawer = await viewDrawer('Complete Blood Count');
    expect(drawer.getByText('Service details')).toBeInTheDocument();
    expect(drawer.getByText('Fasting not needed')).toBeInTheDocument();
    expect(drawer.getByRole('button', { name: 'Manage in Catalog' })).toBeInTheDocument();
    fireEvent.click(drawer.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('Services & Tests: the View button of a row', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [service] });
    renderWithProviders(<LabServicesPage />);
    fireEvent.click(
      (await screen.findAllByRole('button', { name: 'View Complete Blood Count' }))[0]!,
    );

    const drawer = await viewDrawer('Complete Blood Count');
    expect(drawer.getByText('Catalog record')).toBeInTheDocument();
    expect(drawer.getByText('Fasting not needed')).toBeInTheDocument();
    expect(drawer.getByRole('button', { name: /Edit service/ })).toBeInTheDocument();
  });

  it('Services & Tests: clicking a row opens the view drawer, and Edit there opens the form', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [service] });
    renderWithProviders(<LabServicesPage />);
    const cell = (await screen.findAllByText('Hematology'))[0]!;
    fireEvent.click(cell.closest('tr') ?? cell);

    const drawer = await viewDrawer('Complete Blood Count');
    expect(screen.queryByRole('button', { name: /Update Diagnostic Service/ })).toBeNull();
    fireEvent.click(drawer.getByRole('button', { name: /Edit service/ }));
    expect(await screen.findByDisplayValue('Complete Blood Count')).toBeInTheDocument();
  });

  it('Services & Tests: clicking the service name opens the view drawer too', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [service] });
    renderWithProviders(<LabServicesPage />);
    fireEvent.click((await screen.findAllByText('Complete Blood Count'))[0]!);
    await viewDrawer('Complete Blood Count');
    expect(screen.queryByDisplayValue('Complete Blood Count')).toBeNull();
  });

  it('Upcoming Tests: a row, with the patient contacts first', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: [
        {
          id: 'plt-1',
          patient_id: 'PA_0001',
          patient_name: 'Asha Kumar',
          patient_phone: '9876543210',
          doctor_name: 'Dr. Meena',
          doctor_specialization: 'Cardiology',
          test_name: 'Lipid Profile',
          prescription_date: '2026-12-01',
          scheduled_date: '2026-12-20',
          status: 'Scheduled',
          instructions: 'Fasting for 12 hours',
        },
      ],
    });
    renderWithProviders(<LabUpcomingTestsPage />);
    fireEvent.click((await screen.findAllByText('Asha Kumar'))[0]!);

    const drawer = await viewDrawer('Lipid Profile');
    expect(drawer.getByText('Reach out')).toBeInTheDocument();
    expect(drawer.getByRole('link', { name: 'Call 9876543210' })).toBeInTheDocument();
    expect(drawer.getByText('Fasting for 12 hours')).toBeInTheDocument();
    expect(drawer.getByRole('button', { name: /Upload Lab Report/ })).toBeInTheDocument();
  });

  it('Reports: a prescribed test, with its uploaded files', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        patient: { id: 'pat-1', name: 'Asha Kumar', phone: '9876543210', gender: 'FEMALE' },
        requiredTests: [
          {
            id: 'plt-2',
            prescriptionId: 'rx-1',
            patientId: 'pat-1',
            testName: 'Lipid Profile',
            prescriptionDate: '2026-12-01',
            doctorName: 'Dr. Meera',
            status: 'Uploaded',
            reportsCount: 1,
            reports: [
              {
                id: 'rep-1',
                patientId: 'pat-1',
                fileName: 'lipid.pdf',
                fileType: 'application/pdf',
                fileSize: 2048,
                reportDate: '2026-12-02',
                documentUrl: 'https://files.example.com/lipid.pdf',
                uploadedBy: 'LAB',
                uploadedById: 'lab-1',
              },
            ],
            createdAt: '2026-12-01T10:00:00.000Z',
          },
        ],
      },
    });
    renderWithProviders(<LabReportsPage />, {
      initialEntries: ['/client/reports?patientId=pat-1'],
    });
    fireEvent.click((await screen.findAllByText('Lipid Profile'))[0]!);

    const drawer = await viewDrawer('Lipid Profile');
    expect(drawer.getByText('Uploaded reports (1)')).toBeInTheDocument();
    expect(drawer.getByRole('button', { name: 'Open lipid.pdf' })).toBeInTheDocument();
    expect(drawer.getByRole('button', { name: /Re-upload Report/ })).toBeInTheDocument();
  });
});
