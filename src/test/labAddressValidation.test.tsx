import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LabModal, { type Lab, validateLabMapLink } from '../components/LabModal';
import LabProfilePage from '../pages/client/LabProfilePage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  Object.assign(fn, { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() });
  return { default: fn };
});

const lab: Lab = {
  id: 'lab-001',
  name: 'City Center Lab',
  address_line_1: 'No. 12, Anna Salai',
  address_line_2: 'Near Gemini Bridge',
  city: 'Chennai',
  state: 'Tamil Nadu',
  pincode: '600002',
  phone: '+91 98765 43210',
  email: 'lab@example.com',
  map_link: 'https://maps.google.com/?q=city+center+lab',
  start_time: '08:00',
  end_time: '20:00',
  services: [],
  status: 'ACTIVE',
  created_at: '2026-11-01T10:00:00.000Z',
  updated_at: '2026-11-02T10:00:00.000Z',
};

const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('validateLabMapLink', () => {
  it('accepts Google Maps links and an empty field', () => {
    expect(validateLabMapLink('')).toBeUndefined();
    expect(validateLabMapLink('https://maps.google.com/?q=lab')).toBeUndefined();
    expect(validateLabMapLink('https://www.google.co.in/maps/place/Chennai')).toBeUndefined();
    expect(validateLabMapLink('https://maps.app.goo.gl/AbC123')).toBeUndefined();
  });

  it('rejects anything that is not a Google Maps link', () => {
    for (const link of [
      'hello',
      'maps.google.com',
      'https://example.com/maps',
      'https://www.google.com/search?q=x',
    ]) {
      expect(validateLabMapLink(link)).toMatch(/valid Google Maps link/);
    }
  });
});

describe('Linked Labs: Edit Lab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockResolvedValue({ data: [] });
    vi.mocked(api).mockResolvedValue({ data: {} });
  });

  it('does not save an invalid Google Maps link, and says why', async () => {
    renderWithProviders(<LabModal isOpen onClose={vi.fn()} lab={lab} onSave={vi.fn()} />);
    type(/Google Maps Navigation Link/, 'not a map link');
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/ }));

    expect(await screen.findByText(/Enter a valid Google Maps link/)).toBeInTheDocument();
    expect(
      screen.getByText('Please correct the highlighted fields before saving.'),
    ).toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();
  });

  it('keeps unsupported characters out of the address and city', () => {
    renderWithProviders(<LabModal isOpen onClose={vi.fn()} lab={lab} onSave={vi.fn()} />);
    type(/^Address Line 1/, '12 @Main $treet!');
    type(/^City/, 'Chennai 600@');
    expect(screen.getByLabelText(/^Address Line 1/)).toHaveValue('12 Main treet');
    expect(screen.getByLabelText(/^City/)).toHaveValue('Chennai ');
  });
});

