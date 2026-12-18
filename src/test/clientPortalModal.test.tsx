import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ClientPortalModal, { type ClientPortalUser } from '../components/ClientPortalModal';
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

const labs = [
  {
    id: 'lab-1',
    name: 'City Diagnostics',
    email: 'city@lab.com',
    phone: '9876543210',
    status: 'ACTIVE',
  },
  { id: 'lab-2', name: 'Metro Lab', email: null, phone: null, status: 'ACTIVE' },
];

const existing: ClientPortalUser = {
  id: 'portal-1',
  lab_id: 'lab-9',
  lab_name: 'Sunrise Lab',
  username: 'sunrise_lab',
  email: 'sunrise@lab.com',
  role: 'Lab Admin',
  status: 'ACTIVE',
  must_change_password: false,
  login_url: 'https://app.example.com/client/login',
  created_at: '2026-12-01T00:00:00Z',
};

function renderCreate(onSave = vi.fn(), onClose = vi.fn()) {
  renderWithProviders(
    <ClientPortalModal isOpen={true} onClose={onClose} user={null} onSave={onSave} />,
  );
  return { onSave, onClose };
}

describe('ClientPortalModal – create', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: labs });
  });

  it('lists only labs without a portal and starts with nothing selected', async () => {
    renderCreate();

    expect(screen.getByText('Create Client Portal')).toBeInTheDocument();
    const select = await screen.findByLabelText('Linked Lab');
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'City Diagnostics' })).toBeInTheDocument(),
    );

    expect(api.get).toHaveBeenCalledWith('client-portals/available-labs');
    expect((select as HTMLSelectElement).value).toBe('');
    expect(screen.queryByLabelText(/Registered email/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Portal/i })).toBeDisabled();
  });

  it('pre-fills username, email, auto-generated password, login URL, and send-email toggle once a lab is selected', async () => {
    renderCreate();
    const select = await screen.findByLabelText('Linked Lab');
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'City Diagnostics' })).toBeInTheDocument(),
    );

    fireEvent.change(select, { target: { value: 'lab-1' } });

    expect(screen.getByLabelText(/Portal username/i)).toHaveValue('city_diagnostics');
    expect(screen.getByLabelText(/Registered email/i)).toHaveValue('city@lab.com');
    const pwdInput = screen.getByLabelText<HTMLInputElement>(/Auto-generated password/i);
    expect(pwdInput.value.length).toBeGreaterThanOrEqual(10);
    expect(screen.getByLabelText(/Dedicated portal login URL/i)).toHaveValue(
      `${window.location.origin}/client/login`,
    );
    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(screen.getByTestId('selected-lab-contact')).toHaveTextContent(
      'city@lab.com · 9876543210',
    );

    const firstPwd = pwdInput.value;
    fireEvent.click(screen.getByRole('button', { name: /Regenerate/i }));
    expect(pwdInput.value.length).toBeGreaterThanOrEqual(10);
    expect(typeof firstPwd).toBe('string');
  });

  it('creates the portal for the selected lab and respects the sendEmail toggle', async () => {
    vi.mocked(api).mockResolvedValueOnce({ data: { id: 'portal-new' } });
    const { onSave, onClose } = renderCreate();
    const select = await screen.findByLabelText('Linked Lab');
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'Metro Lab' })).toBeInTheDocument(),
    );

    fireEvent.change(select, { target: { value: 'lab-2' } });
    fireEvent.change(screen.getByLabelText(/Registered email/i), {
      target: { value: 'Metro@Lab.com' },
    });
    fireEvent.change(screen.getByLabelText(/Auto-generated password/i), {
      target: { value: 'Secret123' },
    });
    // Toggle off email instructions
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Create Portal/i }));

    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'POST',
          url: 'client-portals',
          data: expect.objectContaining({
            lab_id: 'lab-2',
            username: 'metro_lab',
            email: 'metro@lab.com',
            password: 'Secret123',
            status: 'ACTIVE',
            sendEmail: false,
          }),
        }),
      ),
    );
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('shows the server conflict when the lab already got a portal', async () => {
    vi.mocked(api).mockRejectedValueOnce({
      isAxiosError: true,
      response: {
        status: 409,
        data: { error: 'A Client Portal account already exists for this lab.' },
      },
    });
    renderCreate();
    const select = await screen.findByLabelText('Linked Lab');
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'City Diagnostics' })).toBeInTheDocument(),
    );

    fireEvent.change(select, { target: { value: 'lab-1' } });
    fireEvent.change(screen.getByLabelText(/Auto-generated password/i), {
      target: { value: 'Secret123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Portal/i }));

    expect(
      await screen.findByText('A Client Portal account already exists for this lab.'),
    ).toBeInTheDocument();
  });

  it('explains when every lab already has a portal', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [] });
    renderCreate();

    expect(await screen.findByText('No available Linked Labs found.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Portal/i })).toBeDisabled();
  });
});

