import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import HospitalModal, { type Hospital } from '../components/HospitalModal';
import { mapLocationOf, validateMapLink } from '../lib/mapLink';
import api from '../utils/api';

vi.mock('../utils/api', () => ({ default: Object.assign(vi.fn(), { get: vi.fn() }) }));

const hospital: Hospital = {
  id: 'h1',
  name: 'City Care',
  hospital_code: 'HSP-1',
  address: null,
  phone: null,
  email: null,
  status: 'ACTIVE',
  created_at: '2026-01-01T00:00:00Z',
  map_link: 'https://maps.google.com/?q=13.06,80.25',
};

const open = (record: Hospital | null = null) =>
  render(<HospitalModal isOpen onClose={vi.fn()} onSave={vi.fn()} hospital={record} />);
const input = () => screen.getByLabelText('Map link');
const mapSrc = async () =>
  new URL((await screen.findByTitle(/^Map of/)).getAttribute('src') ?? '').searchParams.get('q');

beforeEach(() => {
  vi.mocked(api).mockReset().mockResolvedValue({ data: {} });
  vi.mocked(api.get).mockReset();
});

describe('reading a map link', () => {
  it.each([
    ['https://maps.google.com/?q=13.06,80.25', '13.06,80.25'],
    ['https://www.google.com/maps/search/?api=1&query=Apollo+Chennai', 'Apollo Chennai'],
    ['https://www.google.com/maps/place/Apollo/@13.1,80.1,17z/data=!3m1!8m2!3d13.06!4d80.25', '13.06,80.25'],
    ['https://www.google.co.in/maps/@13.1,80.1,17z', '13.1,80.1'],
    ['https://www.google.com/maps/place/Apollo+Hospital,+Chennai', 'Apollo Hospital, Chennai'],
    ['https://www.google.com/maps', undefined],
    ['https://google.evil.com/maps?q=1,2', undefined],
  ])('%s', (link, expected) => expect(mapLocationOf(new URL(link))).toBe(expected));

  it('accepts only web addresses', () => {
    expect(validateMapLink('')).toBeUndefined();
    expect(validateMapLink('https://maps.app.goo.gl/x')).toBeUndefined();
    expect(validateMapLink('javascript:alert(1)')).toBeDefined();
    expect(validateMapLink('Apollo, Chennai')).toBeDefined();
  });
});

describe('map link in the hospital form', () => {
  it('shows the saved location and saves the link', async () => {
    open(hospital);
    expect(input()).toHaveValue(hospital.map_link);
    expect(await mapSrc()).toBe('13.06,80.25');
    fireEvent.click(screen.getByRole('button', { name: /save|update/i }));
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'PUT',
          data: expect.objectContaining({ map_link: hospital.map_link }) as unknown,
        }),
      ),
    );
  });

  it('asks the server where a short link leads', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { url: 'https://www.google.com/maps?q=12.9,77.5' } });
    open();
    fireEvent.change(input(), { target: { value: 'https://maps.app.goo.gl/AbC' } });
    expect(await mapSrc()).toBe('12.9,77.5');
    expect(api.get).toHaveBeenCalledWith(
      'hospitals/map-link',
      expect.objectContaining({ params: { url: 'https://maps.app.goo.gl/AbC' } }),
    );
  });

  it('says so when a link cannot be shown', async () => {
    open();
    expect(screen.getByText(/add a map link to see/i)).toBeInTheDocument();
    fireEvent.change(input(), { target: { value: 'https://example.com/x' } });
    expect(await screen.findByText(/can't be shown on the map/i)).toBeInTheDocument();
  });

  it('blocks saving an invalid link', async () => {
    open(hospital);
    fireEvent.change(input(), { target: { value: 'javascript:alert(1)' } });
    expect(screen.queryByRole('link', { name: /open link/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /save|update/i }));
    expect(await screen.findByText(/valid map link starting with/i)).toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();
  });
});
