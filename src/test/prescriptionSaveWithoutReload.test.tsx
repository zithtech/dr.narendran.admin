import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Prescription } from '../features/prescriptions/api/prescriptionsApi';
import PrescriptionsPage from '../features/prescriptions/pages/PrescriptionsPage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../context/PermissionContext', async (actual) => ({
  ...(await actual<object>()),
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    canManage: () => true,
    roleName: 'SUPER_ADMIN',
  }),
}));
vi.mock('../features/prescriptions/pages/PrescriptionTemplatesPage', () => ({
  PrescriptionTemplatesPage: () => null,
}));
// The form itself is covered elsewhere: here it saves the edit the way the real one does.
vi.mock('../features/prescriptions/components/CreatePrescriptionModal', () => ({
  default: (props: {
    editingPrescription?: Prescription | null;
    saveUpdate?: (id: string, payload: object) => Promise<Prescription>;
    onSuccess: (p: Prescription) => void;
  }) =>
    props.editingPrescription ? (
      <button
        type="button"
        onClick={() => {
          const id = props.editingPrescription!.id;
          void (props.saveUpdate ?? (() => Promise.reject(new Error('no saveUpdate'))))(id, {
            diagnosis: 'Viral Fever',
          }).then(props.onSuccess);
        }}
      >
        Save edit
      </button>
    ) : null,
}));

const rx = (id: string, patient: string, diagnosis: string) => ({
  id,
  prescription_number: `RX-${id}`,
  patient_name: patient,
  prescription_date: '2026-12-24',
  created_at: '2026-12-24T05:00:00.000Z',
  status: 'active',
  diagnosis,
  doctor: { id: 'd1', name: 'Dr. Test', specialization: 'Cardiology' },
  medicines_count: 1,
  medicines: [{ medicine_name: 'Amlodipine' }],
});
const meta = (medicines: number) => ({
  total: 2,
  overall: 2,
  facets: { tab: { active: 2 } },
  stats: { medicines, thisMonth: 2 },
});

let sent: { line: string; params: Record<string, unknown> }[] = [];
let putAnswer: (config: InternalAxiosRequestConfig) => unknown;
const original = api.defaults.adapter!;

beforeEach(() => {
  sent = [];
  localStorage.clear();
  putAnswer = () => ({
    status: 'success',
    data: rx('1', 'Ravi Kumar', 'Viral Fever'),
    list: { row: rx('1', 'Ravi Kumar', 'Viral Fever'), meta: meta(9) },
  });
  const server: AxiosAdapter = async (config) => {
    const method = (config.method ?? 'get').toUpperCase();
    const url = String(config.url).replace(/^\//, '');
    sent.push({ line: `${method} ${url}`, params: (config.params ?? {}) as Record<string, unknown> });
    await new Promise((r) => setTimeout(r, 5));
    const data =
      method === 'PUT'
        ? putAnswer(config)
        : url === 'prescriptions'
          ? { data: [rx('1', 'Ravi Kumar', 'Hypertension'), rx('2', 'Kavitha Raj', 'Migraine')], meta: meta(7) }
          : {};
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  api.defaults.adapter = server;
});
afterEach(() => {
  api.defaults.adapter = original;
});

const listLoads = () => sent.filter((s) => s.line === 'GET prescriptions').length;
const rowOf = (name: string) => screen.getAllByText(name)[0]!.closest('tr')!;
const medicinesStat = () =>
  within(screen.getByRole('list', { name: 'Prescriptions summary' }))
    .getByText('Medicines prescribed')
    .closest('li')!;

async function editRavi() {
  renderWithProviders(<PrescriptionsPage />, { initialEntries: ['/prescriptions'] });
  await waitFor(() => expect(screen.getAllByText('Ravi Kumar').length).toBeGreaterThan(0));
  await waitFor(() => expect(listLoads()).toBe(1));
  fireEvent.click(within(rowOf('Ravi Kumar')).getByRole('button', { name: /Edit prescription for Ravi Kumar/i }));
  const before = sent.length;
  await act(async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Save edit' }));
    await new Promise((r) => setTimeout(r, 150));
  });
  return sent.slice(before);
}

describe('Prescriptions: an edit shows without loading the page again', () => {
  it('sends only the PUT, with the view, and shows the row and figures from its answer', async () => {
    const after = await editRavi();

    expect(after.map((s) => s.line)).toEqual(['PUT prescriptions/1']);
    expect(after[0]!.params).toMatchObject({ paged: 'true', page: 1, limit: 25 });
    await waitFor(() => expect(within(rowOf('Ravi Kumar')).getByText('Viral Fever')).toBeInTheDocument());
    expect(medicinesStat()).toHaveTextContent('9');
    expect(within(rowOf('Kavitha Raj')).getByText('Migraine')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save edit' })).not.toBeInTheDocument();
  });

  it('takes the row out when the edit moved it out of the view', async () => {
    putAnswer = () => ({
      status: 'success',
      data: rx('1', 'Ravi Kumar', 'Viral Fever'),
      list: { row: null, meta: { ...meta(6), total: 1 } },
    });
    await editRavi();
    await waitFor(() => expect(screen.queryAllByText('Ravi Kumar')).toHaveLength(0));
    expect(listLoads()).toBe(1);
  });

  it('loads the page again when the server sends no list (an older backend)', async () => {
    putAnswer = () => ({ status: 'success', data: rx('1', 'Ravi Kumar', 'Viral Fever') });
    await editRavi();
    await waitFor(() => expect(listLoads()).toBe(2));
  });
});