describe('ClientPortalModal – edit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('says when the invitation or login email could not be sent, instead of claiming it was', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: { success: false, email_delivery: 'failed' },
    });
    renderWithProviders(
      <ClientPortalModal isOpen={true} onClose={vi.fn()} user={existing} onSave={vi.fn()} />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Resend Login Link/i }));
    expect(await screen.findByText(/The invitation email could not be sent/i)).toBeInTheDocument();
    expect(screen.queryByText(/Invitation email resent/i)).not.toBeInTheDocument();

    vi.mocked(api.post).mockResolvedValue({
      data: { success: true, email_delivery: 'not_configured' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Reset Password/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Send Email/i }));
    expect(
      await screen.findByText(/Password reset, but no login details email was sent/i),
    ).toBeInTheDocument();
  });

  it('opens directly in edit mode without displaying portal login URL, and saves changes', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { success: true } });
    vi.mocked(api).mockResolvedValueOnce({
      data: { ...existing, email: 'new@lab.com', status: 'INACTIVE' },
    });
    const onSave = vi.fn();
    const onClose = vi.fn();

    renderWithProviders(
      <ClientPortalModal isOpen={true} onClose={onClose} user={existing} onSave={onSave} />,
    );

    // Opens directly in Edit drawer, not View drawer
    expect(screen.getByText('Edit Client Portal')).toBeInTheDocument();
    expect(screen.queryByText('Account Overview')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Dedicated portal login URL/i)).not.toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();

    expect(screen.getByDisplayValue('Sunrise Lab')).toBeInTheDocument();
    expect(screen.getByLabelText(/Portal username/i)).toHaveValue('sunrise_lab');
    expect(screen.getByLabelText(/Registered email/i)).toHaveValue('sunrise@lab.com');
    expect(screen.getAllByRole('radio')[0]).toHaveAttribute('aria-checked', 'true');

    // Resend Login Link
    fireEvent.click(screen.getByRole('button', { name: /Resend Login Link/i }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        'client-portals/portal-1/resend-invite',
        expect.objectContaining({ portalBaseUrl: expect.any(String) }),
      ),
    );

    // Reset Password workflow inside Edit drawer
    fireEvent.click(screen.getByRole('button', { name: /Reset Password/i }));
    expect(screen.getByText('Generate & Send New Password')).toBeInTheDocument();
    const newPwdInput = screen.getByLabelText<HTMLInputElement>(/New temporary password/i);
    expect(newPwdInput.value.length).toBeGreaterThanOrEqual(10);
    fireEvent.change(newPwdInput, { target: { value: 'NewTemp99!' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Send Email/i }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith(
        'client-portals/portal-1/reset-password',
        expect.objectContaining({
          newPassword: 'NewTemp99!',
          sendEmail: true,
        }),
      ),
    );
    expect(await screen.findByText('Change Required')).toBeInTheDocument();

    // Direct Edit fields save and close drawer
    fireEvent.change(screen.getByLabelText(/Registered email/i), {
      target: { value: 'new@lab.com' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Inactive' }));
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'PUT',
          url: 'client-portals/portal-1',
          data: expect.objectContaining({
            username: 'sunrise_lab',
            email: 'new@lab.com',
            status: 'INACTIVE',
          }),
        }),
      ),
    );
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
