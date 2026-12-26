import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes, useNavigate } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AdmissionLayout from '../features/wards/admissionLocation';
import RoomsPage from '../features/wards/pages/RoomsPage';
import WardsPage from '../features/wards/pages/WardsPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const BRANCHES = [
  { id: 'b1', name: 'North', branch_code: 'N1', hospital_id: 'h1', hospital_name: 'City Hospital' },
  { id: 'b2', name: 'South', branch_code: null, hospital_id: 'h1', hospital_name: 'City Hospital' },
  { id: 'b3', name: 'Main', branch_code: null, hospital_id: 'h2', hospital_name: 'Lake Hospital' },
];
const KEY = 'admissionLocation:me';

/** Every active hospital, including one with no branch yet. */
const HOSPITALS = [
  { id: 'h1', name: 'City Hospital', hospital_code: 'CH' },
  { id: 'h2', name: 'Lake Hospital', hospital_code: null },
  { id: 'h3', name: 'River Hospital', hospital_code: null },
];
/** What the Hospital → Branch picker loads. */
const LOOKUPS = {
  'rooms/hospitals': HOSPITALS,
  'rooms/branches?hospital_id=h1': [BRANCHES[0], BRANCHES[1]],
  'rooms/branches?hospital_id=h2': [BRANCHES[2]],
  'rooms/branches?hospital_id=h3': [],
};

/** Answers GETs by endpoint; the longest matching start of the URL wins. */
function serve(given: Record<string, unknown>) {
  const routes: Record<string, unknown> = { ...LOOKUPS, ...given };
  vi.mocked(api.get).mockImplementation((url: string) => {
    const key = Object.keys(routes)
      .filter((k) => url.startsWith(k))
      .sort((a, b) => b.length - a.length)[0];
    return Promise.resolve({ data: key ? routes[key] : [] });
  });
}

function GoToRooms() {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => {
        void navigate('/rooms');
      }}
    >
      Go to rooms
    </button>
  );
}

const renderAdmission = (path = '/wards') =>
  renderWithProviders(
    <Routes>
      <Route element={<AdmissionLayout />}>
        <Route
          path="/wards"
          element={
            <>
              <GoToRooms />
              <WardsPage />
            </>
          }
        />
        <Route path="/rooms" element={<RoomsPage />} />
      </Route>
    </Routes>,
    { initialEntries: [path] },
  );

type Scope = Pick<typeof screen, 'getByRole'>;
/** The Hospital or the Branch list of the picker. */
const pane = (step: 'Hospital' | 'Branch', scope: Scope = screen) =>
  within(scope.getByRole('region', { name: step }));
/** Clicks a hospital or branch card once it has loaded. */
const pick = async (step: 'Hospital' | 'Branch', option: RegExp, scope: Scope = screen) => {
  fireEvent.click(await pane(step, scope).findByRole('button', { name: option }));
};
const shownLocation = async () => (await screen.findByTestId('admission-location')).textContent;
const loaded = (url: string) => expect(api.get).toHaveBeenCalledWith(url);

