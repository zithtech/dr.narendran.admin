import {
  Building2,
  CircleCheck,
  Hash,
  LayoutGrid,
  MapPin,
  Network,
  Tag,
} from 'lucide-react';
import { useState } from 'react';

import { FormDrawerField, FormDrawerSection } from '../../../components/ui/FormDrawerParts';
import api from '../../../utils/api';
import { ADMISSION_LOCATION_HINT, useAdmissionLocation } from '../admissionLocation';
import { useAutoCode } from '../autoCode';
import type { Ward, WardBranch, WardHospital } from '../types';
import { useOptions } from '../useOptions';
import { ChoiceCards, type FieldErrors, WardFormDrawer, WardSelect } from './WardUi';

/** Create or edit a ward. Mount it only while open, so it always starts from `ward`. */
export default function WardModal({
  ward,
  branchWards: listedWards,
  onClose,
  onSaved,
}: {
  ward: Ward | null;
  /** Every ward of the Admission branch, as the page already lists them: not loaded again. */
  branchWards?: Ward[];
  onClose: () => void;
  /** With the ward as the server sent it back (the list's row), or nothing on an older backend. */
  onSaved: (saved?: Ward) => void;
}) {
  // In the Admission pages the hospital and branch are the ones chosen there, and fixed.
  const location = useAdmissionLocation();
  const fixed = Boolean(location);
  const [chosen, setChosen] = useState({
    hospital: ward?.hospital_id ?? location?.hospitalId ?? '',
    branch: ward?.branch_id ?? location?.branchId ?? '',
  });
  // A fixed hospital and branch are shown from the Admission choice, so neither list is loaded.
  const hospitals = useOptions<WardHospital>(fixed ? null : 'rooms/hospitals');
  const hospitalOptions = location
    ? [{ value: location.hospitalId, label: location.hospitalName, sublabel: undefined }]
    : hospitals.items.map((h) => ({
        value: h.id,
        label: h.name,
        sublabel: h.hospital_code ?? undefined,
      }));
  if (ward && !hospitalOptions.some((o) => o.value === ward.hospital_id)) {
    hospitalOptions.unshift({
      value: ward.hospital_id,
      label: ward.hospital_name ?? 'Unknown hospital',
      sublabel: undefined,
    });
  }
  const hospitalId =
    chosen.hospital || (hospitalOptions.length === 1 ? hospitalOptions[0]!.value : '');
  const branches = useOptions<WardBranch>(
    hospitalId && !fixed ? `rooms/branches?hospital_id=${hospitalId}` : null,
  );
  const branchOptions = location
    ? [
        {
          value: location.branchId,
          label: location.branchName,
          sublabel: location.branchCode ?? undefined,
        },
      ]
    : branches.items.map((b) => ({
        value: b.id,
        label: b.name,
        sublabel: b.branch_code ?? undefined,
      }));
  if (ward?.hospital_id === hospitalId && !branchOptions.some((o) => o.value === ward.branch_id)) {
    branchOptions.unshift({ value: ward.branch_id, label: ward.branch_name, sublabel: undefined });
  }
  const branchId = chosen.branch || (branchOptions.length === 1 ? branchOptions[0]!.value : '');

  const [form, setForm] = useState({
    ward_name: ward?.ward_name ?? '',
    status: ward?.status ?? 'Active',
  });
  const set = (change: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...change }));

  // A new ward's code follows its name, skipping the codes the branch already uses.
  const listed = listedWards && location?.branchId === branchId ? listedWards : null;
  const branchWards = useOptions<Ward>(branchId && !listed ? `wards?branch_id=${branchId}` : null);
  const auto = useAutoCode(
    ward?.ward_code ?? null,
    form.ward_name,
    (listed ?? branchWards.items).filter((w) => w.id !== ward?.id).map((w) => w.ward_code),
  );
  const wardCode = auto.code;
  const hasRooms = (ward?.room_count ?? 0) > 0;
  const occupied = (ward?.occupied_beds ?? 0) > 0;

  const validate = () => {
    const errors: FieldErrors = {};
    if (!hospitalId) errors.hospital = 'Please select a hospital.';
    if (!branchId) errors.branch = 'Please select a branch.';
    if (!form.ward_name.trim()) errors.ward_name = 'Ward name is required.';
    if (!wardCode.trim()) errors.ward_code = 'Ward code is required.';
    else if (!/^[A-Za-z0-9][A-Za-z0-9 _/-]*$/.test(wardCode.trim())) {
      errors.ward_code = 'Use letters, numbers, spaces, - _ and /.';
    } else if (auto.taken) errors.ward_code = 'Another ward in this branch has this code.';
    return errors;
  };

  return (
    <WardFormDrawer
      icon={LayoutGrid}
      title={ward ? `Edit ${ward.ward_name}` : 'Add Ward'}
      subtitle="A ward groups the rooms of a branch, such as a general or ICU ward."
      submitLabel={ward ? 'Save Changes' : 'Create Ward'}
      loadError={hospitals.error || branches.error}
      notice={
        hasRooms ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800">
            This ward has {ward!.room_count} room{ward!.room_count === 1 ? '' : 's'}, so its
            hospital and branch are locked.
            {occupied && ' It cannot be made inactive while a patient is admitted.'}
          </div>
        ) : undefined
      }
      validate={validate}
      onSubmit={async () => {
        const body = {
          ...form,
          ward_name: form.ward_name.trim(),
          ward_code: wardCode.trim(),
          // No longer asked for; a ward keeps any description it already has.
          description: ward?.description ?? null,
          hospital_id: hospitalId,
          branch_id: branchId,
        };
        const res = ward
          ? await api.put<Ward>(`wards/${ward.id}`, body)
          : await api.post<Ward>('wards', body);
        onSaved(res.data);
      }}
      onClose={onClose}
    >
      {({ id, field }) => (
        <>
          <FormDrawerSection icon={<MapPin size={13} />} title="Location">
            <div className="ui-form-grid">
              <FormDrawerField
                label="Hospital"
                required
                hint={fixed ? ADMISSION_LOCATION_HINT : undefined}
                {...field('hospital')}
              >
                <WardSelect
                  id={id('hospital')}
                  label="Hospital"
                  value={hospitalId}
                  onChange={(v) => setChosen({ hospital: v, branch: '' })}
                  options={hospitalOptions}
                  icon={<Building2 size={15} className="text-slate-400" />}
                  placeholder="Select hospital"
                  loading={hospitals.loading}
                  disabled={hasRooms || fixed}
                  emptyText="No active hospitals."
                />
              </FormDrawerField>
              <FormDrawerField label="Branch" required {...field('branch')}>
                <WardSelect
                  id={id('branch')}
                  label="Branch"
                  value={branchId}
                  onChange={(v) => setChosen((c) => ({ ...c, branch: v }))}
                  options={branchOptions}
                  icon={<Network size={15} className="text-slate-400" />}
                  placeholder={hospitalId ? 'Select branch' : 'Select a hospital first'}
                  loading={branches.loading}
                  disabled={hasRooms || fixed || !hospitalId}
                  emptyText="No active branches in this hospital."
                />
              </FormDrawerField>
            </div>
          </FormDrawerSection>

          <FormDrawerSection icon={<Tag size={13} />} title="Ward details">
            <div className="ui-form-grid">
              <FormDrawerField
                label="Ward name"
                required
                icon={<LayoutGrid size={15} />}
                {...field('ward_name')}
              >
                <input
                  id={id('ward_name')}
                  className="ui-input"
                  aria-required="true"
                  aria-invalid={Boolean(field('ward_name').error)}
                  value={form.ward_name}
                  maxLength={100}
                  placeholder="e.g. General Ward"
                  onChange={(e) => set({ ward_name: e.target.value })}
                />
              </FormDrawerField>
              <FormDrawerField
                label="Ward code"
                required
                icon={<Hash size={15} />}
                hint={
                  auto.own
                    ? 'Unique in the branch.'
                    : 'Filled in from the ward name. Type to use your own.'
                }
                {...field('ward_code')}
              >
                <input
                  id={id('ward_code')}
                  className="ui-input"
                  aria-required="true"
                  aria-invalid={Boolean(field('ward_code').error)}
                  value={wardCode}
                  maxLength={30}
                  placeholder="e.g. GW-1"
                  onChange={(e) => auto.type(e.target.value)}
                />
              </FormDrawerField>
            </div>
          </FormDrawerSection>

          <FormDrawerSection icon={<CircleCheck size={13} />} title="Status">
            <ChoiceCards
              label="Status"
              value={form.status}
              onChange={(v) => set({ status: v })}
              options={[
                {
                  value: 'Active',
                  label: 'Active',
                  text: 'Its rooms and beds can be used.',
                  dot: '#22c55e',
                },
                {
                  value: 'Inactive',
                  label: 'Inactive',
                  text: occupied
                    ? 'Not while a patient is admitted.'
                    : 'No new rooms or admissions.',
                  dot: '#94a3b8',
                  disabled: occupied,
                },
              ]}
            />
          </FormDrawerSection>
        </>
      )}
    </WardFormDrawer>
  );
}
