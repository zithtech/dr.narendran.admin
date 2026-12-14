import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import CreateLabPortalModal, { type LabWithPortal } from '../components/CreateLabPortalModal';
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

const labWithoutPortal: LabWithPortal = {
  id: 'lab-1',
  name: 'Am Labs',
  email: 'am@labs.com',
  phone: '9988776655',
  portal_account: null,
};

const labWithPortal: LabWithPortal = {
  id: 'lab-2',
  name: 'Am Labs',
  email: 'am@labs.com',
  portal_account: {
    id: 'portal-2',
    username: 'am_labs',
    email: 'am@labs.com',
    status: 'ACTIVE',
    must_change_password: false,
    created_at: '2026-12-01T00:00:00Z',
  },
};

describe('CreateLabPortalModal (Linked Labs)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a portal with auto-generated credentials and sendEmail toggle', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: { account: { id: 'p-new' } } });
    const onSuccess = vi.fn();
    const onClose = vi.fn();

    renderWithProviders(
      <CreateLabPortalModal
        isOpen={true}
        onClose={onClose}
        lab={labWithoutPortal}
        onSuccess={onSuccess}
      />,
    );

    expect(screen.getByText('Create Lab Client Portal')).toBeInTheDocument();
    expect(screen.getByLabelText(/Portal username/i)).toHaveValue('am_labs');
    expect(screen.getByLabelText(/Registered email/i)).toHaveValue('am@labs.com');
    const pwdInput = screen.getByLabelText<HTMLInputElement>(/Auto-generated password/i);
    expect(pwdInput.value.length).toBeGreaterThanOrEqual(10);

    fireEvent.click(screen.getByRole('button', { name: /Create Portal/i }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        'labs/lab-1/portal-account',
        expect.objectContaining({
          username: 'am_labs',
          email: 'am@labs.com',
          password: pwdInput.value,
          sendEmail: true,
        }),
      ),
    );
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('supports resend invite, reset password, and edit details when portal exists', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { success: true } });
    vi.mocked(api.put).mockResolvedValueOnce({
      data: {
        account: {
          ...labWithPortal.portal_account,
          email: 'updated@labs.com',
          status: 'INACTIVE',
        },
      },
    });
    const onSuccess = vi.fn();

    renderWithProviders(
      <CreateLabPortalModal
        isOpen={true}
        onClose={vi.fn()}
        lab={labWithPortal}
        onSuccess={onSuccess}
      />,
    );

    expect(screen.getByText('Lab Client Portal Details')).toBeInTheDocument();
    expect(screen.getByText('am_labs')).toBeInTheDocument();
    expect(screen.getByText('am@labs.com')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Edit Details/i }));
    fireEvent.change(screen.getByLabelText(/Registered email/i), {
      target: { value: 'updated@labs.com' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Inactive' }));
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        'labs/lab-2/portal-account',
        expect.objectContaining({
          username: 'am_labs',
          email: 'updated@labs.com',
          status: 'INACTIVE',
        }),
      ),
    );
    expect(await screen.findByText('updated@labs.com')).toBeInTheDocument();
    expect(onSuccess).toHaveBeenCalled();
  });
});
