import { App, message as staticMessage } from 'antd';
import { CheckCircle2, Loader2, Plus, RefreshCw, Send, Stethoscope, X } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';

import { ConfirmDialog } from '../../../components/ui/Modal';
import {
  SearchableSelect,
  type SearchableSelectOption,
} from '../../../components/ui/SearchableSelect';
import { formatDate } from '../../../lib/format';
import { getErrorMessage } from '../../../utils/errors';
import { type Prescription, prescriptionsApi } from '../../prescriptions/api/prescriptionsApi';
import {
  type PatientReferral,
  patientReferralsApi,
  REFERRAL_STATUS_LABELS,
  REFERRAL_TARGET_LABELS,
  REFERRAL_URGENCY_LABELS,
  type ReferralStatus,
  type ReferralTargets,
  type ReferralUrgency,
} from '../api/patientReferralsApi';

export interface ReferralsStepProps {
  /** The saved patient; null while the patient is still being registered. */
  patientId: string | null;
  /** Saves the basic details first when the patient is new; returns the patient id. */
  ensurePatientSaved: () => Promise<string>;
  /** Told how many referrals are active, for the step's done mark. */
  onCountChange?: ((count: number) => void) | undefined;
}

const URGENCIES: ReferralUrgency[] = ['ROUTINE', 'SOON', 'URGENT'];
const NOT_LINKED = '';
const OTHER = 'OTHER';

