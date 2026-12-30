import { fireEvent, screen } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import CreateEditPackageModal from '../components/CreateEditPackageModal';
import MedicineStrengthModal from '../components/MedicineStrengthModal';
import CreatePrescriptionModal from '../features/prescriptions/components/CreatePrescriptionModal';
import { forgetRecentLoads, loadRecent, RECENT_MS } from '../lib/recentLoads';
import ReduceMedicineManagement from '../pages/ReduceMedicineManagement';
import api, { sharingGets } from '../utils/api';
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

/** Every GET sent, as "url {params}", from a fake server that answers with empty lists. */
let sent: string[] = [];
const original = api.defaults.adapter!;
beforeEach(() => {
  sent = [];
  const server: AxiosAdapter = async (config) => {
    if ((config.method ?? 'get') === 'get') {
      sent.push(`${config.url?.replace(/^\//, '')} ${JSON.stringify(config.params ?? {})}`);
    }
    await new Promise((r) => setTimeout(r, 5));
    return { data: [], status: 200, statusText: 'OK', headers: {}, config };
  };
  api.defaults.adapter = sharingGets(server);
});
afterEach(() => {
  api.defaults.adapter = original;
  vi.useRealTimers();
});

const settle = () => new Promise((r) => setTimeout(r, 120));
const countOf = (url: string) => sent.filter((s) => s.startsWith(`${url} `)).length;

describe('loadRecent', () => {
  it('reuses a load for a minute, and forgets it on request or when it failed', async () => {
    vi.useFakeTimers();
    const load = vi.fn().mockResolvedValue(['a']);
    await loadRecent('k', load);
    await loadRecent('k', load);
    expect(load).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(RECENT_MS);
    await loadRecent('k', load);
    expect(load).toHaveBeenCalledTimes(2);

    forgetRecentLoads();
    await loadRecent('k', load);
    expect(load).toHaveBeenCalledTimes(3);

    const failing = vi.fn().mockRejectedValue(new Error('down'));
    await expect(loadRecent('f', failing)).rejects.toThrow('down');
    await expect(loadRecent('f', failing)).rejects.toThrow('down');
    expect(failing).toHaveBeenCalledTimes(2);
  });

  it('forgets every kept list after a save, edit or delete', async () => {
    const load = vi.fn(() => api.get('medicines'));
    await loadRecent('k', load);
    await api.post('medicines', { name: 'New' });
    await loadRecent('k', load);
    expect(load).toHaveBeenCalledTimes(2);
  });
});

