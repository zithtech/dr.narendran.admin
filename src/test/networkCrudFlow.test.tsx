import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AllianceDoctorModal from '../components/AllianceDoctorModal';
import BranchModal from '../components/BranchModal';
import HospitalModal, { type Hospital } from '../components/HospitalModal';
import ReferralModal, { type Referral } from '../components/ReferralModal';
import AllianceDoctorsPage from '../pages/AllianceDoctorsPage';
import Dashboard from '../pages/Dashboard';
import LinkedMedicals from '../pages/LinkedMedicals';
import Referrals from '../pages/Referrals';
import api from '../utils/api';
import { chooseExistingTaxonomies } from './allianceTestUtils';
import { withPaging } from './paged';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as any).get = vi.fn();
  (fn as any).post = vi.fn();
  (fn as any).put = vi.fn();
  (fn as any).delete = vi.fn();
  return { default: fn };
});

describe('Network Module CRUD Flows (Single Create, Working Edit & Delete)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('triggers Create API only once on rapid double submission in HospitalModal', async () => {
    let resolveApi!: (val: any) => void;
    vi.mocked(api).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveApi = resolve;
        }),
    );

    const onSave = vi.fn();
    renderWithProviders(
      <HospitalModal isOpen={true} onClose={vi.fn()} onSave={onSave} hospital={null} />,
    );

    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Apollo Multi-Specialty Hospital/i), {
      target: { value: 'City Health Hospital' },
    });

    const form = screen.getByRole('button', { name: /Create Hospital/i }).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        url: 'hospitals',
      }),
    );

    resolveApi({ data: { id: 'hosp-new', name: 'City Health Hospital' } });
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1);
    });
  });

  it('triggers Create API only once on rapid double submission in ReferralModal', async () => {
    let resolveRef!: (val: any) => void;
    vi.mocked(api.post).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRef = resolve;
        }),
    );

    const onSaveRef = vi.fn();
    renderWithProviders(
      <ReferralModal isOpen={true} onClose={vi.fn()} referral={null} onSave={onSaveRef} />,
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: "St. John's Care & Co" },
    });
    fireEvent.change(screen.getByLabelText(/Phone Number/i), {
      target: { value: '9876543210' },
    });

    const refForm = screen.getByRole('button', { name: /Register Referral/i }).closest('form')!;
    fireEvent.submit(refForm);
    fireEvent.submit(refForm);

    expect(api.post).toHaveBeenCalledTimes(1);
    resolveRef({ data: { id: 'ref-new' } });
    await waitFor(() => {
      expect(onSaveRef).toHaveBeenCalledTimes(1);
    });
  });

  it('triggers Create API only once on rapid double submission in AllianceDoctorModal', async () => {
    vi.mocked(api.get).mockImplementation(
      withPaging((url: string) =>
        Promise.resolve({
          data: {
            data:
              url === 'alliances/categories'
                ? [{ id: 'c1', name: 'Cardiology', status: 'ACTIVE' }]
                : url === 'alliances/specializations'
                  ? [{ id: 's1', name: 'Interventional Cardiology', status: 'ACTIVE' }]
                  : [],
          },
        }),
      ),
    );
    let resolveDoc!: (val: any) => void;
    vi.mocked(api.post).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDoc = resolve;
        }),
    );

    const onSaveDoc = vi.fn();
    renderWithProviders(
      <AllianceDoctorModal isOpen={true} onClose={vi.fn()} doctor={null} onSave={onSaveDoc} />,
    );

    fireEvent.change(screen.getByLabelText(/Doctor Name/i), {
      target: { value: 'Dr. Anand Raj' },
    });
    fireEvent.change(screen.getByLabelText(/^Mobile Number/i), {
      target: { value: '9876543210' },
    });
    await chooseExistingTaxonomies(api, 'Cardiology', 'Interventional Cardiology');
    const docForm = screen
      .getByRole('button', { name: /Create Alliance Doctor/i })
      .closest('form')!;
    fireEvent.submit(docForm);
    fireEvent.submit(docForm);

    expect(api.post).toHaveBeenCalledTimes(1);
    resolveDoc({ data: { status: 'success', data: { id: 'doc-new' } } });
    await waitFor(() => {
      expect(onSaveDoc).toHaveBeenCalledTimes(1);
    });
  });

  it('triggers Edit PUT API in HospitalModal even when legacy address field is populated', async () => {
    vi.mocked(api).mockResolvedValue({ data: { id: 'hosp-1', status: 'ACTIVE' } });
    const hospital: Hospital = {
      id: 'hosp-1',
      name: 'Apollo Care',
      hospital_code: 'HSP-001',
      address: 'Chennai, Tamil Nadu',
      address_line_1: null,
      address_line_2: null,
      city: 'Chennai',
      state: 'Tamil Nadu',
      pincode: null,
      phone: null,
      email: null,
      status: 'ACTIVE',
      created_at: '2026-11-01T10:00:00.000Z',
    };

    const onSave = vi.fn();
    renderWithProviders(
      <HospitalModal isOpen={true} onClose={vi.fn()} onSave={onSave} hospital={hospital} />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'PUT',
          url: 'hospitals/hosp-1',
          data: expect.objectContaining({
            name: 'Apollo Care',
            address_line_1: null,
            city: 'Chennai',
            state: 'Tamil Nadu',
          }),
        }),
      );
      expect(onSave).toHaveBeenCalledTimes(1);
    });
  });

  it('triggers Edit PUT API in BranchModal', async () => {
    vi.mocked(api.get).mockImplementation(
      withPaging(() =>
        Promise.resolve({
          data: [{ id: 'hosp-1', name: 'Apollo Care', hospital_code: 'HSP-001', status: 'ACTIVE' }],
        }),
      ),
    );
    vi.mocked(api).mockResolvedValue({ data: { id: 'br-1', status: 'ACTIVE' } });

    const onSaveBranch = vi.fn();
    renderWithProviders(
      <BranchModal
        isOpen={true}
        onClose={vi.fn()}
        onSave={onSaveBranch}
        branch={{
          id: 'br-1',
          hospital_id: 'hosp-1',
          hospital_name: 'Apollo Care',
          branch_code: 'BRN-001',
          name: 'South Wing',
          address: 'Greams Road, Chennai',
          address_line_1: 'Greams Road',
          address_line_2: null,
          city: 'Chennai',
          state: null,
          pincode: null,
          phone: null,
          status: 'ACTIVE',
          created_at: '2026-11-01T10:00:00.000Z',
          updated_at: '2026-11-01T10:00:00.000Z',
        }}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'PUT',
          url: 'branches/br-1',
        }),
      );
      expect(onSaveBranch).toHaveBeenCalledTimes(1);
    });
  });

  it('shows clear validation error alert in ReferralModal instead of failing silently, and allows editing punctuation clinic names', async () => {
    const invalidReferral: Referral = {
      id: 'ref-1',
      name: "St. Jude's Clinic & Partners",
      phone: '',
      email: null,
      gender: null,
      occupation: null,
      profile_image_url: null,
      address_line_1: null,
      address_line_2: null,
      city: null,
      state: null,
      pincode: null,
      status: 'ACTIVE',
      created_at: '2026-11-01T10:00:00.000Z',
      updated_at: '2026-11-01T10:00:00.000Z',
    };

    const onSave = vi.fn();
    renderWithProviders(
      <ReferralModal isOpen={true} onClose={vi.fn()} referral={invalidReferral} onSave={onSave} />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Please correct the highlighted fields before saving\./i),
      ).toBeInTheDocument();
    });
    expect(api.put).not.toHaveBeenCalled();

    vi.mocked(api.put).mockResolvedValueOnce({ data: { id: 'ref-1' } });
    fireEvent.change(screen.getByLabelText(/Phone Number/i), {
      target: { value: '9876543210' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith(
        'referrals/ref-1',
        expect.objectContaining({
          name: "St. Jude's Clinic & Partners",
          phone: '9876543210',
        }),
      );
      expect(onSave).toHaveBeenCalledTimes(1);
    });
  });

  it('triggers DELETE API cleanly after single ConfirmDialog confirmation in LinkedMedicals', async () => {
    vi.mocked(api.get).mockImplementation(
      withPaging(() =>
        Promise.resolve({
          data: [
            {
              id: 'med-1',
              name: 'Apollo Pharmacy',
              address_line_1: null,
              address_line_2: null,
              city: 'Chennai',
              state: null,
              pincode: null,
              phone: '9876543210',
              email: null,
              map_link: null,
              start_time: null,
              end_time: null,
              status: 'ACTIVE',
              created_at: '2026-11-01T10:00:00.000Z',
              updated_at: '2026-11-01T10:00:00.000Z',
            },
          ],
        }),
      ),
    );
    vi.mocked(api.delete).mockResolvedValue({
      data: { status: 'success', message: 'Linked medical deleted successfully' },
    });

    renderWithProviders(<LinkedMedicals />);
    const medDeleteBtns = await screen.findAllByLabelText('Delete Apollo Pharmacy');
    fireEvent.click(medDeleteBtns[0]!);
    fireEvent.click(await screen.findByRole('button', { name: /^Delete$/i }));

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledTimes(1);
      // With the table's view, so the answer can bring the page as it is now.
      expect(api.delete).toHaveBeenCalledWith('linked-medicals/med-1', {
        params: expect.objectContaining({ paged: 'true', page: 1 }),
      });
    });
  });

  it('triggers DELETE API cleanly after single ConfirmDialog confirmation in Referrals', async () => {
    vi.mocked(api.get).mockImplementation(
      withPaging(() =>
        Promise.resolve({
          data: [
            {
              id: 'ref-1',
              name: 'Dr. Priya',
              phone: '9876543210',
              email: null,
              gender: null,
              occupation: null,
              profile_image_url: null,
              address_line_1: null,
              address_line_2: null,
              city: null,
              state: null,
              pincode: null,
              status: 'ACTIVE',
              created_at: '2026-11-01T10:00:00.000Z',
              updated_at: '2026-11-01T10:00:00.000Z',
            },
          ],
        }),
      ),
    );
    vi.mocked(api.delete).mockResolvedValue({
      data: { status: 'success', message: 'Referral deleted successfully' },
    });

    renderWithProviders(<Referrals />);
    const refDeleteBtns = await screen.findAllByLabelText('Delete Dr. Priya');
    fireEvent.click(refDeleteBtns[0]!);
    fireEvent.click(await screen.findByRole('button', { name: /^Delete$/i }));

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledTimes(1);
      expect(api.delete).toHaveBeenCalledWith('referrals/ref-1');
    });
    // Only DataView's confirmation: no second "Delete referral partner …?" dialog.
    expect(screen.queryByText(/Delete referral partner/i)).toBeNull();
  });

  it('triggers DELETE API cleanly after single ConfirmDialog confirmation in AllianceDoctorsPage', async () => {
    vi.mocked(api.get).mockImplementation(
      withPaging(() =>
        Promise.resolve({
          data: {
            status: 'success',
            data: [
              {
                id: 'ad-1',
                name: 'Dr. Vikram',
                status: 'ACTIVE',
                created_at: '2026-11-01T10:00:00.000Z',
                updated_at: '2026-11-01T10:00:00.000Z',
              },
            ],
          },
        }),
      ),
    );
    vi.mocked(api.delete).mockResolvedValue({
      data: { status: 'success', message: 'Alliance doctor deleted successfully' },
    });

    renderWithProviders(<AllianceDoctorsPage />);
    const adDeleteBtns = await screen.findAllByLabelText('Delete Dr. Vikram');
    fireEvent.click(adDeleteBtns[0]!);
    fireEvent.click(await screen.findByRole('button', { name: /^Delete$/i }));

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledTimes(1);
      expect(api.delete).toHaveBeenCalledWith('alliances/doctors/ad-1');
    });
  });

  it('triggers DELETE API cleanly after single ConfirmDialog confirmation in Dashboard (Hospitals)', async () => {
    vi.mocked(api.get).mockImplementation(
      withPaging(() =>
        Promise.resolve({
          data: [
            {
              id: 'hosp-1',
              name: 'City Hospital',
              hospital_code: 'HSP-001',
              address: null,
              phone: null,
              email: null,
              status: 'ACTIVE',
              created_at: '2026-11-01T10:00:00.000Z',
            },
          ],
        }),
      ),
    );
    vi.mocked(api.delete).mockResolvedValue({
      data: { status: 'success', message: 'Hospital deleted successfully' },
    });

    renderWithProviders(<Dashboard />);
    const hospDeleteBtns = await screen.findAllByLabelText('Delete City Hospital');
    fireEvent.click(hospDeleteBtns[0]!);
    fireEvent.click(await screen.findByRole('button', { name: /^Delete$/i }));

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledTimes(1);
      expect(api.delete).toHaveBeenCalledWith('hospitals/hosp-1');
    });
  });
});
