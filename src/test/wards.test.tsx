import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import dayjs from 'dayjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdmissionLocationProvider } from '../features/wards/admissionLocation';
import BedBookingModal from '../features/wards/components/BedBookingModal';
import { BedCatalogDrawer } from '../features/wards/components/BedCatalogDrawer';
import { BedLayout } from '../features/wards/components/BedLayout';
import BedModal from '../features/wards/components/BedModal';
import { BookingActionDrawer } from '../features/wards/components/BookingParts';
import RoomModal from '../features/wards/components/RoomModal';
import { BedDrawer, BookingDrawer, RoomDrawer } from '../features/wards/components/WardDrawers';
import BedBookingsPage from '../features/wards/pages/BedBookingsPage';
import BedsPage from '../features/wards/pages/BedsPage';
import RoomsPage from '../features/wards/pages/RoomsPage';
import WardsPage from '../features/wards/pages/WardsPage';
import {
  type Bed,
  type BedBooking,
  type BookingHistory,
  type Room,
  type Ward,
} from '../features/wards/types';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const stamps = { created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z' };
const ward: Ward = {
  id: 'w1',
  hospital_id: 'h1',
  hospital_name: 'City Hospital',
  branch_id: 'b1',
  branch_name: 'North',
  ward_name: 'General Ward',
  ward_code: 'GW',
  description: null,
  status: 'Active',
  room_count: 1,
  active_rooms: 1,
  capacity: 4,
  bed_count: 2,
  available_beds: 1,
  occupied_beds: 1,
  ...stamps,
};
const room: Room = {
  id: 'r1',
  hospital_id: 'h1',
  hospital_name: 'City Hospital',
  branch_id: 'b1',
  branch_name: 'North',
  ward_id: 'w1',
  ward_name: 'General Ward',
  ward_code: 'GW',
  ward_status: 'Active',
  room_number: '101',
  room_name: 'Recovery',
  room_type: 'General',
  floor: '1st Floor',
  capacity: 4,
  layout_rows: 1,
  layout_columns: 4,
  status: 'Active',
  bed_count: 2,
  active_beds: 2,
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
  ward_id: 'w1',
  ward_name: 'General Ward',
  ward_code: 'GW',
  ward_status: 'Active',
  room_id: 'r1',
  room_number: '101',
  room_name: 'Recovery',
  room_type: 'General',
  floor: '2',
  room_status: 'Active',
  layout_rows: 1,
  layout_columns: 4,
  bed_number: 'B1',
  bed_name: null,
  bed_type_id: 't1',
  bed_type: 'ICU',
  row_position: 1,
  column_position: 1,
  tags: [{ id: 'g1', name: 'Oxygen', status: 'Active' }],
  status: 'Active',
  occupancy: 'Available',
  bookable: true,
  description: null,
  ...stamps,
};
/** The second bed of room 101, with a patient in it. */
const takenBed: Bed = {
  ...bed,
  id: 'd2',
  bed_number: 'B2',
  column_position: 2,
  tags: [],
  occupancy: 'Occupied',
  bookable: false,
};
const booking: BedBooking = {
  id: 'k1',
  admission_number: 'ADM-2026-00001',
  branch_id: 'b1',
  branch_name: 'North',
  hospital_id: 'h1',
  hospital_name: 'City Hospital',
  patient_id: 'p1',
  patient_name: 'Ravi',
  patient_phone: '9876543210',
  patient_gender: 'Male',
  patient_date_of_birth: null,
  patient_code: 'PT-1',
  ward_id: 'w1',
  ward_name: 'General Ward',
  ward_code: 'GW',
  room_id: 'r1',
  room_number: '101',
  room_name: 'Recovery',
  room_type: 'General',
  floor: '2',
  bed_id: 'd2',
  bed_number: 'B2',
  bed_name: null,
  bed_type: 'ICU',
  admission_date: '2026-12-01T10:00:00Z',
  admitted_at: '2026-12-01T10:00:00Z',
  admission_type: 'Emergency',
  admission_reason: 'Dengue',
  attending_doctor_id: 'doc1',
  attending_doctor_name: 'Dr. Asha',
  assigned_nurse_id: null,
  assigned_nurse_name: null,
  assigned_nurse_role: null,
  assigned_nurse_phone: null,
  department: 'General Medicine',
  discharge_requested_at: null,
  discharge_planned_date: null,
  discharge_reason: null,
  discharge_requested_by_name: null,
  discharge_date: null,
  discharge_notes: null,
  cancel_reason: null,
  cancelled_at: null,
  cancelled_by_name: null,
  created_by_name: 'Admin',
  booking_status: 'Active',
  remarks: null,
  ...stamps,
};
const waiting: BedBooking = {
  ...booking,
  id: 'k2',
  admission_number: 'ADM-2026-00002',
  patient_id: 'p2',
  patient_name: 'Meena',
  booking_status: 'Requested',
  ward_id: null,
  ward_name: null,
  ward_code: null,
  room_id: null,
  room_number: null,
  room_name: null,
  room_type: null,
  bed_id: null,
  bed_number: null,
  bed_type: null,
  admitted_at: null,
};
const leaving: BedBooking = {
  ...booking,
  id: 'k3',
  admission_number: 'ADM-2026-00003',
  patient_id: 'p3',
  patient_name: 'Kumar',
  booking_status: 'DischargeRequested',
  discharge_requested_at: '2026-12-10T10:00:00Z',
  discharge_planned_date: '2026-12-12T10:00:00Z',
  discharge_reason: 'Recovered',
};
const discharged: BedBooking = {
  ...booking,
  id: 'k0',
  admission_number: 'ADM-2026-00004',
  patient_id: 'p0',
  patient_name: 'Mala',
  booking_status: 'Discharged',
  admission_date: '2026-11-01T10:00:00Z',
  discharge_date: '2026-11-04T10:00:00Z',
};

/** Answers GETs by endpoint; the longest matching start of the URL wins. */
function serve(routes: Record<string, unknown>) {
  vi.mocked(api.get).mockImplementation((url: string) => {
    const key = Object.keys(routes)
      .filter((k) => url.startsWith(k))
      .sort((a, b) => b.length - a.length)[0];
    return Promise.resolve({ data: key ? routes[key] : [] });
  });
}

/** One card of the summary strip above a list. */
const stat = (label: string) =>
  within(
    screen
      .getAllByText(label)
      .map((el) => el.closest('li'))
      .find(Boolean)!,
  );
const alerts = () => screen.getAllByRole('alert').map((a) => a.textContent);
const pick = async (label: string, value: string, option: RegExp) => {
  const select = screen.getByLabelText(label);
  await within(select).findByText(option);
  fireEvent.change(select, { target: { value } });
};
const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));
/** The From and To inputs of the admission date range picker. */
const rangeInputs = () => {
  const from = screen.getByLabelText(/date range/);
  return { from, to: document.getElementById(`${from.id}_to`)! };
};
/** Types a date into a picker input and accepts it, as a keyboard user would. */
const typeDate = (input: HTMLElement, value: string) => {
  fireEvent.mouseDown(input);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.keyDown(input, { key: 'Enter' });
};