describe('forms reuse the lists they loaded a moment ago', () => {
  it('Medicine Inventory: the variant form loads the medicines once across reopening, until something is saved', async () => {
    const props = { onClose: vi.fn(), onSave: vi.fn() };
    const { rerender } = renderWithProviders(<MedicineStrengthModal isOpen {...props} />);
    await settle();
    rerender(<MedicineStrengthModal isOpen={false} {...props} />);
    rerender(<MedicineStrengthModal isOpen {...props} />);
    await settle();
    expect(countOf('medicines')).toBe(1);

    await api.delete('medicine-strengths/v1');
    rerender(<MedicineStrengthModal isOpen={false} {...props} />);
    rerender(<MedicineStrengthModal isOpen {...props} />);
    await settle();
    expect(countOf('medicines')).toBe(2);
  });

  it('Medicine Inventory: the variant form loads nothing when the medicine is given (Pharmacy)', async () => {
    const medicine = { id: 'm1', medicine_name: 'Paracetamol' } as never;
    renderWithProviders(<MedicineStrengthModal isOpen medicine={medicine} onClose={vi.fn()} onSave={vi.fn()} />);
    await settle();
    expect(countOf('medicines')).toBe(0);
  });

  it('Medicine Package: reopening the form does not load the medicines again, until something is saved', async () => {
    const props = { editingPackage: null, onClose: vi.fn(), onSuccess: vi.fn() };
    const { rerender } = renderWithProviders(<CreateEditPackageModal open {...props} />);
    await settle();
    rerender(<CreateEditPackageModal open={false} {...props} />);
    rerender(<CreateEditPackageModal open {...props} />);
    await settle();
    expect(countOf('medicines')).toBe(1);

    await api.delete('medicines/packages/p1');
    rerender(<CreateEditPackageModal open={false} {...props} />);
    rerender(<CreateEditPackageModal open {...props} />);
    await settle();
    expect(countOf('medicines')).toBe(2);
  });

  it('Prescription: a new form loads only the patients and doctors, and reopening loads nothing again', async () => {
    const props = { onClose: vi.fn(), onSuccess: vi.fn() };
    const { rerender } = renderWithProviders(<CreatePrescriptionModal open {...props} />);
    await settle();
    const shown = ['patients', 'doctors'];
    for (const list of shown) expect(countOf(list), list).toBe(1);
    // Medicine suggestions, packages and labs wait until they are used.
    for (const list of ['medicines', 'medicines/packages/all', 'labs', 'lab-services']) {
      expect(countOf(list), list).toBe(0);
    }

    rerender(<CreatePrescriptionModal open={false} {...props} />);
    rerender(<CreatePrescriptionModal open {...props} />);
    await settle();
    for (const list of shown) expect(countOf(list), list).toBe(1);
  });

  it('Prescription: editing loads no patients, medicines or labs when it has no investigations', async () => {
    const editing = { id: 'rx1', patient_id: 'p1', patient_name: 'Ravi', medicines: [], lab_tests: [] } as never;
    renderWithProviders(<CreatePrescriptionModal open editingPrescription={editing} onClose={vi.fn()} onSuccess={vi.fn()} />);
    await settle();
    for (const list of ['patients', 'medicines', 'labs', 'lab-services']) expect(countOf(list), list).toBe(0);
    expect(countOf('doctors')).toBe(1);
  });

  it('Prescription: opening the package picker loads the packages once', async () => {
    renderWithProviders(<CreatePrescriptionModal open onClose={vi.fn()} onSuccess={vi.fn()} />);
    await settle();
    const picker = screen.getByRole('button', { name: /Available Packages/i });
    fireEvent.click(picker);
    await settle();
    expect(countOf('medicines/packages/all')).toBe(1);

    fireEvent.click(picker);
    fireEvent.click(picker);
    await settle();
    expect(countOf('medicines/packages/all')).toBe(1);
  });

  it('Prescription: a patient given by the page is not looked up in the patient list', async () => {
    renderWithProviders(
      <CreatePrescriptionModal open preselectedPatient={{ id: 'p1', name: 'Ravi' }} onClose={vi.fn()} onSuccess={vi.fn()} />,
    );
    await settle();
    expect(countOf('patients')).toBe(0);
  });

  it('Prescription: editing one with investigations loads the labs once', async () => {
    const editing = {
      id: 'rx1', patient_id: 'p1', patient_name: 'Ravi', medicines: [],
      lab_tests: [{ test_name: 'CBC', lab_id: 'l1', lab_name: 'City Lab' }],
    } as never;
    renderWithProviders(<CreatePrescriptionModal open editingPrescription={editing} onClose={vi.fn()} onSuccess={vi.fn()} />);
    await settle();
    expect(countOf('labs')).toBe(1);
    expect(countOf('lab-services')).toBe(1);
  });

  it('Prescription: adding an investigation loads the labs, and the medicine search loads on focus', async () => {
    renderWithProviders(<CreatePrescriptionModal open onClose={vi.fn()} onSuccess={vi.fn()} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /Add Investigation/i }));
    await settle();
    expect(countOf('labs')).toBe(1);
    expect(countOf('lab-services')).toBe(1);

    const search = screen.getAllByText(/Search medicine by trade name/i)[0]!.closest('.ant-select')!.querySelector('input')!;
    fireEvent.focus(search);
    await settle();
    expect(countOf('medicines')).toBe(1);
  });

  it('Reduce Medicine: the forms reuse the variants and patients the page loaded, and reload stock after a dispense', async () => {
    renderWithProviders(<ReduceMedicineManagement />);
    await settle();
    expect(countOf('medicine-strengths')).toBe(1);
    expect(countOf('patients')).toBe(1);

    fireEvent.click(screen.getAllByRole('button', { name: /Give Tablet/i })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Dispense Prescription' }));
    await settle();
    expect(countOf('medicine-strengths')).toBe(1);
    expect(countOf('patients')).toBe(1);
    expect(countOf('prescriptions')).toBe(1);

    // A dispense changes the stock: the next form shows the new balance.
    await api.post('inventory/dispense', {});
    fireEvent.click(screen.getByRole('button', { name: 'Dispense Prescription' }));
    await settle();
    expect(countOf('medicine-strengths')).toBe(2);
  });
});
