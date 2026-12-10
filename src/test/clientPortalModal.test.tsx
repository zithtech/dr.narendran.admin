import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ClientPortalModal from '../components/ClientPortalModal';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn: any = vi.fn();
  fn.get = vi.fn();
  fn.post = vi.fn();
  fn.put = vi.fn();
  fn.delete = vi.fn();
  return { default: fn };
});

const mockRoles = [
  { id: 'role-1', name: 'Lab Technician', is_system_role: false },
  { id: 'role-2', name: 'Pharmacist', is_system_role: false },
  { id: 'role-3', name: 'SUPER_ADMIN', is_system_role: true },
];

describe('ClientPortalModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: mockRoles });
  });

  it('renders modal with title and fetches non-system roles', async () => {
    renderWithProviders(
      <ClientPortalModal isOpen={true} onClose={vi.fn()} user={null} onSave={vi.fn()} />,
    );

    expect(screen.getByText('Create Client Portal Account')).toBeInTheDocument();
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('rbac/roles');
    });
  });

  it('trims and lowercases email on submit and calls api successfully', async () => {
    const onSave = vi.fn();
    vi.mocked(api).mockResolvedValueOnce({ data: { id: 'user-1' } });

    renderWithProviders(
      <ClientPortalModal isOpen={true} onClose={vi.fn()} user={null} onSave={onSave} />,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Email Address/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: '  DrTest@Example.COM  ' },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: 'Secret123!' },
    });

    const submitBtn = screen.getByRole('button', { name: /Create & Send Invite/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'POST',
          url: 'client-portals',
          data: expect.objectContaining({
            username: 'drtest@example.com',
            password: 'Secret123!',
            status: 'ACTIVE',
          }),
        }),
      );
    });

    await waitFor(() => {
      expect(onSave).toHaveBeenCalled();
    });
  });

  it('displays Conflict 409 error message in Alert when email already exists', async () => {
    const conflictError = {
      isAxiosError: true,
      response: {
        status: 409,
        data: {
          error: 'An account with the email "drtest@example.com" already exists. Please choose a different email address.',
          code: 'CONFLICT',
        },
      },
    };
    vi.mocked(api).mockRejectedValueOnce(conflictError);

    renderWithProviders(
      <ClientPortalModal isOpen={true} onClose={vi.fn()} user={null} onSave={vi.fn()} />,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Email Address/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'drtest@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: 'Secret123!' },
    });

    const submitBtn = screen.getByRole('button', { name: /Create & Send Invite/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(
        screen.getByText(/An account with the email "drtest@example.com" already exists/i),
      ).toBeInTheDocument();
    });
  });
});