const URGENCY_TONE: Record<ReferralUrgency, { bg: string; color: string; border: string }> = {
  ROUTINE: { bg: '#f8fafc', color: '#334155', border: '#e2e8f0' },
  SOON: { bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  URGENT: { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
};
const STATUS_TONE: Record<ReferralStatus, { bg: string; color: string; border: string }> = {
  REFERRED: { bg: '#f0fdfa', color: '#0f766e', border: '#99f6e4' },
  SEEN: { bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0' },
  CANCELLED: { bg: '#f8fafc', color: '#64748b', border: '#e2e8f0' },
};

const labelStyle = {
  fontSize: 12,
  fontWeight: 600,
  color: '#334155',
  display: 'block',
  marginBottom: 5,
} as const;

function Pill({
  text,
  tone,
}: {
  text: string;
  tone: { bg: string; color: string; border: string };
}) {
  return (
    <span
      style={{
        fontSize: 11,
        fontWeight: 700,
        padding: '2px 9px',
        borderRadius: 999,
        background: tone.bg,
        color: tone.color,
        border: `1px solid ${tone.border}`,
        whiteSpace: 'nowrap',
      }}
    >
      {text}
    </span>
  );
}

const today = () => new Date().toISOString().slice(0, 10);
const rxLabel = (rx: Prescription) =>
  `${rx.prescription_number ?? `Prescription ${rx.id.slice(0, 8).toUpperCase()}`} · ${formatDate(rx.prescription_date)}`;

/** Step 6 of the patient workflow: refer the patient to another doctor or specialist. */
export function ReferralsStep({
  patientId,
  ensurePatientSaved,
  onCountChange,
}: ReferralsStepProps) {
  const app = App.useApp();
  const toast =
    app?.message && typeof app.message.error === 'function' ? app.message : staticMessage;
  const id = useId();

  const [referrals, setReferrals] = useState<PatientReferral[]>([]);
  const [directory, setDirectory] = useState<ReferralTargets>({ targets: [], specialties: [] });
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [loadError, setLoadError] = useState('');

  const [targetKey, setTargetKey] = useState('');
  const [otherName, setOtherName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [specialtySearch, setSpecialtySearch] = useState('');
  const [reason, setReason] = useState('');
  const [urgency, setUrgency] = useState<ReferralUrgency>('ROUTINE');
  const [notes, setNotes] = useState('');
  const [prescriptionId, setPrescriptionId] = useState(NOT_LINKED);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [cancelling, setCancelling] = useState<PatientReferral | null>(null);

  // Loads on open and on Refresh; `loadedKey` says which load finished, so no state is set inside the effect itself.
  const [reloadCount, setReloadCount] = useState(0);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const loadKey = patientId ? `${patientId}:${reloadCount}` : null;
  const loading = loadKey !== null && loadedKey !== loadKey;

  useEffect(() => {
    if (!patientId || !loadKey) return undefined;
    let alive = true;
    Promise.all([
      patientReferralsApi.list(patientId),
      patientReferralsApi.targets(patientId),
      prescriptionsApi.getByPatient(patientId).catch(() => [] as Prescription[]),
    ])
      .then(([list, targets, rxs]) => {
        if (!alive) return;
        const sorted = [...rxs].sort((a, b) =>
          b.prescription_date.localeCompare(a.prescription_date),
        );
        setReferrals(list);
        setDirectory(targets);
        setPrescriptions(sorted);
        setLoadError('');
        // Attach to today's prescription (the one just written in Step 5) unless one is chosen.
        const newest = sorted[0];
        setPrescriptionId(
          (cur) =>
            cur || (newest?.prescription_date.slice(0, 10) === today() ? newest.id : NOT_LINKED),
        );
        setLoadedKey(loadKey);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setLoadError(getErrorMessage(err, 'Could not load referrals.'));
        setLoadedKey(loadKey);
      });
    return () => {
      alive = false;
    };
  }, [patientId, loadKey]);

  const reload = () => setReloadCount((n) => n + 1);

  const active = referrals.filter((r) => r.status !== 'CANCELLED').length;
  useEffect(() => {
    onCountChange?.(active);
  }, [active, onCountChange]);

  const targetOptions: SearchableSelectOption[] = useMemo(
    () => [
      ...directory.targets.map((t): SearchableSelectOption => ({
        value: `${t.type}:${t.id}`,
        label: t.name,
        sublabel: [t.specialty, t.place].filter(Boolean).join(' · ') || undefined,
        badge: REFERRAL_TARGET_LABELS[t.type],
        badgeTone: t.type === 'DOCTOR' ? 'green' : t.type === 'ALLIANCE_DOCTOR' ? 'blue' : 'violet',
        extraSearchTerms: [t.specialty ?? '', t.place ?? ''],
      })),
      {
        value: OTHER,
        label: 'Someone not in the list…',
        badge: REFERRAL_TARGET_LABELS.OTHER,
        badgeTone: 'neutral',
      },
    ],
    [directory.targets],
  );

  // The listed specialties, plus what is typed when it is not one of them, so any specialty can be used.
  const specialtyOptions: SearchableSelectOption[] = useMemo(() => {
    const known = directory.specialties;
    const has = (v: string) => known.some((s) => s.toLowerCase() === v.toLowerCase());
    const typed = specialtySearch.trim().slice(0, 150);
    const extra: SearchableSelectOption[] = [];
    if (specialty && !has(specialty)) extra.push({ value: specialty, label: specialty });
    if (typed && !has(typed) && typed.toLowerCase() !== specialty.toLowerCase()) {
      extra.push({
        value: typed,
        label: `Use "${typed}"`,
        badge: 'New',
        badgeTone: 'blue',
        extraSearchTerms: [typed],
      });
    }
    return [...extra, ...known.map((s) => ({ value: s, label: s }))];
  }, [directory.specialties, specialty, specialtySearch]);

  const prescriptionOptions: SearchableSelectOption[] = useMemo(
    () => [
      { value: NOT_LINKED, label: 'Not linked to a prescription' },
      ...prescriptions.map((rx): SearchableSelectOption => ({
        value: rx.id,
        label: rxLabel(rx),
        sublabel: rx.doctor?.name,
        badge: rx.status === 'active' ? 'Active' : rx.status,
        badgeTone: rx.status === 'active' ? 'green' : 'neutral',
      })),
    ],
    [prescriptions],
  );

  const chooseTarget = (key: string) => {
    setTargetKey(key);
    setFormError('');
    const picked = directory.targets.find((t) => `${t.type}:${t.id}` === key);
    if (picked?.specialty && !specialty.trim()) setSpecialty(picked.specialty);
  };

  const resetForm = () => {
    setTargetKey('');
    setOtherName('');
    setSpecialty('');
    setSpecialtySearch('');
    setReason('');
    setUrgency('ROUTINE');
    setNotes('');
    setFormError('');
  };

  const submit = async () => {
    if (!targetKey) return setFormError('Choose who the patient is referred to.');
    if (targetKey === OTHER && !otherName.trim())
      return setFormError('Enter the name of the doctor or specialist.');
    if (!reason.trim()) return setFormError('Enter the reason for the referral.');
    setSaving(true);
    setFormError('');
    try {
      const pid = patientId ?? (await ensurePatientSaved());
      const [type, targetId] = targetKey === OTHER ? [OTHER, null] : targetKey.split(':');
      const saved = await patientReferralsApi.create(pid, {
        target_type: type as PatientReferral['target_type'],
        target_id: targetId ?? null,
        target_name: targetKey === OTHER ? otherName.trim() : null,
        specialty: specialty.trim() || null,
        reason: reason.trim(),
        urgency,
        notes: notes.trim() || null,
        prescription_id: prescriptionId || null,
      });
      setReferrals((list) => [saved, ...list]);
      resetForm();
      toast.success(`Referral to ${saved.target_name} added`);
    } catch (err) {
      setFormError(getErrorMessage(err, 'Could not save the referral.'));
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (ref: PatientReferral, status: ReferralStatus) => {
    const saved = await patientReferralsApi.update(ref.patient_id, ref.id, { status });
    setReferrals((list) => list.map((r) => (r.id === saved.id ? saved : r)));
    return saved;
  };

  const markSeen = async (ref: PatientReferral) => {
    try {
      await setStatus(ref, 'SEEN');
      toast.success(`Marked as seen by ${ref.target_name}`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update the referral.'));
    }
  };

  return (
    <div
      className="clinical-cards referrals-step"
      style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
    >
      <section className="patient-section-card" aria-labelledby={`${id}-new`}>
        <div className="patient-section-header">
          <div className="patient-section-badge">
            <Send size={13} />
          </div>
          <h3 id={`${id}-new`} className="patient-section-tag" style={{ margin: 0 }}>
            Refer to a doctor or specialist
          </h3>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 12,
          }}
        >
          <div>
            <label htmlFor={`${id}-target`} style={labelStyle}>
              Refer to <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <SearchableSelect
              id={`${id}-target`}
              aria-label="Refer to"
              options={targetOptions}
              value={targetKey}
              onChange={chooseTarget}
              placeholder="Search our doctors, alliance doctors or referral partners…"
              searchPlaceholder="Search by name, specialty or place…"
              searchable
              loading={loading}
            />
          </div>
          {targetKey === OTHER && (
            <div>
              <label htmlFor={`${id}-other`} style={labelStyle}>
                Doctor or specialist name <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                id={`${id}-other`}
                className="patient-form-input"
                placeholder="e.g. Dr. Priya, Smile Dental Clinic"
                value={otherName}
                onChange={(e) => setOtherName(e.target.value)}
                maxLength={255}
              />
            </div>
          )}
          <div>
            <label htmlFor={`${id}-specialty`} style={labelStyle}>
              Specialty
            </label>
            <SearchableSelect
              id={`${id}-specialty`}
              aria-label="Specialty"
              options={specialtyOptions}
              value={specialty}
              onChange={(v) => {
                setSpecialty(v);
                setSpecialtySearch('');
              }}
              onSearchChange={setSpecialtySearch}
              placeholder="e.g. Dentistry, Cardiology"
              searchPlaceholder="Search or type a specialty…"
              emptyText="Type a specialty to use it"
              searchable
              clearable
              onClear={() => setSpecialty('')}
            />
          </div>
        </div>

        <div style={{ marginTop: 12 }}>
          <label htmlFor={`${id}-reason`} style={labelStyle}>
            Reason for referral <span style={{ color: '#ef4444' }}>*</span>
          </label>
          <textarea
            id={`${id}-reason`}
            className="patient-form-input"
            rows={3}
            placeholder="e.g. Dental caries with pain in lower molars; please assess and treat."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={2000}
            style={{ width: '100%' }}
          />
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 12,
            marginTop: 12,
          }}
        >
          <div role="radiogroup" aria-labelledby={`${id}-urgency`}>
            <span id={`${id}-urgency`} style={labelStyle}>
              Urgency
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              {URGENCIES.map((u) => {
                const on = urgency === u;
                return (
                  <button
                    key={u}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setUrgency(u)}
                    style={{
                      flex: 1,
                      height: 36,
                      borderRadius: 8,
                      fontSize: 12.5,
                      fontWeight: 650,
                      cursor: 'pointer',
                      border: on ? `1.5px solid ${URGENCY_TONE[u].color}` : '1px solid #cbd5e1',
                      background: on ? URGENCY_TONE[u].bg : '#fff',
                      color: on ? URGENCY_TONE[u].color : '#334155',
                    }}
                  >
                    {REFERRAL_URGENCY_LABELS[u]}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label htmlFor={`${id}-rx`} style={labelStyle}>
              Attach to prescription
            </label>
            <SearchableSelect
              id={`${id}-rx`}
              aria-label="Attach to prescription"
              options={prescriptionOptions}
              value={prescriptionId}
              onChange={setPrescriptionId}
              placeholder="Not linked to a prescription"
            />
            <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
              A linked referral is printed on that prescription.
            </div>
          </div>
        </div>

        <div style={{ marginTop: 12 }}>
          <label htmlFor={`${id}-notes`} style={labelStyle}>
            Notes for the specialist
          </label>
          <textarea
            id={`${id}-notes`}
            className="patient-form-input"
            rows={2}
            placeholder="Optional: findings, reports to bring, questions for the specialist…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={2000}
            style={{ width: '100%' }}
          />
        </div>

        {formError && (
          <div role="alert" style={{ marginTop: 10, fontSize: 12.5, color: '#b91c1c' }}>
            {formError}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
          <button
            type="button"
            className="patient-footer-btn patient-footer-btn-secondary"
            onClick={resetForm}
            disabled={saving}
          >
            Clear
          </button>
          <button
            type="button"
            className="patient-footer-btn patient-footer-btn-primary"
            onClick={() => {
              void submit();
            }}
            disabled={saving}
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
            <span>{saving ? 'Saving…' : 'Add referral'}</span>
          </button>
        </div>
      </section>

      <section className="patient-section-card" aria-labelledby={`${id}-list`}>
        <div className="patient-section-header" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div className="patient-section-badge">
              <Stethoscope size={13} />
            </div>
            <h3 id={`${id}-list`} className="patient-section-tag" style={{ margin: 0 }}>
              Referrals ({referrals.length})
            </h3>
          </div>
          {patientId && (
            <button
              type="button"
              className="patient-footer-btn patient-footer-btn-secondary"
              onClick={() => {
                reload();
              }}
              disabled={loading}
              style={{ height: 30, padding: '0 10px', fontSize: 12 }}
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : undefined} />
              <span>Refresh</span>
            </button>
          )}
        </div>

        {loadError ? (
          <div role="alert" style={{ fontSize: 12.5, color: '#b91c1c' }}>
            {loadError}
          </div>
        ) : referrals.length === 0 ? (
          <p style={{ margin: 0, fontSize: 12.5, color: '#64748b' }}>
            {patientId
              ? 'No referrals yet.'
              : 'Referrals are saved once the patient’s basic details are saved.'}
          </p>
        ) : (
          <ul
            aria-label="Referrals"
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            {referrals.map((r) => (
              <li
                key={r.id}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: 10,
                  padding: '12px 14px',
                  background: r.status === 'CANCELLED' ? '#f8fafc' : '#fff',
                  opacity: r.status === 'CANCELLED' ? 0.75 : 1,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0f172a' }}>
                      {r.target_name}
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                      {[
                        REFERRAL_TARGET_LABELS[r.target_type],
                        r.specialty,
                        r.target_place,
                        r.target_phone,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                    <Pill
                      text={REFERRAL_URGENCY_LABELS[r.urgency]}
                      tone={URGENCY_TONE[r.urgency]}
                    />
                    <Pill text={REFERRAL_STATUS_LABELS[r.status]} tone={STATUS_TONE[r.status]} />
                  </div>
                </div>
                <p
                  style={{
                    margin: '8px 0 0',
                    fontSize: 12.5,
                    color: '#1e293b',
                    whiteSpace: 'pre-line',
                  }}
                >
                  {r.reason}
                </p>
                {r.notes && (
                  <p
                    style={{
                      margin: '4px 0 0',
                      fontSize: 12,
                      color: '#475569',
                      whiteSpace: 'pre-line',
                    }}
                  >
                    Notes: {r.notes}
                  </p>
                )}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                    marginTop: 10,
                    fontSize: 11.5,
                    color: '#64748b',
                  }}
                >
                  <span>
                    {formatDate(r.referred_on)}
                    {r.referring_doctor_name
                      ? ` · by Dr. ${r.referring_doctor_name.replace(/^Dr\.?\s*/i, '')}`
                      : ''}
                    {' · '}
                    {r.prescription_number
                      ? `On prescription ${r.prescription_number}`
                      : r.prescription_id
                        ? 'On a prescription'
                        : 'Not on a prescription'}
                  </span>
                  {r.status === 'REFERRED' && (
                    <span style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="patient-footer-btn patient-footer-btn-secondary"
                        style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                        onClick={() => {
                          void markSeen(r);
                        }}
                      >
                        <CheckCircle2 size={13} />
                        <span>Mark seen</span>
                      </button>
                      <button
                        type="button"
                        className="patient-footer-btn patient-footer-btn-secondary"
                        style={{ height: 28, padding: '0 10px', fontSize: 12, color: '#b91c1c' }}
                        onClick={() => setCancelling(r)}
                      >
                        <X size={13} />
                        <span>Cancel referral</span>
                      </button>
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={cancelling !== null}
        title="Cancel referral?"
        message={
          cancelling
            ? `The referral to ${cancelling.target_name} will be marked cancelled and left off prescriptions.`
            : ''
        }
        icon={<X size={18} />}
        confirmLabel="Cancel referral"
        onClose={() => setCancelling(null)}
        onConfirm={async () => {
          if (!cancelling) return;
          try {
            await setStatus(cancelling, 'CANCELLED');
            toast.success('Referral cancelled');
            setCancelling(null);
          } catch (err) {
            toast.error(getErrorMessage(err, 'Could not cancel the referral.'));
          }
        }}
      />
    </div>
  );
}