describe('Admission: one hospital and branch for every page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('asks once, then every Admission page lists that branch only', async () => {
    serve({ 'rooms/branches': BRANCHES });
    renderAdmission();

    expect(
      await screen.findByRole('heading', { name: 'Choose your hospital and branch' }),
    ).toBeInTheDocument();
    expect(pane('Branch').getByText('Choose a hospital to see its branches.')).toBeInTheDocument();
    await pick('Hospital', /City Hospital/);
    await pick('Branch', /South/);
    expect(screen.getByRole('button', { name: /South/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await shownLocation()).toBe('City Hospital › South');
    await waitFor(() => loaded('wards?branch_id=b2'));
    expect(localStorage.getItem(KEY)).toBe('b2');

    // Another Admission page: no question, the same branch.
    fireEvent.click(screen.getByRole('button', { name: 'Go to rooms' }));
    await waitFor(() => loaded('rooms?branch_id=b2'));
    expect(await shownLocation()).toBe('City Hospital › South');
    expect(screen.queryByRole('heading', { name: 'Choose your hospital and branch' })).toBeNull();
    expect(api.get).not.toHaveBeenCalledWith('rooms');
  });

  it('remembers the choice for the next visit', async () => {
    localStorage.setItem(KEY, 'b3');
    serve({ 'rooms/branches': BRANCHES });
    renderAdmission('/rooms');
    expect(await shownLocation()).toBe('Lake Hospital › Main');
    await waitFor(() => loaded('rooms?branch_id=b3'));
    expect(screen.getByRole('button', { name: 'Change' })).toBeInTheDocument();
  });

  it('a login with one branch works there, and cannot change it', async () => {
    serve({ 'rooms/branches': [BRANCHES[0]] });
    renderAdmission();
    expect(await shownLocation()).toBe('City Hospital › North');
    expect(screen.getByText('Your account works in this branch only.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
    await waitFor(() => loaded('wards?branch_id=b1'));
  });

  it('stays in a branch made inactive while it still has patients, and says so', async () => {
    localStorage.setItem(KEY, 'b1');
    serve({ 'rooms/branches': [{ ...BRANCHES[0], status: 'INACTIVE' }, BRANCHES[1]] });
    renderAdmission();
    expect(await shownLocation()).toBe('City Hospital › North');
    loaded('rooms/branches?with_open_admissions=true');
    expect(screen.getByText(/This branch is inactive/)).toBeInTheDocument();
  });

  it('asks again when the saved branch is no longer available', async () => {
    localStorage.setItem(KEY, 'gone');
    serve({ 'rooms/branches': BRANCHES });
    renderAdmission();
    expect(await screen.findByText(/no longer available/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    expect(api.get).not.toHaveBeenCalledWith(expect.stringMatching(/^wards/));
  });

  it('changing it from the bar reloads the list for the new branch', async () => {
    localStorage.setItem(KEY, 'b1');
    serve({ 'rooms/branches': BRANCHES });
    renderAdmission();
    expect(await shownLocation()).toBe('City Hospital › North');

    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('Currently working in')).toBeInTheDocument();
    // The current branch is chosen, so there is nothing to apply yet.
    expect(
      await pane('Branch', dialog).findByRole('button', { name: /North/, pressed: true }),
    ).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Apply' })).toBeDisabled();
    await pick('Branch', /South/, dialog);
    fireEvent.click(dialog.getByRole('button', { name: 'Apply' }));

    expect(await shownLocation()).toBe('City Hospital › South');
    await waitFor(() => loaded('wards?branch_id=b2'));
    expect(localStorage.getItem(KEY)).toBe('b2');
  });

  it('the picker lists every active hospital and loads the branches of the one chosen', async () => {
    localStorage.setItem(KEY, 'b1');
    serve({ 'rooms/branches': BRANCHES });
    renderAdmission();
    await shownLocation();

    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    const dialog = within(await screen.findByRole('dialog'));
    // All three, also River Hospital, which has no branch yet.
    for (const name of [/City Hospital/, /Lake Hospital/, /River Hospital/]) {
      expect(await pane('Hospital', dialog).findByRole('button', { name })).toBeInTheDocument();
    }

    await pick('Hospital', /River Hospital/, dialog);
    await waitFor(() => loaded('rooms/branches?hospital_id=h3&with_open_admissions=true'));
    expect(
      await pane('Branch', dialog).findByText('This hospital has no active branch yet.'),
    ).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Apply' })).toBeDisabled();

    // Lake Hospital has one branch: it is chosen for the user.
    await pick('Hospital', /Lake Hospital/, dialog);
    await waitFor(() => loaded('rooms/branches?hospital_id=h2&with_open_admissions=true'));
    expect(
      await pane('Branch', dialog).findByRole('button', { name: /Main/, pressed: true }),
    ).toBeInTheDocument();
    fireEvent.click(dialog.getByRole('button', { name: 'Apply' }));

    expect(await shownLocation()).toBe('Lake Hospital › Main');
    await waitFor(() => loaded('wards?branch_id=b3'));
  });

  it('new wards are added to that hospital and branch, which the form shows locked', async () => {
    localStorage.setItem(KEY, 'b1');
    serve({
      'rooms/branches': BRANCHES,
      'rooms/hospitals': [{ id: 'h1', name: 'City Hospital', hospital_code: null }],
      'rooms/branches?hospital_id=h1': [BRANCHES[0], BRANCHES[1]],
    });
    renderAdmission();
    await shownLocation();
    // The header button (an empty list shows a second one).
    fireEvent.click(screen.getAllByRole('button', { name: 'Add Ward' })[0]!);

    const hospital = await screen.findByLabelText('Hospital');
    const branch = screen.getByLabelText('Branch');
    await within(branch).findByText(/North/);
    expect(hospital).toHaveValue('h1');
    expect(hospital).toBeDisabled();
    expect(branch).toHaveValue('b1');
    expect(branch).toBeDisabled();
    expect(screen.getByText(/Set for the Admission module/)).toBeInTheDocument();
  });
});
