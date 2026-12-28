import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { codeBase, suggestCode } from '../features/wards/autoCode';
import RoomModal from '../features/wards/components/RoomModal';
import WardModal from '../features/wards/components/WardModal';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const ROUTES: Record<string, unknown> = {
  'rooms/hospitals': [{ id: 'h1', name: 'City Hospital', hospital_code: null }],
  'rooms/branches?hospital_id=h1': [
    { id: 'b1', name: 'North', branch_code: null, hospital_id: 'h1', hospital_name: 'City' },
  ],
  // Codes are unique in a branch whatever their case.
  'wards?branch_id=b1': [{ id: 'w1', ward_name: 'ICU', ward_code: 'icu-1' }],
  'rooms?branch_id=b1': [{ id: 'r1', room_number: 'RR-1', room_name: 'Recovery room' }],
};

const renderForm = () => {
  const onSaved = vi.fn();
  renderWithProviders(<WardModal ward={null} onClose={vi.fn()} onSaved={onSaved} />);
  return onSaved;
};
const nameInput = () => screen.getByLabelText(/Ward name/);
const codeInput = () => screen.getByLabelText(/Ward code/);
const typeName = (value: string) => fireEvent.change(nameInput(), { target: { value } });

describe('Ward code from the ward name', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve({ data: ROUTES[url] ?? [] }),
    );
    vi.mocked(api.post).mockResolvedValue({ data: {} });
  });

  it('makes a short code from the name', () => {
    expect(codeBase('icu')).toBe('ICU');
    expect(codeBase('General Ward')).toBe('GW');
    expect(codeBase('Maternity')).toBe('MAT');
    expect(codeBase('Neonatal intensive care unit B')).toBe('NICU');
    expect(codeBase('  -- ')).toBe('');
    expect(suggestCode('ICU', ['ICU-1', 'icu-2'])).toBe('ICU-3');
  });

  it('fills the code in as the name is typed, skipping codes the branch already has', async () => {
    const onSaved = renderForm();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('wards?branch_id=b1'));

    typeName('icu');
    await waitFor(() => expect(codeInput()).toHaveValue('ICU-2'));
    typeName('General Ward');
    expect(codeInput()).toHaveValue('GW-1');
    expect(screen.getByText(/Filled in from the ward name/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Create Ward' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.post).toHaveBeenCalledWith(
      'wards',
      expect.objectContaining({ ward_name: 'General Ward', ward_code: 'GW-1', branch_id: 'b1' }),
    );
  });

  it('keeps a code the user typed, and follows the name again once it is cleared', async () => {
    renderForm();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('wards?branch_id=b1'));

    typeName('General Ward');
    fireEvent.change(codeInput(), { target: { value: 'GEN' } });
    typeName('General Ward East');
    expect(codeInput()).toHaveValue('GEN');
    expect(screen.getByText('Unique in the branch.')).toBeInTheDocument();

    fireEvent.change(codeInput(), { target: { value: '' } });
    expect(codeInput()).toHaveValue('GWE-1');
  });

  it('will not save a code another ward of the branch has', async () => {
    renderForm();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('wards?branch_id=b1'));

    typeName('Intensive care');
    fireEvent.change(codeInput(), { target: { value: 'ICU-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Ward' }));
    expect(
      await screen.findByText('Another ward in this branch has this code.'),
    ).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe('Room number from the room name', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve({ data: ROUTES[url] ?? [] }),
    );
  });

  const numberInput = () => screen.getByPlaceholderText('e.g. 101');
  const typeRoomName = (value: string) =>
    fireEvent.change(screen.getByLabelText(/Room name/), { target: { value } });

  it('fills the number in from the name, skipping numbers the branch already has', async () => {
    renderWithProviders(<RoomModal room={null} onClose={vi.fn()} onSaved={vi.fn()} />);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('rooms?branch_id=b1'));

    typeRoomName('Recovery Room');
    await waitFor(() => expect(numberInput()).toHaveValue('RR-2'));
    expect(screen.getByText(/Filled in from the room name/)).toBeInTheDocument();

    // A number typed by hand stays, whatever the name becomes.
    fireEvent.change(numberInput(), { target: { value: '101' } });
    typeRoomName('Private');
    expect(numberInput()).toHaveValue('101');
    fireEvent.change(numberInput(), { target: { value: '' } });
    expect(numberInput()).toHaveValue('PRI-1');
  });

  it('will not save a number another room of the branch has', async () => {
    renderWithProviders(<RoomModal room={null} onClose={vi.fn()} onSaved={vi.fn()} />);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('rooms?branch_id=b1'));
    fireEvent.change(numberInput(), { target: { value: 'rr-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Room' }));
    expect(
      await screen.findByText('Another room in this branch has this number.'),
    ).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });
});
