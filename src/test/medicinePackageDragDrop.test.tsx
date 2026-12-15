import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { beforeEach, expect, it, vi } from 'vitest';

import { medicinePackagesApi } from '../api/medicinePackagesApi';
import CreateEditPackageModal from '../components/CreateEditPackageModal';
import type { Medicine } from '../types/pharmacy';

vi.mock('../api/medicinePackagesApi', () => ({
  medicinePackagesApi: { getPharmacyMedicines: vi.fn(), create: vi.fn(), update: vi.fn() },
}));

const med = (id: string, medicine_name: string) =>
  ({ id, medicine_name, dosage_form: 'Tablet', status: 'Active' }) as Medicine;

const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
const drag = (item: string, box: string) => {
  fireEvent.dragStart(screen.getByTestId(item), { dataTransfer });
  fireEvent.dragOver(screen.getByTestId(box), { dataTransfer });
  fireEvent.drop(screen.getByTestId(box), { dataTransfer });
};
const inPackage = () => within(screen.getByTestId('package-box'));

beforeEach(async () => {
  vi.mocked(medicinePackagesApi.getPharmacyMedicines).mockResolvedValue([
    med('a', 'Aceclofenac'),
    med('b', 'Acyclovir'),
    med('c', 'Ambroxol'),
  ]);
  vi.mocked(medicinePackagesApi.create).mockReset().mockResolvedValue({ name: 'Pack' } as never);
  render(
    <App>
      <CreateEditPackageModal open onClose={vi.fn()} onSuccess={vi.fn()} />
    </App>,
  );
  await screen.findByText('Aceclofenac');
});

const useDrag = () => fireEvent.click(screen.getByRole('button', { name: 'Drag & drop' }));

it('starts with checkboxes and keeps the selection when the method changes', () => {
  expect(screen.getByRole('button', { name: 'Checkbox' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByText('Aceclofenac'));
  useDrag();
  expect(inPackage().getByText('Aceclofenac')).toBeInTheDocument();
  expect(screen.queryByTestId('available-medicine-a')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Checkbox' }));
  expect(screen.getByText('Selected Medicines (1)')).toBeInTheDocument();
});

it('adds by dragging right, removes by dragging left, and saves', async () => {
  useDrag();
  drag('available-medicine-b', 'package-box');
  drag('available-medicine-a', 'package-box');
  drag('package-medicine-b', 'available-box');
  expect(screen.getByTestId('available-medicine-b')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Add Ambroxol to package' }));
  fireEvent.change(screen.getByPlaceholderText(/Post-Surgery/), { target: { value: 'Pack' } });
  fireEvent.click(screen.getByRole('button', { name: /Save Package/ }));
  await waitFor(() =>
    expect(medicinePackagesApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ medicineIds: ['a', 'c'] }),
    ),
  );
});

it('adds and removes everything with the buttons', () => {
  useDrag();
  fireEvent.click(screen.getByRole('button', { name: 'Add all shown' }));
  expect(inPackage().getAllByRole('listitem')).toHaveLength(3);
  expect(screen.getByText(/already in the package/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Remove all' }));
  expect(inPackage().getByText('Drop medicines here')).toBeInTheDocument();
});
