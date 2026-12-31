import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ReferralsStep } from '../features/patient_referrals/components/ReferralsStep';
import {
  injectReferrals,
  renderReferralsHtml,
} from '../features/prescriptions/utils/resolvePrescriptionTemplate';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const today = new Date().toISOString().slice(0, 10);
const saved = {
  id: 'ref-1',
  patient_id: 'p1',
  prescription_id: 'rx-1',
  prescription_number: 'RX-1',
  referring_doctor_id: null,
  referring_doctor_name: 'Narendran',
  target_type: 'DOCTOR',
  target_doctor_id: 'd1',
  target_alliance_doctor_id: null,
  target_referral_id: null,
  target_name: 'Dr. Smile',
  target_phone: null,
  target_place: 'Chennai',
  specialty: 'Dentistry',
  reason: 'Tooth pain',
  urgency: 'SOON',
  notes: null,
  status: 'REFERRED',
  referred_on: today,
  created_at: today,
  updated_at: today,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.get).mockImplementation((url: string) => {
    if (url === 'patients/p1/referrals') return Promise.resolve({ data: [] });
    if (url === 'patients/p1/referral-targets')
      return Promise.resolve({
        data: {
          targets: [
            {
              id: 'd1',
              type: 'DOCTOR',
              name: 'Dr. Smile',
              specialty: 'Dentistry',
              place: 'Chennai',
            },
          ],
          specialties: ['Dentistry', 'Cardiology'],
        },
      });
    if (url === '/prescriptions/patient/p1')
      return Promise.resolve({
        data: {
          data: [
            {
              id: 'rx-old',
              prescription_number: 'RX-0',
              prescription_date: '2025-01-02',
              status: 'completed',
              doctor: { id: 'x', name: 'Dr. A' },
            },
            {
              id: 'rx-1',
              prescription_number: 'RX-1',
              prescription_date: today,
              status: 'active',
              doctor: { id: 'x', name: 'Dr. A' },
            },
          ],
        },
      });
    return Promise.resolve({ data: [] });
  });
});

describe('Referrals step', () => {
  it('refers the patient to a listed doctor and attaches today’s prescription', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: saved });
    const onCountChange = vi.fn();
    renderWithProviders(
      <ReferralsStep patientId="p1" ensurePatientSaved={vi.fn()} onCountChange={onCountChange} />,
    );

    await waitFor(() =>
      expect(screen.getByRole('option', { name: /Dr\. Smile/ })).toBeInTheDocument(),
    );
    expect(screen.getByLabelText('Attach to prescription')).toHaveValue('rx-1');

    fireEvent.click(screen.getByRole('button', { name: /Add referral/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Choose who the patient is referred to.',
    );
    expect(api.post).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Refer to'), { target: { value: 'DOCTOR:d1' } });
    expect(screen.getByLabelText('Specialty')).toHaveValue('Dentistry');
    fireEvent.change(screen.getByLabelText(/Reason for referral/), {
      target: { value: ' Tooth pain ' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Soon' }));
    fireEvent.click(screen.getByRole('button', { name: /Add referral/ }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('patients/p1/referrals', {
        target_type: 'DOCTOR',
        target_id: 'd1',
        target_name: null,
        specialty: 'Dentistry',
        reason: 'Tooth pain',
        urgency: 'SOON',
        notes: null,
        prescription_id: 'rx-1',
      }),
    );
    const list = await screen.findByRole('list', { name: 'Referrals' });
    expect(within(list).getByText('Dr. Smile')).toBeInTheDocument();
    expect(within(list).getByText(/On prescription RX-1/)).toBeInTheDocument();
    expect(onCountChange).toHaveBeenLastCalledWith(1);
  });

  it('needs a name for someone not in the list, and cancels a referral', async () => {
    vi.mocked(api.get).mockImplementation((url: string) =>
      Promise.resolve({
        data:
          url === 'patients/p1/referrals'
            ? [saved]
            : url === 'patients/p1/referral-targets'
              ? { targets: [], specialties: [] }
              : { data: [] },
      }),
    );
    vi.mocked(api.put).mockResolvedValue({ data: { ...saved, status: 'CANCELLED' } });
    renderWithProviders(<ReferralsStep patientId="p1" ensurePatientSaved={vi.fn()} />);

    expect(await screen.findByText('Tooth pain')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Refer to'), { target: { value: 'OTHER' } });
    fireEvent.change(screen.getByLabelText(/Reason for referral/), { target: { value: 'Review' } });
    fireEvent.click(screen.getByRole('button', { name: /Add referral/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter the name of the doctor or specialist.',
    );

    fireEvent.click(screen.getByRole('button', { name: /Cancel referral/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancel referral?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel referral' }));
    await waitFor(() =>
      expect(api.put).toHaveBeenCalledWith('patients/p1/referrals/ref-1', { status: 'CANCELLED' }),
    );
    expect(await screen.findByText('Cancelled')).toBeInTheDocument();
  });
});

describe('Referrals step: specialty', () => {
  it('offers the listed specialties in the app dropdown and takes one typed in', async () => {
    renderWithProviders(<ReferralsStep patientId="p1" ensurePatientSaved={vi.fn()} />);
    const select = screen.getByLabelText('Specialty');
    await waitFor(() =>
      expect(within(select).getByRole('option', { name: 'Cardiology' })).toBeInTheDocument(),
    );

    const trigger = select.parentElement!.querySelector<HTMLElement>(
      'button[aria-haspopup="listbox"]',
    )!;
    fireEvent.click(trigger);
    fireEvent.change(screen.getByPlaceholderText('Search or type a specialty…'), {
      target: { value: 'Dentistry' },
    });
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Dentistry' }));
    expect(select).toHaveValue('Dentistry');

    fireEvent.click(trigger);
    fireEvent.change(screen.getByPlaceholderText('Search or type a specialty…'), {
      target: { value: 'Oral Surgery' },
    });
    fireEvent.click(
      within(screen.getByRole('listbox')).getByRole('option', { name: /Use "Oral Surgery"/ }),
    );
    expect(select).toHaveValue('Oral Surgery');
  });
});

describe('referrals on the printed prescription', () => {
  const html = renderReferralsHtml([
    {
      name: 'Dr. Smile',
      specialty: 'Dentistry',
      place: 'Chennai',
      reason: 'Tooth pain',
      urgency: 'URGENT',
    },
  ]);

  it('prints who, why and how soon', () => {
    expect(html).toContain('Dr. Smile');
    expect(html).toContain('Dentistry · Chennai');
    expect(html).toContain('Urgent');
    expect(renderReferralsHtml([])).toBe('');
  });

  it('adds the section after the lab tests of a template without {{referrals}}', () => {
    const page =
      '<div><table class="rx-lab-table"><tr><td>CBC</td></tr></table></div><p>Advice</p>';
    const out = injectReferrals(page, html);
    expect(out.indexOf('Referrals:')).toBeGreaterThan(out.indexOf('CBC'));
    expect(out.indexOf('Referrals:')).toBeLessThan(out.indexOf('Advice'));
    expect(injectReferrals(out, html)).toBe(out);
  });
});
