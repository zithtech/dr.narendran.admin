import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App as AntdApp } from 'antd';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import DoctorModal from '../components/DoctorModal';
import PatientModal from '../components/PatientModal';
import Doctors from '../pages/Doctors';
import PatientFormPage from '../pages/PatientFormPage';
import Users from '../pages/Users';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';
import { linkableReply } from './linkableAccounts';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as any).get = vi.fn();
  (fn as any).post = vi.fn();
  (fn as any).put = vi.fn();
  (fn as any).delete = vi.fn();
  return { default: fn };
});

function renderWithRoutes(initialEntry: string) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <AntdApp>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/doctors" element={<Doctors />} />
            <Route path="/users" element={<Users />} />
            <Route path="/patients/new" element={<PatientFormPage />} />
          </Routes>
        </MemoryRouter>
      </AntdApp>
    </QueryClientProvider>,
  );
}

describe('Doctor & Patient User Account Prerequisite and Linking Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Doctor Create drawer shows top prerequisite message & Go to User Accounts button when no Doctor user account exists, and disables creation', async () => {
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === 'hospitals')
        return Promise.resolve({
          data: [{ id: 'hosp-1', name: 'Main Hospital', status: 'ACTIVE' }],
        });
      if (url === 'branches') return Promise.resolve({ data: [] });
      if (url === 'doctors/linkable-accounts') return Promise.resolve(linkableReply([], 'DOCTOR'));
      if (url === 'user-accounts') return Promise.resolve({ data: [] });
      if (url === 'doctors') return Promise.resolve({ data: [] });
      return Promise.resolve({ data: [] });
    });

    renderWithProviders(
      <DoctorModal isOpen={true} onClose={vi.fn()} doctor={null} onSave={vi.fn()} />,
    );

    const banner = await screen.findByTestId('user-account-prerequisite-banner');
    expect(banner).toHaveTextContent(/User Account Must Be Created First/i);
    expect(banner).toHaveTextContent(/No active Doctor user account has been created yet/i);
    expect(screen.getByTestId('go-to-user-accounts-btn')).toBeInTheDocument();

    const submitBtn = screen.getByRole('button', { name: /Create Doctor/i });
    expect(submitBtn).toBeDisabled();
  });

  it('Doctor Create drawer rejects reusing already-linked user accounts so duplicate links cannot occur', async () => {
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === 'hospitals')
        return Promise.resolve({
          data: [{ id: 'hosp-1', name: 'Main Hospital', status: 'ACTIVE' }],
        });
      if (url === 'branches') return Promise.resolve({ data: [] });
      if (url === 'doctors/linkable-accounts')
        return Promise.resolve(
          linkableReply([{ id: 'usr-doc-1', role: 'DOCTOR', status: 'ACTIVE' }], 'DOCTOR', [
            'usr-doc-1',
          ]),
        );
      if (url === 'user-accounts') {
        return Promise.resolve({
          data: [{ id: 'usr-doc-1', username: 'dr.already', role: 'DOCTOR', status: 'ACTIVE' }],
        });
      }
      if (url === 'doctors') {
        return Promise.resolve({
          data: [
            {
              id: 'doc-1',
              name: 'Dr. Existing',
              user_account_id: 'usr-doc-1',
              hospital_id: 'hosp-1',
              status: 'ACTIVE',
            },
          ],
        });
      }
      return Promise.resolve({ data: [] });
    });

    renderWithProviders(
      <DoctorModal isOpen={true} onClose={vi.fn()} doctor={null} onSave={vi.fn()} />,
    );

    const banner = await screen.findByTestId('user-account-prerequisite-banner');
    expect(banner).toHaveTextContent(/New User Account Required/i);
    expect(banner).toHaveTextContent(/already linked to other doctors/i);
    expect(screen.getByRole('button', { name: /Create Doctor/i })).toBeDisabled();
  });

  it('Patient Create drawer shows top prerequisite message & Go to User Accounts button when no Patient user account exists, and blocks creation', async () => {
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === 'hospitals')
        return Promise.resolve({
          data: [{ id: 'hosp-1', name: 'Main Hospital', status: 'ACTIVE' }],
        });
      if (url === 'branches') return Promise.resolve({ data: [] });
      if (url === 'patients/linkable-accounts')
        return Promise.resolve(linkableReply([], 'PATIENT'));
      if (url === 'user-accounts') return Promise.resolve({ data: [] });
      if (url === 'patients') return Promise.resolve({ data: [] });
      return Promise.resolve({ data: [] });
    });

    renderWithProviders(
      <PatientModal isOpen={true} onClose={vi.fn()} patient={null} onSave={vi.fn()} />,
    );

    const banner = await screen.findByTestId('user-account-prerequisite-banner');
    expect(banner).toHaveTextContent(/User Account Must Be Created First/i);
    expect(banner).toHaveTextContent(/No active Patient user account has been created yet/i);
    expect(screen.getByTestId('go-to-user-accounts-btn')).toBeInTheDocument();

    expect(screen.getByRole('button', { name: /Register Patient/i })).toBeDisabled();
    expect(screen.getByTestId('save-and-next-from-personal')).toBeDisabled();
  });

  it('navigates from Doctor Create -> User Accounts, creates account, and returns with the new user account pre-linked', async () => {
    const accountsStore: any[] = [];

    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === 'doctors') return Promise.resolve({ data: [] });
      if (url === 'hospitals')
        return Promise.resolve({
          data: [{ id: 'hosp-1', name: 'Main Hospital', status: 'ACTIVE' }],
        });
      if (url === 'branches') return Promise.resolve({ data: [] });
      if (url === 'doctors/linkable-accounts')
        return Promise.resolve(linkableReply(accountsStore, 'DOCTOR'));
      if (url === 'user-accounts') return Promise.resolve({ data: [...accountsStore] });
      if (url === 'rbac/roles') {
        return Promise.resolve({
          data: [
            { name: 'DOCTOR', is_system_role: true, permissions: [] },
            { name: 'PATIENT', is_system_role: false, permissions: [] },
          ],
        });
      }
      if (url.startsWith('onboarding-email/')) return Promise.resolve({ data: {} });
      return Promise.resolve({ data: [] });
    });

    vi.mocked(api).mockImplementation(async (cfg: any) => {
      if (cfg?.method === 'POST' && cfg?.url === 'user-accounts') {
        const created = {
          id: 'usr-doc-created',
          username: cfg.data.username,
          role: cfg.data.role,
          status: cfg.data.status,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        accountsStore.push(created);
        return { data: created };
      }
      return { data: {} };
    });

    renderWithRoutes('/doctors?openCreate=1');

    // Step 1: Doctor Create drawer opens and shows missing account prerequisite banner
    const navBtn = await screen.findByTestId('go-to-user-accounts-btn');
    fireEvent.click(navBtn);

    // Step 2: Lands on User Accounts page with return banner & UserModal open with DOCTOR role
    await waitFor(() => {
      expect(screen.getByTestId('users-return-banner')).toBeInTheDocument();
      expect(screen.getByText('Add User Account')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Username/i), {
      target: { value: 'dr.new.portal' },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), {
      target: { value: 'StrongPass@123' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: /Create Account|Create User Account|Save/i }),
    );

    // Step 3: Returns automatically to /doctors with Create Doctor open and new user account linked
    await waitFor(
      () => {
        expect(screen.getByText('Add New Doctor')).toBeInTheDocument();
        expect(screen.getByText(/Portal Login Linked: @dr\.new\.portal/i)).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
  });

  it('navigates from Patient Create -> User Accounts, creates account, and returns with the new user account pre-selected', async () => {
    const accountsStore: any[] = [];

    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === 'patients') return Promise.resolve({ data: [] });
      if (url === 'hospitals')
        return Promise.resolve({
          data: [{ id: 'hosp-1', name: 'Main Hospital', status: 'ACTIVE' }],
        });
      if (url === 'branches') return Promise.resolve({ data: [] });
      if (url === 'patients/linkable-accounts')
        return Promise.resolve(linkableReply(accountsStore, 'PATIENT'));
      if (url === 'user-accounts') return Promise.resolve({ data: [...accountsStore] });
      if (url === 'rbac/roles') {
        return Promise.resolve({
          data: [
            { name: 'DOCTOR', is_system_role: true, permissions: [] },
            { name: 'PATIENT', is_system_role: false, permissions: [] },
          ],
        });
      }
      if (url.startsWith('onboarding-email/')) return Promise.resolve({ data: {} });
      return Promise.resolve({ data: [] });
    });

    vi.mocked(api).mockImplementation(async (cfg: any) => {
      if (cfg?.method === 'POST' && cfg?.url === 'user-accounts') {
        const created = {
          id: 'usr-pat-created',
          username: cfg.data.username,
          role: cfg.data.role,
          status: cfg.data.status,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        accountsStore.push(created);
        return { data: created };
      }
      return { data: {} };
    });

    renderWithRoutes('/patients/new');

    const navBtn = await screen.findByTestId('go-to-user-accounts-btn');
    fireEvent.click(navBtn);

    await waitFor(() => {
      expect(screen.getByTestId('users-return-banner')).toBeInTheDocument();
      expect(screen.getByText('Add User Account')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Username/i), {
      target: { value: 'pat.new.portal' },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), {
      target: { value: 'StrongPass@123' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: /Create Account|Create User Account|Save/i }),
    );

    await waitFor(
      () => {
        expect(screen.getByText('Register New Patient')).toBeInTheDocument();
        expect(screen.getByText(/Account Linked/i)).toBeInTheDocument();
      },
      { timeout: 5000 },
    );
  });
});