describe('wards, rooms, beds and admissions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  describe('rooms', () => {
    it('shows the room totals with their capacity', async () => {
      serve({ rooms: [room, { ...room, id: 'r2', room_number: '102', status: 'Inactive' }] });
      renderWithProviders(<RoomsPage />);
      await waitFor(() => expect(stat('Total rooms').getByText('2')).toBeInTheDocument());
      expect(stat('Active rooms').getByText('1 inactive')).toBeInTheDocument();
      expect(stat('Total beds').getByText('2 available · capacity 8')).toBeInTheDocument();
      expect(stat('Occupancy').getByText('50%')).toBeInTheDocument();
    });

    const roomRoutes = {
      'rooms/hospitals': [{ id: 'h1', name: 'City Hospital', hospital_code: null }],
      'rooms/branches?hospital_id=h1': [{ id: 'b1', name: 'North', branch_code: null }],
      'wards?branch_id=b1': [ward, { ...ward, id: 'w2', ward_name: 'ICU Ward', ward_code: 'ICU' }],
      'beds?room_id=r1': [bed, takenBed],
    };
    const roomType = (name: RegExp) =>
      within(screen.getByRole('group', { name: 'Room type' })).getByRole('button', { name });
    const layoutCard = (name: string) =>
      within(screen.getByRole('group', { name: 'Bed layout' })).getByRole('button', {
        name: new RegExp(`^${name}`),
      });

    it('asks for the room type before its capacity', async () => {
      serve({ ...roomRoutes, 'wards?branch_id=b1': [] });
      renderWithProviders(<RoomModal room={null} onClose={vi.fn()} onSaved={vi.fn()} />);
      await waitFor(() => expect(screen.getByLabelText('Branch')).toHaveValue('b1'));
      expect(screen.getByText(/Select a room type above/)).toBeInTheDocument();
      expect(screen.queryByLabelText(/^Capacity/)).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Create Room' }));
      expect(alerts()).toEqual([
        'Please select a ward.',
        'Floor is required.',
        'Room number is required.',
        'Please select a room type.',
      ]);
      // Rooms no longer have a description.
      expect(screen.queryByLabelText(/Description/)).toBeNull();
      expect(api.post).not.toHaveBeenCalled();
    });

    it('sets the capacity and layout from the room type', async () => {
      serve(roomRoutes);
      renderWithProviders(<RoomModal room={null} onClose={vi.fn()} onSaved={vi.fn()} />);
      await waitFor(() => expect(screen.getByLabelText('Branch')).toHaveValue('b1'));

      // General: 4 beds to start, on a 2 × 2 layout; other layouts of 4 can be chosen.
      fireEvent.click(roomType(/^General/));
      expect(screen.getByLabelText(/^Capacity/)).toHaveValue(4);
      expect(layoutCard('2 × 2')).toHaveAttribute('aria-pressed', 'true');
      expect(
        within(screen.getByRole('group', { name: 'Bed layout' }))
          .getAllByRole('button')
          .map((b) => b.textContent?.slice(0, 5)),
      ).toEqual(['1 × 4', '2 × 2', '4 × 1']);
      fireEvent.change(screen.getByLabelText(/^Capacity/), { target: { value: '6' } });
      expect(layoutCard('2 × 3')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getAllByRole('img', { name: /^Empty position/ })).toHaveLength(6);

      // Private: always one bed, 1 × 1, nothing to choose.
      fireEvent.click(roomType(/^Private/));
      expect(screen.getByText('1 bed · 1 row × 1 column')).toBeInTheDocument();
      expect(screen.queryByLabelText(/^Capacity/)).toBeNull();
      expect(screen.getAllByRole('img', { name: /^Empty position/ })).toHaveLength(1);

      // ICU: 2 beds to start, at most 20.
      fireEvent.click(roomType(/^ICU/));
      expect(screen.getByLabelText(/^Capacity/)).toHaveValue(2);
      expect(layoutCard('1 × 2')).toHaveAttribute('aria-pressed', 'true');
      fireEvent.change(screen.getByLabelText(/^Capacity/), { target: { value: '21' } });
      fireEvent.click(screen.getByRole('button', { name: 'Create Room' }));
      expect(alerts()).toContain('Enter a capacity from 1 to 20 beds.');
    });

    it('saves a room in its ward with the layout picked for its capacity', async () => {
      serve(roomRoutes);
      vi.mocked(api.post).mockResolvedValue({ data: room });
      const onSaved = vi.fn();
      renderWithProviders(<RoomModal room={null} onClose={vi.fn()} onSaved={onSaved} />);

      await pick('Ward', 'w2', /ICU Ward/);
      fireEvent.change(screen.getByPlaceholderText('e.g. 101'), { target: { value: ' 201 ' } });
      fireEvent.change(screen.getByLabelText(/^Floor/), { target: { value: ' 2nd Floor ' } });
      fireEvent.click(roomType(/^ICU/));
      fireEvent.change(screen.getByLabelText(/^Capacity/), { target: { value: '3' } });
      fireEvent.click(layoutCard('3 × 1'));
      fireEvent.click(screen.getByRole('button', { name: 'Create Room' }));

      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      expect(api.post).toHaveBeenCalledWith(
        'rooms',
        expect.objectContaining({
          branch_id: 'b1',
          ward_id: 'w2',
          room_number: '201',
          floor: '2nd Floor',
          room_type: 'ICU',
          capacity: 3,
          layout_rows: 3,
          layout_columns: 1,
        }),
      );
    });

    it('keeps the capacity and layout of a room around its beds', async () => {
      serve(roomRoutes);
      vi.mocked(api.put).mockResolvedValue({ data: room });
      const onSaved = vi.fn();
      renderWithProviders(<RoomModal room={room} onClose={vi.fn()} onSaved={onSaved} />);
      expect(screen.getByLabelText('Hospital')).toBeDisabled();
      expect(screen.getByText(/capacity cannot go below 2/)).toBeInTheDocument();
      // Two beds cannot become a private room.
      expect(roomType(/^Private/)).toBeDisabled();
      expect(roomType(/^Private/)).toHaveTextContent('Not with 2 beds');

      // Beds sit in columns 1 and 2, so a single column would leave one out.
      expect(await screen.findByRole('img', { name: /^Bed B2, Occupied/ })).toBeInTheDocument();
      expect(layoutCard('4 × 1')).toBeDisabled();

      fireEvent.change(screen.getByLabelText(/^Capacity/), { target: { value: '1' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
      expect(alerts()).toContain('This room has 2 beds, so the capacity cannot be less than 2.');
      expect(api.put).not.toHaveBeenCalled();

      // Down to the two beds, even with one occupied: 1 × 2 keeps both where they are.
      fireEvent.change(screen.getByLabelText(/^Capacity/), { target: { value: '2' } });
      expect(layoutCard('1 × 2')).toHaveAttribute('aria-pressed', 'true');
      expect(layoutCard('2 × 1')).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      expect(api.put).toHaveBeenCalledWith(
        'rooms/r1',
        expect.objectContaining({ capacity: 2, layout_rows: 1, layout_columns: 2 }),
      );
    });
  });

  describe('beds', () => {
    it('shows only free beds as choices on a layout to pick a bed from', () => {
      const onPickBed = vi.fn();
      renderWithProviders(
        <BedLayout
          label="Beds"
          rows={1}
          columns={4}
          beds={[
            bed,
            takenBed,
            {
              ...bed,
              id: 'd3',
              bed_number: 'B3',
              column_position: 3,
              status: 'Inactive',
              bookable: false,
              tags: [],
            },
          ]}
          mode="pick-bed"
          onPickBed={onPickBed}
        />,
      );
      const layout = within(screen.getByRole('group', { name: 'Beds' }));
      expect(layout.getAllByRole('button')).toHaveLength(1);
      fireEvent.click(layout.getByRole('button', { name: /^Bed B1, Available, ICU, Oxygen/ }));
      expect(onPickBed).toHaveBeenCalledWith(bed);
      expect(layout.getByRole('img', { name: /^Bed B2, Occupied/ })).toBeInTheDocument();
      expect(layout.getByRole('img', { name: /^Bed B3, Inactive/ })).toBeInTheDocument();
      expect(
        layout.getByRole('img', { name: 'Empty position: row 1, column 4' }),
      ).toBeInTheDocument();
    });

    it('dims free beds that do not match the type and tags looked for', () => {
      const icu = {
        ...bed,
        id: 'd3',
        bed_number: 'B3',
        column_position: 3,
        bed_type: 'ICU',
        tags: bed.tags,
      };
      renderWithProviders(
        <BedLayout
          label="Beds"
          rows={1}
          columns={3}
          beds={[{ ...bed, bed_type: 'General', tags: [] }, icu]}
          mode="pick-bed"
          onPickBed={vi.fn()}
          matches={(b) => b.bed_type === 'ICU'}
        />,
      );
      expect(screen.getByRole('button', { name: /^Bed B3, Available, ICU, Oxygen/ })).toBeEnabled();
      expect(
        screen.getByRole('button', { name: /^Bed B1, .*not matching the filter/ }),
      ).toHaveClass('opacity-40');
    });

    it('adds a bed with a type, tags and a free position in the room', async () => {
      serve({
        'rooms?status=Active': [room],
        'bed-types': [
          { id: 't1', name: 'ICU', description: null, status: 'Active', bed_count: 0, ...stamps },
        ],
        'bed-tags': [
          {
            id: 'g1',
            name: 'Oxygen',
            description: null,
            status: 'Active',
            bed_count: 0,
            ...stamps,
          },
          { id: 'g2', name: 'Old', description: null, status: 'Inactive', bed_count: 0, ...stamps },
        ],
        'beds?room_id=r1': [bed, takenBed],
      });
      vi.mocked(api.post).mockResolvedValue({ data: bed });
      const onSaved = vi.fn();
      renderWithProviders(<BedModal bed={null} onClose={vi.fn()} onSaved={onSaved} />);

      // Active and Inactive only: Occupied comes from admissions.
      const status = within(screen.getByRole('group', { name: 'Status' }));
      expect(status.getAllByRole('button').map((b) => b.textContent)).toEqual([
        expect.stringMatching(/^Active/),
        expect.stringMatching(/^Inactive/),
      ]);

      await pick('Room', 'r1', /101/);
      fireEvent.change(screen.getByPlaceholderText('e.g. B1'), { target: { value: 'B4' } });
      await pick('Bed type', 't1', /ICU/);
      const tags = within(await screen.findByRole('group', { name: 'Bed tags' }));
      expect(tags.queryByRole('button', { name: /Old/ })).toBeNull();
      fireEvent.click(tags.getByRole('button', { name: /Oxygen/ }));

      // The first free position is offered; another can be picked.
      expect(await screen.findByRole('button', { name: 'B4: row 1, column 3' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.getByLabelText('Row')).toHaveValue('1');
      expect(screen.getByLabelText('Column')).toHaveValue('3');
      // Taken spots cannot be chosen, on the plan or in the Column list.
      expect(
        screen.getByRole('img', { name: 'Bed B2 is here: row 1, column 2' }),
      ).toBeInTheDocument();
      expect(within(screen.getByLabelText('Column')).getByText(/Column 2/)).toBeDisabled();
      fireEvent.change(screen.getByLabelText('Column'), { target: { value: '4' } });
      expect(screen.getByRole('button', { name: 'B4: row 1, column 4' })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Place here: row 1, column 3' }));
      fireEvent.click(screen.getByRole('button', { name: 'Place here: row 1, column 4' }));
      fireEvent.click(screen.getByRole('button', { name: 'Create Bed' }));

      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      expect(api.post).toHaveBeenCalledWith(
        'beds',
        expect.objectContaining({
          room_id: 'r1',
          bed_number: 'B4',
          bed_type_id: 't1',
          tag_ids: ['g1'],
          row_position: 1,
          column_position: 4,
          status: 'Active',
        }),
      );
    });

    it('offers the bed types of the room type, then the tags of the bed type', async () => {
      const entry = (id: string, name: string, extra: object) => ({
        id,
        name,
        description: null,
        status: 'Active',
        bed_count: 0,
        ...stamps,
        ...extra,
      });
      serve({
        'rooms?status=Active': [room],
        'bed-types': [
          entry('t1', 'ICU', { room_types: ['ICU'], tag_ids: ['g1', 'g2'] }),
          entry('t2', 'General', { room_types: ['General', 'ICU'], tag_ids: ['g1'] }),
        ],
        'bed-tags': [entry('g1', 'Oxygen', {}), entry('g2', 'Ventilator', {})],
        'beds?room_id=r1': [],
      });
      vi.mocked(api.post).mockResolvedValue({ data: bed });
      const onSaved = vi.fn();
      renderWithProviders(<BedModal bed={null} onClose={vi.fn()} onSaved={onSaved} />);

      await pick('Room', 'r1', /101/);
      // A General room: ICU beds are not used in it.
      const typeSelect = screen.getByLabelText('Bed type');
      await within(typeSelect).findByText('General');
      expect(within(typeSelect).queryByText(/^ICU/)).toBeNull();
      expect(screen.getByText('Choose a bed type to see its tags.')).toBeInTheDocument();

      fireEvent.change(typeSelect, { target: { value: 't2' } });
      const tags = within(await screen.findByRole('group', { name: 'Bed tags' }));
      expect(tags.getAllByRole('button').map((b) => b.textContent)).toEqual(['Oxygen']);
      fireEvent.click(tags.getByRole('button', { name: /Oxygen/ }));
      fireEvent.change(screen.getByPlaceholderText('e.g. B1'), { target: { value: 'B5' } });
      fireEvent.click(screen.getByRole('button', { name: 'Create Bed' }));

      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      expect(api.post).toHaveBeenCalledWith(
        'beds',
        expect.objectContaining({ bed_type_id: 't2', tag_ids: ['g1'] }),
      );
    });

    it('keeps an occupied bed active', () => {
      serve({ 'rooms?status=Active': [room] });
      renderWithProviders(<BedModal bed={takenBed} onClose={vi.fn()} onSaved={vi.fn()} />);
      const status = within(screen.getByRole('group', { name: 'Status' }));
      expect(status.getByRole('button', { name: /^Active/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(status.getByRole('button', { name: /^Inactive/ })).toBeDisabled();
      expect(screen.getByText(/A patient is in this bed/)).toBeInTheDocument();
    });

    it('adds a bed type to the catalog', async () => {
      serve({ 'bed-types': [] });
      vi.mocked(api.post).mockResolvedValue({ data: {} });
      const onChanged = vi.fn();
      renderWithProviders(
        <BedCatalogDrawer kind="types" onClose={vi.fn()} onChanged={onChanged} />,
      );
      expect(await screen.findByText('No bed types yet.')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Add bed type/ }));
      fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'Pediatric' } });
      fireEvent.click(screen.getByRole('button', { name: 'Add bed type' }));
      await waitFor(() => expect(onChanged).toHaveBeenCalled());
      expect(api.post).toHaveBeenCalledWith(
        'bed-types',
        expect.objectContaining({ name: 'Pediatric', status: 'Active' }),
      );
    });

    it('sets the room types a bed type is used in and the tags it allows', async () => {
      const oxygen = {
        id: 'g1',
        name: 'Oxygen',
        description: null,
        status: 'Active',
        bed_count: 0,
        bed_type_ids: [],
        ...stamps,
      };
      serve({ 'bed-types': [], 'bed-tags': [oxygen] });
      vi.mocked(api.post).mockResolvedValue({ data: {} });
      const onChanged = vi.fn();
      renderWithProviders(
        <BedCatalogDrawer kind="types" onClose={vi.fn()} onChanged={onChanged} />,
      );
      fireEvent.click(await screen.findByRole('button', { name: /Add bed type/ }));
      fireEvent.change(screen.getByLabelText(/Name/), { target: { value: 'Critical' } });

      // Every room type to start with; at least one is needed.
      const rooms = within(screen.getByRole('group', { name: 'Used in room types' }));
      for (const t of ['General', 'Private', 'ICU', 'Isolation']) {
        fireEvent.click(rooms.getByRole('button', { name: new RegExp(t) }));
      }
      fireEvent.click(screen.getByRole('button', { name: 'Add bed type' }));
      expect(await screen.findByText('Please select at least one room type.')).toBeInTheDocument();
      expect(api.post).not.toHaveBeenCalled();

      fireEvent.click(rooms.getByRole('button', { name: /ICU/ }));
      const tags = within(await screen.findByRole('group', { name: 'Tags its beds can carry' }));
      fireEvent.click(tags.getByRole('button', { name: /Oxygen/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Add bed type' }));
      await waitFor(() => expect(onChanged).toHaveBeenCalled());
      expect(api.post).toHaveBeenCalledWith(
        'bed-types',
        expect.objectContaining({ name: 'Critical', room_types: ['ICU'], tag_ids: ['g1'] }),
      );
    });

    it('lists the bed types that use each tag', async () => {
      serve({
        'bed-tags': [
          {
            id: 'g1',
            name: 'Oxygen',
            description: null,
            status: 'Active',
            bed_count: 1,
            bed_type_ids: ['t1'],
            ...stamps,
          },
        ],
        'bed-types': [
          { id: 't1', name: 'ICU', description: null, status: 'Active', bed_count: 1, ...stamps },
        ],
      });
      renderWithProviders(<BedCatalogDrawer kind="tags" onClose={vi.fn()} onChanged={vi.fn()} />);
      expect(await screen.findByText('Used with: ICU')).toBeInTheDocument();
    });

    it.each([
      ['types', 'Add bed type'],
      ['tags', 'Add bed tag'],
    ] as const)('puts %s Add in the drawer header, not the footer', async (kind, label) => {
      serve({ 'bed-types': [], 'bed-tags': [] });
      renderWithProviders(<BedCatalogDrawer kind={kind} onClose={vi.fn()} onChanged={vi.fn()} />);
      const add = await screen.findByRole('button', { name: label });
      expect(add.closest('.ui-modal-head')).not.toBeNull();
      expect(add.closest('.ui-modal-foot')).toBeNull();
      const foot = document.querySelector<HTMLElement>('.ui-modal-foot')!;
      expect(within(foot).queryByRole('button', { name: label })).toBeNull();

      // While adding, the header has no second Add; Save is at the bottom of the form.
      fireEvent.click(add);
      const head = document.querySelector<HTMLElement>('.ui-modal-head')!;
      expect(within(head).queryByRole('button', { name: label })).toBeNull();
      expect(
        within(document.querySelector<HTMLElement>('.ui-modal-foot')!).getByRole('button', {
          name: label,
        }),
      ).toHaveAttribute('type', 'submit');
    });

    it('filters the catalog by its figures and by search', async () => {
      const entry = (id: string, name: string, status: string, bed_count: number) => ({
        id,
        name,
        description: `${name} beds`,
        status,
        bed_count,
        room_types: ['ICU'],
        tag_ids: [],
        ...stamps,
      });
      serve({
        'bed-types': [
          entry('t1', 'Critical', 'Active', 3),
          entry('t2', 'Pediatric', 'Active', 0),
          entry('t3', 'Old', 'Inactive', 1),
        ],
        'bed-tags': [],
      });
      renderWithProviders(<BedCatalogDrawer kind="types" onClose={vi.fn()} onChanged={vi.fn()} />);
      const list = await screen.findByRole('list', { name: 'Bed types' });
      expect(within(list).getAllByRole('listitem')).toHaveLength(3);
      expect(within(list).getByText('On 3 beds')).toBeInTheDocument();
      // A bed type in use cannot be deleted; an unused one can.
      expect(screen.getByRole('button', { name: 'Delete Critical' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Delete Pediatric' })).toBeEnabled();

      const summary = within(screen.getByRole('list', { name: 'Bed types summary' }));
      fireEvent.click(summary.getByRole('button', { name: 'Show inactive' }));
      expect(within(list).getAllByRole('listitem')).toHaveLength(1);
      expect(within(list).getByText('Old')).toBeInTheDocument();
      fireEvent.click(summary.getByRole('button', { name: 'Show not on any bed' }));
      expect(within(list).getByText('Pediatric')).toBeInTheDocument();
      expect(within(list).getAllByRole('listitem')).toHaveLength(1);

      fireEvent.click(summary.getByRole('button', { name: 'Show all bed types' }));
      fireEvent.change(screen.getByRole('searchbox', { name: 'Search bed types' }), {
        target: { value: 'crit' },
      });
      expect(within(list).getAllByRole('listitem')).toHaveLength(1);
      fireEvent.change(screen.getByRole('searchbox', { name: 'Search bed types' }), {
        target: { value: 'nothing like it' },
      });
      expect(screen.getByText(/No bed types match/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
      expect(
        within(screen.getByRole('list', { name: 'Bed types' })).getAllByRole('listitem'),
      ).toHaveLength(3);
    });

    it('edits a bed type in the drawer, warns that beds have it, and goes back to the list', async () => {
      serve({
        'bed-types': [
          {
            id: 't1',
            name: 'Critical',
            description: null,
            status: 'Active',
            bed_count: 2,
            room_types: ['ICU'],
            tag_ids: [],
            ...stamps,
          },
        ],
        'bed-tags': [],
      });
      vi.mocked(api.put).mockResolvedValue({ data: {} });
      const onChanged = vi.fn();
      renderWithProviders(
        <BedCatalogDrawer kind="types" onClose={vi.fn()} onChanged={onChanged} />,
      );
      fireEvent.click(await screen.findByRole('button', { name: 'Edit Critical' }));
      const form = within(screen.getByRole('form', { name: 'Edit bed type' }));
      expect(form.getByText(/2 beds have this bed type/)).toBeInTheDocument();
      expect(form.getByLabelText(/Name/)).toHaveValue('Critical');
      // The list makes way for the form, and comes back with Back.
      expect(screen.queryByRole('list', { name: 'Bed types' })).toBeNull();
      fireEvent.click(form.getByRole('button', { name: /All bed types/ }));
      expect(await screen.findByRole('list', { name: 'Bed types' })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Edit Critical' }));
      fireEvent.click(screen.getByRole('button', { name: /^Inactive/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
      await waitFor(() => expect(onChanged).toHaveBeenCalled());
      expect(api.put).toHaveBeenCalledWith(
        'bed-types/t1',
        expect.objectContaining({ name: 'Critical', status: 'Inactive', room_types: ['ICU'] }),
      );
    });
  });

  describe('admission', { timeout: 30_000 }, () => {
    const wizardRoutes = {
      'rooms/hospitals': [{ id: 'h1', name: 'City Hospital', hospital_code: null }],
      'rooms/branches': [
        {
          id: 'b1',
          name: 'North',
          branch_code: null,
          hospital_id: 'h1',
          hospital_name: 'City Hospital',
        },
      ],
      'bed-bookings/patients?hospital_id=h1': [
        {
          id: 'p1',
          name: 'Ravi',
          phone: null,
          gender: 'Male',
          date_of_birth: null,
          patient_code: 'PT-1',
          blood_group: 'O+',
          branch_id: null,
          branch_name: null,
        },
      ],
      'bed-bookings/doctors?branch_id=b1': [
        { id: 'doc1', name: 'Dr. Asha', specialization: 'General Medicine' },
      ],
      // Staff Management records with a nurse role.
      'bed-bookings/nurses?branch_id=b1': [
        { id: 'n1', name: 'Meena', role: 'Senior Nurse', phone: null, staff_code: 'STF-1' },
      ],
      'wards?branch_id=b1': [ward],
      'rooms?status=Active&branch_id=b1': [room],
      'beds?room_id=r1': [bed, takenBed],
    };

    it('admits a patient step by step into a free bed', async () => {
      serve(wizardRoutes);
      vi.mocked(api.post).mockResolvedValue({ data: booking });
      const onSaved = vi.fn();
      renderWithProviders(<BedBookingModal booking={null} onClose={vi.fn()} onSaved={onSaved} />);

      // Step 1: hospital, branch and patient. The only hospital and branch are chosen already.
      await waitFor(() => expect(screen.getByLabelText('Hospital')).toHaveValue('h1'));
      await waitFor(() => expect(screen.getByLabelText('Branch')).toHaveValue('b1'));
      next();
      expect(alerts()).toEqual(['Please select a patient.']);
      await pick('Patient', 'p1', /Ravi/);
      expect(screen.getByText('PT-1 · Male')).toBeInTheDocument();
      expect(screen.getByText('O+')).toBeInTheDocument();
      expect(screen.getByText('Any branch')).toBeInTheDocument();
      next();

      // Step 2: details. The only branch is chosen; the doctor's specialty fills the department.
      expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent(
        'Admission details',
      );
      // The hospital and branch of step 1 are shown.
      expect(screen.getByLabelText('Hospital')).toHaveValue('City Hospital');
      expect(screen.getByLabelText('Branch')).toHaveValue('North');
      next();
      expect(alerts()).toEqual([
        'Please choose the To date of the range.',
        'Please select the admission type.',
      ]);
      fireEvent.click(screen.getByRole('button', { name: /^Emergency/ }));
      // One date range field: From and To in the same picker.
      const { from, to } = rangeInputs();
      typeDate(from, '11 Dec 2026, 10:30');
      typeDate(to, '14 Dec 2026, 12:00');
      expect(screen.getByText(/Admission duration/)).toHaveTextContent('3 days');
      await pick('Attending doctor', 'doc1', /Dr. Asha/);
      expect(screen.getByLabelText('Department')).toHaveValue('General Medicine');
      await pick('Assigned nurse', 'n1', /Meena/);
      next();

      // Step 3: the bed, on the room's layout. Taken beds cannot be picked.
      next();
      expect(alerts()).toEqual([
        'Please select a ward.',
        'Please select a room.',
        'Please pick an available bed.',
      ]);
      // The ward is required; its rooms are listed once it is chosen.
      expect(screen.getByLabelText('Room')).toBeDisabled();
      await pick('Ward', 'w1', /General Ward/);
      await pick('Room', 'r1', /101/);
      expect(await screen.findByRole('img', { name: /^Bed B2, Occupied/ })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /^Bed B1, Available/ }));
      next();

      // Step 4: the summary of every step, then save.
      const summary = (title: string) => within(screen.getByRole('region', { name: title }));
      expect(summary('Patient').getByText('Ravi')).toBeInTheDocument();
      expect(summary('Hospital').getByText('City Hospital')).toBeInTheDocument();
      expect(summary('Hospital').getByText('North')).toBeInTheDocument();
      expect(summary('Hospital').getByText('Meena')).toBeInTheDocument();
      expect(summary('Admission').getByText('3 days')).toBeInTheDocument();
      expect(summary('Bed').getByText('ICU')).toBeInTheDocument();
      expect(summary('Bed').getByText('Oxygen')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Confirm Admission' }));
      await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Patient admitted', booking));
      expect(api.post).toHaveBeenCalledWith('bed-bookings', {
        mode: 'admit',
        branch_id: 'b1',
        patient_id: 'p1',
        room_id: 'r1',
        bed_id: 'd1',
        admission_date: new Date('2026-12-11T10:30').toISOString(),
        discharge_planned_date: new Date('2026-12-14T12:00').toISOString(),
        admission_type: 'Emergency',
        admission_reason: '',
        attending_doctor_id: 'doc1',
        assigned_nurse_id: 'n1',
        department: 'General Medicine',
        remarks: '',
      });
    });

    it('adds a patient to the To Admit list without a bed', async () => {
      serve(wizardRoutes);
      vi.mocked(api.post).mockResolvedValue({ data: waiting });
      const onSaved = vi.fn();
      renderWithProviders(<BedBookingModal booking={null} onClose={vi.fn()} onSaved={onSaved} />);
      await waitFor(() => expect(screen.getByLabelText('Hospital')).toHaveValue('h1'));
      await pick('Patient', 'p1', /Ravi/);
      next();
      fireEvent.click(screen.getByRole('button', { name: /^Add to To Admit/ }));
      fireEvent.click(screen.getByRole('button', { name: /^Elective/ }));
      typeDate(rangeInputs().from, '30 Dec 2098, 09:00');
      typeDate(rangeInputs().to, '01 Jan 2099, 12:00');
      next();
      // The bed step is skipped.
      expect(screen.getByRole('region', { name: 'Bed' })).toBeInTheDocument();
      expect(screen.getByText(/None yet/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Add to To Admit' }));
      await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Added to the To Admit list', waiting));
      const body = vi.mocked(api.post).mock.calls[0]![1] as Record<string, unknown>;
      expect(body).toMatchObject({ mode: 'request', patient_id: 'p1', admission_type: 'Elective' });
      expect(body).not.toHaveProperty('bed_id');
    });

    const planned = { ...booking, discharge_planned_date: '2026-12-05T12:00:00.000Z' };

    it('edits an admission in the same four steps, starting from what was saved', async () => {
      serve(wizardRoutes);
      vi.mocked(api.put).mockResolvedValue({ data: booking });
      const onSaved = vi.fn();
      renderWithProviders(
        <BedBookingModal booking={planned} onClose={vi.fn()} onSaved={onSaved} />,
      );
      expect(screen.getByText('Edit Admission')).toBeInTheDocument();
      expect(
        within(screen.getByRole('list', { name: 'Admission steps' })).getAllByRole('button'),
      ).toHaveLength(4);

      // Step 1: the saved patient, in a hospital and branch that stay the same.
      expect(screen.getByLabelText('Hospital')).toHaveValue('h1');
      expect(screen.getByLabelText('Hospital')).toBeDisabled();
      expect(screen.getByLabelText('Branch')).toHaveValue('b1');
      expect(screen.getByLabelText('Branch')).toBeDisabled();
      expect(screen.getByLabelText('Patient')).toHaveValue('p1');

      // Any step can be opened directly; the details are filled in.
      fireEvent.click(screen.getByRole('button', { name: /Admission details/ }));
      expect(screen.getByRole('button', { name: /^Emergency/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await waitFor(() => expect(screen.getByLabelText('Attending doctor')).toHaveValue('doc1'));
      expect(screen.getByLabelText('Department')).toHaveValue('General Medicine');
      expect(rangeInputs().to).toHaveValue(
        dayjs(planned.discharge_planned_date).format('DD MMM YYYY, HH:mm'),
      );
      fireEvent.change(screen.getByLabelText(/Notes/), { target: { value: 'Needs oxygen' } });

      // Step 3: the current bed is selected.
      next();
      expect(
        await screen.findByRole('button', { name: /^Bed B2, Occupied.*Current bed/ }),
      ).toHaveAttribute('aria-pressed', 'true');
      next();

      expect(screen.getByText(/Room 101 · Bed B2 \(no change\)/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
      await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Admission updated', booking));
      // Unchanged From and To dates are sent as they were saved.
      expect(api.put).toHaveBeenCalledWith('bed-bookings/k1', {
        patient_id: 'p1',
        admission_date: booking.admission_date,
        discharge_planned_date: planned.discharge_planned_date,
        admission_type: 'Emergency',
        admission_reason: 'Dengue',
        attending_doctor_id: 'doc1',
        assigned_nurse_id: null,
        department: 'General Medicine',
        remarks: 'Needs oxygen',
      });
    });

    it('corrects a wrongly recorded bed only with a reason', async () => {
      serve(wizardRoutes);
      vi.mocked(api.put).mockResolvedValue({ data: booking });
      const onSaved = vi.fn();
      renderWithProviders(
        <BedBookingModal booking={planned} onClose={vi.fn()} onSaved={onSaved} />,
      );
      fireEvent.click(screen.getByRole('button', { name: /Ward, room and bed/ }));
      fireEvent.click(await screen.findByRole('button', { name: /^Bed B1, Available/ }));
      next();
      expect(alerts()).toEqual(['Please give the reason for the change.']);
      fireEvent.change(screen.getByLabelText(/Reason for the bed change/), {
        target: { value: 'Wrong bed chosen' },
      });
      next();
      expect(screen.getByText('Wrong bed chosen')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      expect(api.put).toHaveBeenCalledWith(
        'bed-bookings/k1',
        expect.objectContaining({
          room_id: 'r1',
          bed_id: 'd1',
          bed_change_reason: 'Wrong bed chosen',
        }),
      );
    });

    it('admits a waiting patient from the edit form', async () => {
      serve(wizardRoutes);
      vi.mocked(api.put).mockResolvedValue({ data: booking });
      const onSaved = vi.fn();
      renderWithProviders(
        <BedBookingModal
          booking={{ ...waiting, patient_id: 'p1', discharge_planned_date: '2099-01-01T12:00:00Z' }}
          onClose={vi.fn()}
          onSaved={onSaved}
        />,
      );
      next();
      // Still on To Admit, the bed step is skipped.
      expect(screen.getByRole('button', { name: /^Keep in To Admit/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      fireEvent.click(screen.getByRole('button', { name: /^Admit now/ }));
      next();
      await pick('Ward', 'w1', /General Ward/);
      await pick('Room', 'r1', /101/);
      fireEvent.click(await screen.findByRole('button', { name: /^Bed B1, Available/ }));
      next();
      fireEvent.click(screen.getByRole('button', { name: 'Save & Admit' }));
      await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Patient admitted', booking));
      const body = vi.mocked(api.put).mock.calls[0]![1] as Record<string, unknown>;
      expect(body).toMatchObject({ patient_id: 'p1', room_id: 'r1', bed_id: 'd1' });
      expect(body).not.toHaveProperty('bed_change_reason');
    });

    /** Opens the last step of the edit form, checking each step on the way, and saves. */
    const saveEdit = async (onSaved: ReturnType<typeof vi.fn>) => {
      fireEvent.click(screen.getByRole('button', { name: /Review and admit/ }));
      fireEvent.click(await screen.findByRole('button', { name: 'Save Changes' }));
      await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Admission updated', booking));
      return vi.mocked(api.put).mock.calls[0]![1] as Record<string, unknown>;
    };

    it('sends an unchanged admission date exactly as saved, seconds included', async () => {
      serve(wizardRoutes);
      vi.mocked(api.put).mockResolvedValue({ data: booking });
      const onSaved = vi.fn();
      const saved = { ...planned, admission_date: '2026-12-01T10:00:37.250Z' };
      renderWithProviders(<BedBookingModal booking={saved} onClose={vi.fn()} onSaved={onSaved} />);
      const body = await saveEdit(onSaved);
      expect(body.admission_date).toBe('2026-12-01T10:00:37.250Z');
      expect(body.discharge_planned_date).toBe(planned.discharge_planned_date);
    });

    it('sends a new admission date once the From date is changed', async () => {
      serve(wizardRoutes);
      vi.mocked(api.put).mockResolvedValue({ data: booking });
      const onSaved = vi.fn();
      const saved = { ...planned, admission_date: '2026-12-01T10:00:37.250Z' };
      renderWithProviders(<BedBookingModal booking={saved} onClose={vi.fn()} onSaved={onSaved} />);
      fireEvent.click(screen.getByRole('button', { name: /Admission details/ }));
      typeDate(rangeInputs().from, '02 Dec 2026, 09:15');
      typeDate(rangeInputs().to, '06 Dec 2026, 12:00');
      const body = await saveEdit(onSaved);
      expect(body.admission_date).toBe(new Date('2026-12-02T09:15').toISOString());
      expect(body.discharge_planned_date).toBe(new Date('2026-12-06T12:00').toISOString());
    });

    it('keeps an older admission without an expected discharge date blank', async () => {
      serve(wizardRoutes);
      vi.mocked(api.put).mockResolvedValue({ data: booking });
      const onSaved = vi.fn();
      // `booking` was saved with no discharge_planned_date.
      renderWithProviders(
        <BedBookingModal booking={booking} onClose={vi.fn()} onSaved={onSaved} />,
      );
      const body = await saveEdit(onSaved);
      expect(body.discharge_planned_date).toBeNull();
    });

    it('corrects the patient of an admission from the patients of its branch', async () => {
      serve({
        ...wizardRoutes,
        'bed-bookings/patients?branch_id=b1': [
          {
            id: 'p5',
            name: 'Lakshmi',
            phone: null,
            gender: 'Female',
            date_of_birth: null,
            patient_code: 'PT-5',
            blood_group: null,
            branch_id: 'b1',
            branch_name: 'North',
          },
        ],
      });
      vi.mocked(api.put).mockResolvedValue({ data: booking });
      const onSaved = vi.fn();
      renderWithProviders(
        <BedBookingModal booking={planned} onClose={vi.fn()} onSaved={onSaved} />,
      );
      // The saved patient stays listed next to the patients free to admit.
      await pick('Patient', 'p5', /Lakshmi/);
      expect(screen.getByLabelText('Patient')).toHaveValue('p5');
      const body = await saveEdit(onSaved);
      expect(body.patient_id).toBe('p5');
    });

    it('transfers a patient only with a reason and a new bed', async () => {
      serve({
        'wards?branch_id=b1': [ward],
        'rooms?status=Active&branch_id=b1': [room],
        'beds?room_id=r1': [bed, takenBed],
      });
      vi.mocked(api.post).mockResolvedValue({ data: booking });
      const onDone = vi.fn();
      renderWithProviders(
        <BookingActionDrawer
          action="transfer"
          booking={booking}
          onClose={vi.fn()}
          onDone={onDone}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Transfer Patient' }));
      expect(alerts()).toEqual([
        'Please select a ward.',
        'Please select a room.',
        'Please pick an available bed.',
        'Please give a reason.',
      ]);
      await pick('Ward', 'w1', /General Ward/);
      await pick('Room', 'r1', /101/);
      // The patient's own bed is marked, and cannot be chosen.
      expect(
        await screen.findByRole('img', { name: /^Bed B2, Occupied, ICU, Current bed/ }),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /^Bed B1/ }));
      fireEvent.change(screen.getByLabelText(/Transfer reason/), {
        target: { value: 'Needs oxygen' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Transfer Patient' }));
      await waitFor(() => expect(onDone).toHaveBeenCalledWith('Patient transferred', booking));
      expect(api.post).toHaveBeenCalledWith('bed-bookings/k1/transfer', {
        room_id: 'r1',
        bed_id: 'd1',
        reason: 'Needs oxygen',
      });
    });

    it('requests a discharge with a planned date and reason', async () => {
      vi.mocked(api.post).mockResolvedValue({ data: leaving });
      const onDone = vi.fn();
      renderWithProviders(
        <BookingActionDrawer
          action="discharge-request"
          booking={booking}
          onClose={vi.fn()}
          onDone={onDone}
        />,
      );
      expect(
        screen.getByText(/keeps the bed until the discharge is completed/),
      ).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/Planned discharge/), {
        target: { value: '2026-12-20T09:00' },
      });
      fireEvent.change(screen.getByLabelText(/Discharge reason/), {
        target: { value: 'Recovered' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Request Discharge' }));
      await waitFor(() => expect(onDone).toHaveBeenCalledWith('Discharge requested', leaving));
      expect(api.post).toHaveBeenCalledWith('bed-bookings/k1/discharge-request', {
        planned_date: new Date('2026-12-20T09:00').toISOString(),
        reason: 'Recovered',
      });
    });

    it('shows the API error when a cancellation is refused', async () => {
      vi.mocked(api.post).mockRejectedValueOnce(
        new Error('Only a pending admission request can be cancelled.'),
      );
      const onDone = vi.fn();
      renderWithProviders(
        <BookingActionDrawer action="cancel" booking={waiting} onClose={vi.fn()} onDone={onDone} />,
      );
      fireEvent.change(screen.getByLabelText(/Cancellation reason/), {
        target: { value: 'Went home' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'Cancel Request' }));
      expect(
        await screen.findByText('Only a pending admission request can be cancelled.'),
      ).toBeInTheDocument();
      expect(api.post).toHaveBeenCalledWith('bed-bookings/k2/cancel', { reason: 'Went home' });
      expect(onDone).not.toHaveBeenCalled();
    });
  });

  // The bookings list is a large page to render in jsdom.
  describe('bed booking page', { timeout: 30_000 }, () => {
    const list = {
      'bed-bookings': [booking, waiting, leaving, discharged],
      'beds?bookable=true': [bed],
    };

    it('sorts admissions into the To Admit, Admitted, To Discharge and History lists', async () => {
      serve(list);
      renderWithProviders(<BedBookingsPage />);
      await waitFor(() => expect(stat('To admit').getByText('1')).toBeInTheDocument());
      // Patients waiting for discharge are still in their beds.
      expect(stat('Admitted').getByText('2')).toBeInTheDocument();
      expect(stat('Available beds').getByText('1')).toBeInTheDocument();

      const tabs = within(screen.getByRole('group', { name: 'Filter admissions' }));
      expect(tabs.getByRole('button', { name: /Admitted/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.getAllByText('Ravi').length).toBeGreaterThan(0);
      expect(screen.queryByText('Meena')).toBeNull();

      fireEvent.click(tabs.getByRole('button', { name: /To Admit/ }));
      expect(await screen.findAllByText('Meena')).not.toHaveLength(0);
      expect(screen.queryByText('Ravi')).toBeNull();
      expect(screen.getByRole('button', { name: 'Admit Meena' })).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Cancel admission request of Meena' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Discharge Meena/ })).toBeNull();

      fireEvent.click(tabs.getByRole('button', { name: /History/ }));
      expect(await screen.findAllByText('Mala')).not.toHaveLength(0);
      expect(screen.queryByRole('button', { name: /Edit admission of Mala/ })).toBeNull();
      expect(screen.queryByRole('button', { name: /Transfer Mala/ })).toBeNull();
    });

    it('shows the admission number the backend gave each admission', async () => {
      serve(list);
      renderWithProviders(<BedBookingsPage />);
      expect(
        await screen.findByRole('columnheader', { name: /Admission No./ }),
      ).toBeInTheDocument();
      expect(screen.getByText('ADM-2026-00001')).toBeInTheDocument();
      // Admissions on other lists show their own numbers there.
      expect(screen.queryByText('ADM-2026-00002')).toBeNull();
      fireEvent.click(
        within(screen.getByRole('group', { name: 'Filter admissions' })).getByRole('button', {
          name: /To Admit/,
        }),
      );
      expect(await screen.findByText('ADM-2026-00002')).toBeInTheDocument();
    });

    it('offers the next step for each admission', async () => {
      serve(list);
      renderWithProviders(<BedBookingsPage />);
      // Admitted: transfer or start the discharge; the bed is not freed yet.
      expect(
        await screen.findByRole('button', { name: 'Request discharge of Ravi' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Transfer Ravi' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Discharge Ravi' })).toBeNull();

      fireEvent.click(
        within(screen.getByRole('group', { name: 'Filter admissions' })).getByRole('button', {
          name: /To Discharge/,
        }),
      );
      fireEvent.click(await screen.findByRole('button', { name: 'Discharge Kumar' }));
      expect(await screen.findByText(/planned for/)).toBeInTheDocument();
      vi.mocked(api.post).mockResolvedValue({ data: leaving });
      fireEvent.click(screen.getByRole('button', { name: 'Complete Discharge' }));
      await waitFor(() =>
        expect(api.post).toHaveBeenCalledWith('bed-bookings/k3/discharge', { notes: null }),
      );
    });

    it('withdraws a discharge request after asking', async () => {
      serve({ ...list });
      vi.mocked(api.delete).mockResolvedValue({ data: booking });
      renderWithProviders(<BedBookingsPage />);
      fireEvent.click(
        within(await screen.findByRole('group', { name: 'Filter admissions' })).getByRole(
          'button',
          {
            name: /To Discharge/,
          },
        ),
      );
      fireEvent.click(
        await screen.findByRole('button', { name: 'Withdraw discharge request of Kumar' }),
      );
      fireEvent.click(await screen.findByRole('button', { name: 'Withdraw Request' }));
      await waitFor(() =>
        expect(api.delete).toHaveBeenCalledWith('bed-bookings/k3/discharge-request'),
      );
    });

    it('hides the steps a role may not take', async () => {
      localStorage.setItem('adminRole', 'Viewer');
      serve(list);
      renderWithProviders(<BedBookingsPage />);
      expect(
        await screen.findByRole('button', { name: 'View admission of Ravi' }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Transfer Ravi' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Request discharge of Ravi' })).toBeNull();
      expect(screen.queryByRole('button', { name: /Edit admission/ })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Admit Patient' })).toBeNull();
    });
  });

  describe('view drawers', () => {
    it('shows the beds of a room on its layout, with the patient in each', async () => {
      serve({ 'beds?room_id=r1': [bed, takenBed], 'bed-bookings?room_id=r1': [booking] });
      const onEdit = vi.fn();
      renderWithProviders(<RoomDrawer room={room} onClose={vi.fn()} onEdit={onEdit} />);
      expect(
        await screen.findByRole('img', { name: /^Bed B2, Occupied, ICU, Ravi/ }),
      ).toBeInTheDocument();
      expect(screen.getByRole('img', { name: /^Bed B1, Available/ })).toBeInTheDocument();
      expect(document.querySelector('.profile-drawer .profile-name')).toHaveTextContent('Room 101');
      fireEvent.click(screen.getByRole('button', { name: /Edit room/ }));
      expect(onEdit).toHaveBeenCalled();
    });

    it('shows the current patient and the admissions of a bed', async () => {
      serve({ 'bed-bookings?bed_id=d2': [booking, discharged] });
      renderWithProviders(<BedDrawer bed={takenBed} onClose={vi.fn()} />);
      expect(await screen.findByText('Current patient')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Call 9876543210' })).toHaveAttribute(
        'href',
        'tel:9876543210',
      );
      expect(screen.getAllByText('Mala').length).toBeGreaterThan(0);
    });

    it('does not load admissions for a role that cannot see them', () => {
      localStorage.setItem('adminRole', 'Viewer');
      serve({});
      renderWithProviders(<BedDrawer bed={bed} onClose={vi.fn()} />);
      expect(vi.mocked(api.get).mock.calls.map(([url]) => url)).not.toContainEqual(
        expect.stringContaining('bed-bookings'),
      );
    });

    it('shows the history of an admission, its transfers and the actions passed in', async () => {
      const history: BookingHistory = {
        events: [
          {
            id: 'e1',
            event_type: 'Admitted',
            reason: null,
            performed_by_name: 'Admin',
            occurred_at: '2026-12-01T10:00:00Z',
            from_bed_number: null,
            from_room_number: null,
            from_ward_name: null,
            to_bed_number: 'B1',
            to_room_number: '101',
            to_ward_name: 'General Ward',
          },
          {
            id: 'e2',
            event_type: 'Transferred',
            reason: 'Needs oxygen',
            performed_by_name: 'Admin',
            occurred_at: '2026-12-02T10:00:00Z',
            from_bed_number: 'B1',
            from_room_number: '101',
            from_ward_name: 'General Ward',
            to_bed_number: 'B2',
            to_room_number: '101',
            to_ward_name: 'General Ward',
          },
        ],
        assignments: [
          {
            id: 'a1',
            started_at: '2026-12-01T10:00:00Z',
            ended_at: '2026-12-02T10:00:00Z',
            end_reason: 'Transfer',
            transfer_reason: null,
            created_by_name: 'Admin',
            ended_by_name: 'Admin',
            bed_number: 'B1',
            room_number: '101',
            ward_name: 'General Ward',
          },
          {
            id: 'a2',
            started_at: '2026-12-02T10:00:00Z',
            ended_at: null,
            end_reason: null,
            transfer_reason: 'Needs oxygen',
            created_by_name: 'Admin',
            ended_by_name: null,
            bed_number: 'B2',
            room_number: '101',
            ward_name: 'General Ward',
          },
        ],
      };
      serve({ 'bed-bookings/k1/history': history });
      const onAct = vi.fn();
      renderWithProviders(
        <BookingDrawer
          booking={booking}
          onClose={vi.fn()}
          actions={
            <button type="button" onClick={onAct}>
              Transfer
            </button>
          }
        />,
      );
      const timeline = within(await screen.findByRole('list', { name: 'Admission history' }));
      expect(timeline.getByText('Transferred')).toBeInTheDocument();
      expect(timeline.getAllByText(/Needs oxygen/).length).toBeGreaterThan(0);
      expect(timeline.getByText('Currently admitted')).toBeInTheDocument();
      expect(screen.getByText('Beds held (2)')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Transfer' }));
      expect(onAct).toHaveBeenCalled();
    });

    it('shows staff which patient a corrected admission moved from and to', async () => {
      const corrected = {
        id: 'e3',
        event_type: 'Edited' as const,
        reason: 'Patient corrected',
        performed_by_name: 'Admin',
        occurred_at: '2026-12-03T10:00:00Z',
        from_bed_number: null,
        from_room_number: null,
        from_ward_name: null,
        to_bed_number: null,
        to_room_number: null,
        to_ward_name: null,
        from_patient_id: 'p1',
        from_patient_name: 'Asha',
        from_patient_code: 'PT-1',
        to_patient_id: 'p5',
        to_patient_name: 'Lakshmi',
        to_patient_code: 'PT-5',
      };
      serve({ 'bed-bookings/k1/history': { events: [corrected], assignments: [] } });
      renderWithProviders(<BookingDrawer booking={booking} onClose={vi.fn()} />);
      const timeline = within(await screen.findByRole('list', { name: 'Admission history' }));
      expect(timeline.getByTestId('event-patient-change')).toHaveTextContent(
        'Patient: Asha (PT-1) → Lakshmi (PT-5)',
      );
      expect(timeline.getByText(/Patient corrected/)).toBeInTheDocument();
    });

    it('shows no patient line for events that did not change the patient', async () => {
      serve({
        'bed-bookings/k1/history': {
          events: [
            {
              id: 'e4',
              event_type: 'Edited',
              reason: null,
              performed_by_name: 'Admin',
              occurred_at: '2026-12-03T10:00:00Z',
              from_bed_number: null,
              from_room_number: null,
              from_ward_name: null,
              to_bed_number: null,
              to_room_number: null,
              to_ward_name: null,
            },
          ],
          assignments: [],
        },
      });
      renderWithProviders(<BookingDrawer booking={booking} onClose={vi.fn()} />);
      await screen.findByRole('list', { name: 'Admission history' });
      expect(screen.queryByTestId('event-patient-change')).toBeNull();
    });
  });

  // BUG-0292 to 0295: a save or delete sends only its own request; the list takes the row the
  // server sends back instead of loading again.
  describe('saves without loading the list again', { timeout: 30_000 }, () => {
    const gets = (start: string) =>
      vi.mocked(api.get).mock.calls.filter(([url]) => url.startsWith(start)).length;

    it('shows an edited ward from the answer to its PUT', async () => {
      serve({ wards: [ward] });
      vi.mocked(api.put).mockResolvedValue({ data: { ...ward, ward_name: 'Main Ward' } });
      renderWithProviders(<WardsPage />);
      fireEvent.click((await screen.findAllByRole('button', { name: 'Edit General Ward' }))[0]!);
      fireEvent.change(await screen.findByDisplayValue('General Ward'), {
        target: { value: 'Main Ward' },
      });
      const before = gets('wards');
      fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
      expect((await screen.findAllByText('Main Ward')).length).toBeGreaterThan(0);
      expect(api.put).toHaveBeenCalledTimes(1);
      expect(gets('wards')).toBe(before);
    });

    it('takes a deleted room out of the list with no reload', async () => {
      serve({ rooms: [room, { ...room, id: 'r2', room_number: '102' }] });
      vi.mocked(api.delete).mockResolvedValue({ data: null });
      renderWithProviders(<RoomsPage />);
      fireEvent.click((await screen.findAllByRole('button', { name: 'Delete room 101' }))[0]!);
      const dialog = await screen.findByRole('dialog', { name: /Delete/ });
      const before = gets('rooms');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
      await waitFor(() => expect(screen.queryAllByRole('button', { name: 'Delete room 101' })).toHaveLength(0));
      expect(api.delete).toHaveBeenCalledWith('rooms/r1');
      expect(gets('rooms')).toBe(before);
    });

    it('places a bed against the beds the page lists, without loading the beds of its room', async () => {
      serve({
        'rooms/branches?with_open_admissions=true': [
          { id: 'b1', name: 'North', branch_code: 'BR-1', hospital_id: 'h1', hospital_name: 'City Hospital' },
        ],
        'beds?branch_id=b1': [bed, takenBed],
        'rooms?status=Active&branch_id=b1': [room],
      });
      renderWithProviders(
        <AdmissionLocationProvider>
          <BedsPage />
        </AdmissionLocationProvider>,
      );
      fireEvent.click((await screen.findAllByRole('button', { name: 'Edit bed B1' }))[0]!);
      const layout = await screen.findByRole('group', { name: 'Floor plan of the room' });
      // Bed B2 holds its place in the room's layout, as on the page.
      expect(within(layout).getAllByLabelText(/B2/).length).toBeGreaterThan(0);
      expect(gets('beds?room_id')).toBe(0);
    });

    it('opens the admission form without loading the hospitals or branches again', async () => {
      serve({
        'rooms/branches?with_open_admissions=true': [
          { id: 'b1', name: 'North', branch_code: 'BR-1', hospital_id: 'h1', hospital_name: 'City Hospital' },
        ],
        'bed-bookings': [booking],
        'bed-bookings/patients': [],
        'bed-bookings/doctors': [],
        'bed-bookings/nurses': [],
      });
      renderWithProviders(
        <AdmissionLocationProvider>
          <BedBookingsPage />
        </AdmissionLocationProvider>,
      );
      fireEvent.click((await screen.findAllByRole('button', { name: /Admit Patient/ }))[0]!);
      await waitFor(() => expect(screen.getByLabelText('Branch')).toHaveValue('b1'));
      expect(screen.getByLabelText('Hospital')).toHaveValue('h1');
      expect(api.get).toHaveBeenCalledWith('bed-bookings/patients?branch_id=b1');
      expect(gets('rooms/hospitals')).toBe(0);
      expect(gets('rooms/branches')).toBe(1);
    });

    it('opens the ward form without loading the branch, its hospital or its wards again', async () => {
      serve({
        'rooms/branches?with_open_admissions=true': [
          { id: 'b1', name: 'North', branch_code: 'BR-1', hospital_id: 'h1', hospital_name: 'City Hospital' },
        ],
        'wards?branch_id=b1': [ward],
      });
      renderWithProviders(
        <AdmissionLocationProvider>
          <WardsPage />
        </AdmissionLocationProvider>,
      );
      fireEvent.click((await screen.findAllByRole('button', { name: 'Edit General Ward' }))[0]!);
      await waitFor(() => expect(screen.getByLabelText('Branch')).toHaveValue('b1'));
      expect(screen.getByLabelText('Hospital')).toHaveValue('h1');
      expect(gets('rooms/hospitals')).toBe(0);
      expect(gets('rooms/branches?hospital_id')).toBe(0);
      expect(gets('wards?branch_id=b1')).toBe(1);
    });

    it('opens the room form without loading the branch, its hospital or its rooms again', async () => {
      serve({
        'rooms/branches?with_open_admissions=true': [
          { id: 'b1', name: 'North', branch_code: 'BR-1', hospital_id: 'h1', hospital_name: 'City Hospital' },
        ],
        'rooms?branch_id=b1': [room],
        'wards?branch_id=b1': [ward],
      });
      renderWithProviders(
        <AdmissionLocationProvider>
          <RoomsPage />
        </AdmissionLocationProvider>,
      );
      fireEvent.click((await screen.findAllByRole('button', { name: 'Edit room 101' }))[0]!);
      await waitFor(() => expect(api.get).toHaveBeenCalledWith('wards?branch_id=b1&status=Active'));
      expect(screen.getByLabelText('Hospital')).toHaveValue('h1');
      expect(screen.getByLabelText('Branch')).toHaveValue('b1');
      // The form only loads what the page has not: the ward choices and the room's beds.
      expect(gets('rooms/hospitals')).toBe(0);
      expect(gets('rooms/branches?hospital_id')).toBe(0);
      expect(gets('rooms?branch_id=b1')).toBe(1);
    });

    const list = {
      'bed-bookings': [booking, waiting, leaving, discharged],
      'beds?bookable=true': [bed],
    };
    const toDischarge = async () =>
      fireEvent.click(
        within(await screen.findByRole('group', { name: 'Filter admissions' })).getByRole(
          'button',
          { name: /To Discharge/ },
        ),
      );

    it('withdraws a discharge request with only the DELETE', async () => {
      serve(list);
      vi.mocked(api.delete).mockResolvedValue({ data: { ...leaving, booking_status: 'Active' } });
      renderWithProviders(<BedBookingsPage />);
      await toDischarge();
      fireEvent.click(
        await screen.findByRole('button', { name: 'Withdraw discharge request of Kumar' }),
      );
      const before = vi.mocked(api.get).mock.calls.length;
      fireEvent.click(await screen.findByRole('button', { name: 'Withdraw Request' }));
      // Kumar is back on the Admitted list, still in the same bed.
      await waitFor(() => expect(stat('Admitted').getByText('2')).toBeInTheDocument());
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: 'Withdraw discharge request of Kumar' })).toBeNull(),
      );
      expect(vi.mocked(api.get).mock.calls.length).toBe(before);
    });

    it('loads only the free beds again after a discharge frees one', async () => {
      serve(list);
      renderWithProviders(<BedBookingsPage />);
      await toDischarge();
      fireEvent.click(await screen.findByRole('button', { name: 'Discharge Kumar' }));
      vi.mocked(api.post).mockResolvedValue({
        data: { ...leaving, booking_status: 'Discharged', discharge_date: '2026-12-20T10:00:00Z' },
      });
      const bookings = gets('bed-bookings');
      const beds = gets('beds?bookable=true');
      fireEvent.click(await screen.findByRole('button', { name: 'Complete Discharge' }));
      await waitFor(() => expect(gets('beds?bookable=true')).toBe(beds + 1));
      await waitFor(() => expect(stat('Admitted').getByText('1')).toBeInTheDocument());
      expect(gets('bed-bookings')).toBe(bookings);
    });
  });
});