describe('Lab portal: Edit Laboratory Profile', () => {
  const serve = (stored: Partial<Lab> & Record<string, unknown> = {}) => {
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve({ data: url === 'lab-portal/services' ? [] : { ...lab, ...stored } }),
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
    serve();
    vi.mocked(api.put).mockResolvedValue({ data: lab });
  });

  const openEditor = async () => {
    renderWithProviders(<LabProfilePage />);
    fireEvent.click(await screen.findByRole('button', { name: /Edit Profile/ }));
    await screen.findByText('Edit Laboratory Profile');
  };
  const save = () => fireEvent.click(screen.getByRole('button', { name: /Save Changes/ }));
  const field = (label: string | RegExp) => screen.getByLabelText(label);

  it('drops unsupported characters as they are typed, and caps each field', async () => {
    await openEditor();
    type(/^Laboratory Name/, 'City <Lab>!');
    type('Contact Phone', '+91 98ab765-43210');
    type('Official Email', ' lab @example.com ');
    type('Address Line 1', '12 @Main $treet!');
    type('Address Line 2 (Optional)', 'Near *park*');
    type('City', 'Chennai 600@');
    type('State', 'Tamil_Nadu1');
    type('Pincode', '600-00A2');
    type('Google Maps Link', 'https://maps.google.com/?q= city lab');

    expect(field(/^Laboratory Name/)).toHaveValue('City Lab');
    expect(field('Contact Phone')).toHaveValue('+91 98765-43210');
    expect(field('Official Email')).toHaveValue('lab@example.com');
    expect(field('Address Line 1')).toHaveValue('12 Main treet');
    expect(field('Address Line 2 (Optional)')).toHaveValue('Near park');
    expect(field('City')).toHaveValue('Chennai ');
    expect(field('State')).toHaveValue('TamilNadu');
    expect(field('Pincode')).toHaveValue('600002');
    expect(field('Google Maps Link')).toHaveValue('https://maps.google.com/?q=citylab');

    expect(field(/^Laboratory Name/)).toHaveAttribute('maxLength', '150');
    expect(field('Pincode')).toHaveAttribute('maxLength', '10');
    expect(field('Address Line 1')).toHaveAttribute('maxLength', '255');
  });

  it('shows a field message when the field is left, and clears it once fixed', async () => {
    await openEditor();
    type('Contact Phone', '12');
    fireEvent.blur(field('Contact Phone'));
    expect(await screen.findByText(/at least 7 digits/)).toBeInTheDocument();
    expect(field('Contact Phone')).toHaveAttribute('aria-invalid', 'true');

    type('Contact Phone', '9876543210');
    await waitFor(() => expect(screen.queryByText(/at least 7 digits/)).toBeNull());
    expect(field('Contact Phone')).toHaveAttribute('aria-invalid', 'false');
  });

  it('does not save while any field is wrong, shows every message and focuses the first', async () => {
    await openEditor();
    type(/^Laboratory Name/, '');
    type('Official Email', 'lab@');
    type('Pincode', '12');
    type('Google Maps Link', 'hello');
    save();

    expect((await screen.findAllByText(/Laboratory name is required/)).length).toBeGreaterThan(0);
    expect(screen.getByText(/valid email address/)).toBeInTheDocument();
    expect(screen.getByText(/Pincode must/)).toBeInTheDocument();
    expect(screen.getByText(/Enter a valid Google Maps link/)).toBeInTheDocument();
    expect(field(/^Laboratory Name/)).toHaveFocus();
    expect(api.put).not.toHaveBeenCalled();
  });

  it('checks the opening hours together', async () => {
    await openEditor();
    type('Opening Time', '20:00');
    type('Closing Time', '08:00');
    save();
    expect(
      (await screen.findAllByText('Closing time must be later than opening time.')).length,
    ).toBeGreaterThan(0);

    type('Closing Time', '');
    await screen.findByText('Set a closing time as well.');
    type('Closing Time', '21:30');
    await waitFor(() => expect(screen.queryByText(/Set a closing time/)).toBeNull());
    expect(api.put).not.toHaveBeenCalled();
  });

  it('catches bad values already stored on the profile', async () => {
    serve({ address_line_1: '12 @Main $treet!', city: 'Chennai 600', map_link: 'hello' });
    await openEditor();
    save();

    expect(
      (await screen.findAllByText('Address Line 1 contains invalid characters.')).length,
    ).toBeGreaterThan(0); // inline, and in the toast
    expect(screen.getByText('Numbers are not allowed in city.')).toBeInTheDocument();
    expect(screen.getByText(/Enter a valid Google Maps link/)).toBeInTheDocument();
    expect(api.put).not.toHaveBeenCalled();
  });

  it('reads older "07:30 AM" hours into the time pickers and saves valid values', async () => {
    serve({ start_time: '07:30 AM', end_time: '09:00 PM' });
    await openEditor();
    expect(field('Opening Time')).toHaveValue('07:30');
    expect(field('Closing Time')).toHaveValue('21:00');

    type('City', 'Navi-Mumbai');
    type('Google Maps Link', 'https://maps.app.goo.gl/AbC123');
    save();

    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith(
        'lab-portal/profile',
        expect.objectContaining({
          city: 'Navi-Mumbai',
          start_time: '07:30',
          end_time: '21:00',
          map_link: 'https://maps.app.goo.gl/AbC123',
        }),
      ),
    );
  });
});
