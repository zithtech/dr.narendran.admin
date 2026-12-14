import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ClientPortalModal from '../components/ClientPortalModal';
import ClientLogin from '../pages/ClientLogin';
import ForgotPasswordPage from '../pages/ForgotPasswordPage';
import Login from '../pages/Login';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as unknown as { get: ReturnType<typeof vi.fn> }).get = vi.fn();
  (fn as unknown as { post: ReturnType<typeof vi.fn> }).post = vi.fn();
  (fn as unknown as { put: ReturnType<typeof vi.fn> }).put = vi.fn();
  (fn as unknown as { delete: ReturnType<typeof vi.fn> }).delete = vi.fn();
  return { default: fn };
});

describe('Email inputs prevent spaces while typing or pasting in Client & Admin Portals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: [] });
  });

  it('prevents typed and pasted spaces in Client Portal login email field', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ClientLogin />);

    const input = screen.getByLabelText(/enter your email address/i) as HTMLInputElement;
    await user.type(input, 'lab tech @clinic.com ');
    expect(input.value).toBe('labtech@clinic.com');

    await user.clear(input);
    await user.click(input);
    await user.paste('  client user @portal.in  ');
    expect(input.value).toBe('clientuser@portal.in');
  });

  it('prevents typed and pasted spaces in ClientPortalModal email field', async () => {
    const user = userEvent.setup();
    vi.mocked(api.get).mockResolvedValue({
      data: [{ id: 'lab-1', name: 'City Lab', email: null }],
    });
    renderWithProviders(
      <ClientPortalModal isOpen={true} onClose={vi.fn()} user={null} onSave={vi.fn()} />,
    );

    // The credential fields appear once a linked lab is chosen.
    await user.selectOptions(await screen.findByLabelText('Linked Lab'), 'lab-1');
    const input = screen.getByPlaceholderText('lab@example.com') as HTMLInputElement;
    await user.type(input, 'my lab @test.com');
    expect(input.value).toBe('mylab@test.com');

    fireEvent.paste(input, {
      clipboardData: { getData: () => '  pasted user @example.org ' },
    });
    expect(input.value).toBe('mylab@test.compasteduser@example.org');
  });

  it('prevents typed and pasted spaces in Admin Portal Login and ForgotPassword email fields', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Login />);

    const loginInput = screen.getByLabelText(/enter your email address/i) as HTMLInputElement;
    await user.type(loginInput, 'admin user @clinic.com ');
    expect(loginInput.value).toBe('adminuser@clinic.com');

    await user.clear(loginInput);
    await user.click(loginInput);
    await user.paste('  feng fazhi98 @gmail.com  ');
    expect(loginInput.value).toBe('fengfazhi98@gmail.com');
  });

  it('prevents spaces on Admin ForgotPasswordPage email input', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ForgotPasswordPage />);

    const forgotInput = screen.getByLabelText(/enter your email address/i) as HTMLInputElement;
    await user.type(forgotInput, 'dr naren @hospital.org');
    expect(forgotInput.value).toBe('drnaren@hospital.org');

    fireEvent.change(forgotInput, { target: { value: ' reset me @clinic.in ' } });
    expect(forgotInput.value).toBe('resetme@clinic.in');
  });
});
