import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import BedBookingModal from '../features/wards/components/BedBookingModal';
import BedModal from '../features/wards/components/BedModal';
import RoomModal from '../features/wards/components/RoomModal';
import { BedDrawer, BookingDrawer, RoomDrawer } from '../features/wards/components/WardDrawers';
import BedBookingsPage from '../features/wards/pages/BedBookingsPage';
import RoomsPage from '../features/wards/pages/RoomsPage';
import type { Bed, BedBooking, Room } from '../features/wards/types';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const stamps = { created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' };
const room: Room = {
  id: 'r1',
  hospital_id: 'h1',
  hospital_name: 'City Hospital',
  branch_id: 'b1',
  branch_name: 'North',
  room_number: '101',
  room_name: 'Recovery',
  room_type: 'General',
  floor: null,
  description: null,
  status: 'Active',
  bed_count: 2,
  available_beds: 1,
  occupied_beds: 1,
  ...stamps,
};
const bed: Bed = {
  id: 'd1',
  branch_id: 'b1',
  branch_name: 'North',
  hospital_id: 'h1',
  hospital_name: 'City Hospital',
  room_id: 'r1',
  room_number: '101',
  room_name: 'Recovery',
  room_type: 'General',
  floor: '2',
  room_status: 'Active',
  bed_number: 'B1',
  bed_type: null,
  status: 'Available',
  description: null,
  ...stamps,
};
const booking: BedBooking = {
  id: 'k1',
  branch_id: 'b1',
  branch_name: 'North',
  hospital_name: 'City Hospital',
  patient_id: 'p1',
  patient_name: 'Ravi',
  patient_phone: '9876543210',
  patient_code: 'PT-1',
  room_id: 'r1',
  room_number: '101',
  room_name: 'Recovery',
  room_type: 'General',
  floor: '2',
  bed_id: 'd1',
  bed_number: 'B1',
  bed_type: null,
  admission_date: '2026-12-01T10:00:00Z',
  discharge_date: null,
  booking_status: 'Active',
  remarks: null,
  ...stamps,
};

/** Answers GETs by endpoint; the longest matching start of the URL wins. */
function serve(routes: Record<string, unknown[]>) {
  vi.mocked(api.get).mockImplementation((url: string) => {
    const key = Object.keys(routes)
      .filter((k) => url.startsWith(k))
      .sort((a, b) => b.length - a.length)[0];
    return Promise.resolve({ data: key ? routes[key] : [] });
  });
}

/** One card of the summary strip above a list. */
const stat = (label: string) => within(screen.getByText(label).closest('li')!);
const alerts = () => screen.getAllByRole('alert').map((a) => a.textContent);

describe('rooms, beds and bookings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('shows the room totals', async () => {
    serve({ rooms: [room, { ...room, id: 'r2', room_number: '102', status: 'Inactive' }] });
    renderWithProviders(<RoomsPage />);
    await waitFor(() => expect(stat('Total rooms').getByText('2')).toBeInTheDocument());
    expect(stat('Total rooms').getByText('1 branch')).toBeInTheDocument();
    expect(stat('Active rooms').getByText('1')).toBeInTheDocument();
    expect(stat('Active rooms').getByText('1 inactive')).toBeInTheDocument();
    expect(stat('Total beds').getByText('4')).toBeInTheDocument();
    expect(stat('Occupancy').getByText('50%')).toBeInTheDocument();
  });

  it('requires a room number and type, and shows the API error', async () => {
    serve({
      'rooms/hospitals': [{ id: 'h1', name: 'City Hospital', hospital_code: null }],
      'rooms/branches?hospital_id=h1': [{ id: 'b1', name: 'North', branch_code: null }],
    });
    const onSaved = vi.fn();
    renderWithProviders(<RoomModal room={null} onClose={vi.fn()} onSaved={onSaved} />);
    await waitFor(() => expect(screen.getByLabelText('Branch')).toHaveValue('b1'));

    // No errors until the first try to save; then each shows under its own field.
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Create Room' }));
    expect(alerts()).toEqual(['Room number is required.', 'Please select a room type.']);
    expect(screen.getByPlaceholderText('e.g. 101')).toHaveFocus();
    fireEvent.change(screen.getByPlaceholderText('e.g. 101'), { target: { value: '101' } });
    expect(alerts()).toEqual(['Please select a room type.']);
    fireEvent.click(screen.getByRole('button', { name: 'Create Room' }));
    expect(api.post).not.toHaveBeenCalled();

    vi.mocked(api.post).mockRejectedValueOnce(new Error('This room number already exists'));
    fireEvent.click(screen.getByRole('button', { name: /ICU/ }));
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Create Room' }));
    expect(await screen.findByText('This room number already exists')).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('offers only the branches of the selected hospital and saves both', async () => {
    serve({
      'rooms/hospitals': [
        { id: 'h1', name: 'City Hospital', hospital_code: null },
        { id: 'h2', name: 'Lake Hospital', hospital_code: null },
      ],
      'rooms/branches?hospital_id=h1': [
        { id: 'b1', name: 'North', branch_code: null },
        { id: 'b2', name: 'South', branch_code: null },
      ],
      'rooms/branches?hospital_id=h2': [
        { id: 'b3', name: 'East', branch_code: null },
        { id: 'b4', name: 'West', branch_code: null },
      ],
    });
    vi.mocked(api.post).mockResolvedValue({ data: room });
    const onSaved = vi.fn();
    renderWithProviders(<RoomModal room={null} onClose={vi.fn()} onSaved={onSaved} />);

    const hospital = screen.getByLabelText('Hospital');
    const branch = screen.getByLabelText('Branch');
    expect(branch).toBeDisabled();
    await within(hospital).findByText(/City Hospital/);
    fireEvent.change(hospital, { target: { value: 'h1' } });
    await within(branch).findByText(/South/);
    fireEvent.change(branch, { target: { value: 'b2' } });

    // Another hospital clears the branch and replaces the choices.
    fireEvent.change(hospital, { target: { value: 'h2' } });
    await within(branch).findByText(/West/);
    expect(branch).toHaveValue('');
    expect(within(branch).queryByText(/South/)).toBeNull();
    fireEvent.change(branch, { target: { value: 'b4' } });

    fireEvent.change(screen.getByPlaceholderText('e.g. 101'), { target: { value: ' 101 ' } });
    fireEvent.click(screen.getByRole('button', { name: /ICU/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Create Room' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.post).toHaveBeenCalledWith(
      'rooms',
      expect.objectContaining({
        hospital_id: 'h2',
        branch_id: 'b4',
        room_number: '101',
        room_type: 'ICU',
        status: 'Active',
      }),
    );
  });

  it('locks the location of a room with beds and keeps an occupied room active', () => {
    serve({ 'rooms/hospitals': [{ id: 'h1', name: 'City Hospital', hospital_code: null }] });
    renderWithProviders(<RoomModal room={room} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.getByLabelText('Hospital')).toBeDisabled();
    expect(screen.getByLabelText('Branch')).toBeDisabled();
    expect(screen.getByText(/its hospital\s+and branch are locked/)).toBeInTheDocument();
    const status = within(screen.getByRole('group', { name: 'Status' }));
    expect(status.getByRole('button', { name: /^Active/ })).toHaveAttribute('aria-pressed', 'true');
    expect(status.getByRole('button', { name: /^Inactive/ })).toBeDisabled();
  });

  it('never offers Occupied, and locks the status of an occupied bed', async () => {
    serve({ rooms: [room] });
    const { unmount } = renderWithProviders(
      <BedModal bed={bed} onClose={vi.fn()} onSaved={vi.fn()} />,
    );
    const status = within(screen.getByRole('group', { name: 'Status' }));
    expect(status.queryByRole('button', { name: /Occupied/ })).toBeNull();
    expect(status.getAllByRole('button').map((b) => b.textContent)).toEqual([
      expect.stringMatching(/^Available/),
      expect.stringMatching(/^Maintenance/),
      expect.stringMatching(/^Inactive/),
    ]);
    fireEvent.click(status.getByRole('button', { name: /Maintenance/ }));
    expect(status.getByRole('button', { name: /Maintenance/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    unmount();

    renderWithProviders(
      <BedModal bed={{ ...bed, status: 'Occupied' }} onClose={vi.fn()} onSaved={vi.fn()} />,
    );
    const locked = within(screen.getByRole('group', { name: 'Status' }));
    expect(locked.getByRole('button', { name: /Occupied/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    for (const button of locked.getAllByRole('button')) expect(button).toBeDisabled();
    expect(screen.getByLabelText('Room')).toBeDisabled();
    expect(screen.getByText(/room and status are locked/)).toBeInTheDocument();
    await waitFor(() => expect(api.get).toHaveBeenCalled());
  });

  it('books a bed from the branch, its active rooms and their available beds', async () => {
    serve({
      'rooms/branches': [
        { id: 'b1', name: 'North', branch_code: null },
        { id: 'b2', name: 'South', branch_code: null },
      ],
      'rooms?status=Active&branch_id=b1': [room],
      'beds?bookable=true&room_id=r1': [bed],
      'bed-bookings/patients?branch_id=b1': [
        { id: 'p1', name: 'Ravi', phone: null, patient_code: 'PT-1' },
      ],
    });
    vi.mocked(api.post).mockResolvedValue({ data: booking });
    const onSaved = vi.fn();
    renderWithProviders(<BedBookingModal booking={null} onClose={vi.fn()} onSaved={onSaved} />);

    expect(screen.getByLabelText('Room')).toBeDisabled();
    for (const [label, value, option] of [
      ['Branch', 'b1', /North/],
      ['Patient', 'p1', /Ravi/],
      ['Room', 'r1', /101/],
      ['Bed', 'd1', /B1/],
    ] as const) {
      const select = screen.getByLabelText(label);
      await within(select).findByText(option);
      fireEvent.change(select, { target: { value } });
    }
    fireEvent.change(screen.getByLabelText(/Admission date/), {
      target: { value: '2026-12-11T10:30' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Book Bed' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.post).toHaveBeenCalledWith('bed-bookings', {
      branch_id: 'b1',
      patient_id: 'p1',
      room_id: 'r1',
      bed_id: 'd1',
      admission_date: new Date('2026-12-11T10:30').toISOString(),
      remarks: '',
    });

    // Another branch starts the choices again.
    fireEvent.change(screen.getByLabelText('Branch'), { target: { value: 'b2' } });
    expect(screen.getByLabelText('Patient')).toHaveValue('');
    expect(screen.getByLabelText('Bed')).toBeDisabled();
  });

  it('edits a booking in the booking form, with its patient and bed locked', async () => {
    serve({});
    vi.mocked(api.put).mockResolvedValue({ data: booking });
    const onSaved = vi.fn();
    renderWithProviders(<BedBookingModal booking={booking} onClose={vi.fn()} onSaved={onSaved} />);

    expect(screen.getByText('Edit Booking')).toBeInTheDocument();
    for (const [label, value] of [
      ['Branch', 'b1'],
      ['Patient', 'p1'],
      ['Room', 'r1'],
      ['Bed', 'd1'],
    ] as const) {
      expect(screen.getByLabelText(label)).toHaveValue(value);
      expect(screen.getByLabelText(label)).toBeDisabled();
    }
    expect(screen.getByText(/cancel this booking and book the new bed/)).toBeInTheDocument();
    // Nothing is loaded for the locked choices.
    expect(api.get).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Remarks/), { target: { value: 'Needs oxygen' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.put).toHaveBeenCalledWith('bed-bookings/k1', {
      admission_date: new Date(booking.admission_date).toISOString(),
      remarks: 'Needs oxygen',
    });
  });

  it('discharges an active booking and offers no actions on a closed one', async () => {
    serve({
      'bed-bookings': [
        booking,
        { ...booking, id: 'k2', patient_name: 'Meena', booking_status: 'Cancelled' },
      ],
      'beds?bookable=true': [bed],
    });
    vi.mocked(api.post).mockResolvedValue({ data: booking });
    renderWithProviders(<BedBookingsPage />);

    await waitFor(() => expect(stat('Active admissions').getByText('1')).toBeInTheDocument());
    expect(stat('Available beds').getByText('1')).toBeInTheDocument();
    expect(stat('Total bookings').getByText('1 cancelled')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Discharge Meena' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel booking of Meena' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Discharge Ravi' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discharge' }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('bed-bookings/k1/discharge'));
  });

  it('hides booking actions a role does not have', async () => {
    localStorage.setItem('adminRole', 'Viewer');
    serve({ 'bed-bookings': [booking] });
    renderWithProviders(<BedBookingsPage />);
    expect(await screen.findByRole('button', { name: 'View booking of Ravi' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Discharge Ravi' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel booking of Ravi' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add Booking' })).toBeNull();
  });

  describe('view drawers', () => {
    const discharged: BedBooking = {
      ...booking,
      id: 'k0',
      patient_name: 'Mala',
      booking_status: 'Discharged',
      admission_date: '2026-11-01T10:00:00Z',
      discharge_date: '2026-11-04T10:00:00Z',
    };

    it('lists the beds of a room with the patient in each occupied bed', async () => {
      serve({
        'beds?room_id=r1': [
          { ...bed, id: 'd2', bed_number: 'B2', status: 'Maintenance' },
          { ...bed, status: 'Occupied' },
        ],
        'bed-bookings?room_id=r1&booking_status=Active': [booking],
      });
      const onEdit = vi.fn();
      renderWithProviders(<RoomDrawer room={room} onClose={vi.fn()} onEdit={onEdit} />);
      expect(screen.getByRole('progressbar', { name: 'Occupancy' })).toHaveAttribute(
        'aria-valuenow',
        '50',
      );
      expect(screen.getByText('City Hospital')).toBeInTheDocument();
      const first = (await screen.findByText('Bed B1')).closest<HTMLElement>('.profile-row')!;
      expect(within(first).getByText(/^Ravi · since/)).toBeInTheDocument();
      expect(within(first).getByText('Occupied')).toBeInTheDocument();
      expect(screen.getByText('Bed B1').compareDocumentPosition(screen.getByText('Bed B2'))).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      // The Client Portals view drawer: name on the header, cards of rows, Close and Edit.
      expect(document.querySelector('.profile-drawer .profile-name')).toHaveTextContent('Room 101');
      expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Edit room/ }));
      expect(onEdit).toHaveBeenCalled();
    });

    it('shows the current patient and the booking history of a bed', async () => {
      serve({ 'bed-bookings?bed_id=d1': [booking, discharged] });
      renderWithProviders(<BedDrawer bed={{ ...bed, status: 'Occupied' }} onClose={vi.fn()} />);
      expect(await screen.findByText('Current patient')).toBeInTheDocument();
      expect(screen.getByText('PT-1')).toBeInTheDocument();
      // The patient's phone, with a Call link, as in the Client Portals drawer.
      expect(screen.getByRole('link', { name: 'Call 9876543210' })).toHaveAttribute(
        'href',
        'tel:9876543210',
      );
      const history = screen.getByText('Booking history').closest('section')!;
      expect(within(history).getByText('Mala')).toBeInTheDocument();
      expect(within(history).getByText(/3 days/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Edit bed/ })).toBeNull();
    });

    it('does not load bookings for a role that cannot see them', () => {
      localStorage.setItem('adminRole', 'Viewer');
      serve({});
      renderWithProviders(<BedDrawer bed={bed} onClose={vi.fn()} />);
      expect(screen.getByText('Location')).toBeInTheDocument();
      expect(screen.queryByText('Booking history')).toBeNull();
      expect(vi.mocked(api.get).mock.calls.map(([url]) => url)).not.toContainEqual(
        expect.stringContaining('bed-bookings'),
      );
    });

    it('shows the stay of a booking and only the actions passed in', () => {
      const onDischarge = vi.fn();
      const { unmount } = renderWithProviders(
        <BookingDrawer booking={booking} onClose={vi.fn()} onDischarge={onDischarge} />,
      );
      expect(screen.getByText('Currently admitted')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Cancel Booking/ })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /Discharge/ }));
      expect(onDischarge).toHaveBeenCalled();
      unmount();

      renderWithProviders(<BookingDrawer booking={discharged} onClose={vi.fn()} />);
      expect(screen.getByText(/stayed 3 days/)).toBeInTheDocument();
      expect(screen.getByText('Length of stay')).toBeInTheDocument();
    });
  });
});
