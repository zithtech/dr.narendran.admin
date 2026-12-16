import { Popover } from 'antd';
import {
  Camera,
  Droplet,
  HeartPulse,
  type LucideIcon,
  Mail,
  Phone,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { ReactNode } from 'react';

import type { Patient } from '../components/PatientModal';
import { CopyableCode } from '../components/ui/CopyableCode';
import { cx } from '../components/ui/primitives';
import { formatDate, formatPatientAge, titleCase } from '../lib/format';

function bmiOf(heightCm: number | null | undefined, weightKg: number | null | undefined) {
  if (!heightCm || !weightKg) return undefined;
  const bmi = Number(weightKg) / (Number(heightCm) / 100) ** 2;
  if (!Number.isFinite(bmi)) return undefined;
  const band =
    bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Healthy' : bmi < 30 ? 'Overweight' : 'Obese';
  return `${bmi.toFixed(1)} · ${band}`;
}

function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="patient-profile-section">
      <h2>
        <Icon size={14} aria-hidden="true" />
        {title}
      </h2>
      {children}
    </section>
  );
}

function Detail({
  label,
  empty,
  children,
}: {
  label: string;
  empty: string;
  children?: ReactNode;
}) {
  return (
    <div className="patient-row">
      <dt>{label}</dt>
      <dd>{children ?? <span className="patient-muted">{empty}</span>}</dd>
    </div>
  );
}

interface PatientProfileCardProps {
  patient: Patient;
  name: string;
  code: string;
  isActive: boolean;
  photoSrc: string;
  /** False when `photoSrc` is only the placeholder, which has nothing to enlarge. */
  hasPhoto: boolean;
  onPhotoError: () => void;
  /** Opens the photo field to edit. Left out when not allowed. */
  onChangePhoto?: (() => void) | undefined;
  /** Shown at the end of the card. */
  children?: ReactNode;
}

/** Who the patient is: photo, name and code, vitals and how to reach them. */
export function PatientProfileCard({
  patient,
  name,
  code,
  isActive,
  photoSrc,
  hasPhoto,
  onPhotoError,
  onChangePhoto,
  children,
}: PatientProfileCardProps) {
  return (
    <aside className="patient-profile-card" aria-label="Patient profile">
      <div className="patient-profile-photo">
        {hasPhoto ? (
          <Popover
            trigger="click"
            placement="rightTop"
            content={
              <img
                src={photoSrc}
                alt={name}
                className="block h-80 w-80 rounded object-contain"
                onError={onPhotoError}
              />
            }
          >
            <button type="button" aria-label="View larger photo">
              <img src={photoSrc} alt="" onError={onPhotoError} />
            </button>
          </Popover>
        ) : (
          <img src={photoSrc} alt="" />
        )}
        {onChangePhoto && (
          <button
            type="button"
            className="patient-photo-camera"
            onClick={onChangePhoto}
            title="Change photo"
            aria-label="Change photo"
          >
            <Camera size={13} aria-hidden="true" />
          </button>
        )}
        <span className="patient-verified">
          <HeartPulse size={12} aria-hidden="true" />
          Verified Patient Record
        </span>
      </div>

      <div className="patient-profile-name">
        <h1
          title={
            patient.legacy_patient_code
              ? `Migrated from patient code ${patient.legacy_patient_code}`
              : undefined
          }
        >
          {name}
        </h1>
        <div className="patient-profile-badges">
          {code && (
            <span className="patient-badge is-code">
              <ShieldCheck size={11} aria-hidden="true" />
              <CopyableCode code={code} label="patient code" />
            </span>
          )}
          <span className={cx('patient-badge is-status', isActive && 'is-active')}>
            {isActive ? 'Active Patient' : 'Inactive'}
          </span>
          {patient.blood_group && (
            <span className="patient-badge is-negative" title="Blood group">
              <Droplet size={11} aria-hidden="true" />
              {patient.blood_group}
            </span>
          )}
          {patient.user_account_id && (
            <span className="patient-badge is-positive">
              <UserCheck size={11} aria-hidden="true" />
              App Linked
            </span>
          )}
        </div>
      </div>

      <Section icon={HeartPulse} title="Clinical Profile & Vitals">
        <dl>
          <Detail label="Age & DOB" empty="DOB not set">
            {patient.date_of_birth
              ? `${formatPatientAge(patient.date_of_birth)} (${formatDate(patient.date_of_birth)})`
              : undefined}
          </Detail>
          <Detail label="Gender" empty="Not specified">
            {patient.gender ? titleCase(patient.gender) : undefined}
          </Detail>
          <Detail label="Height & Weight" empty="Not recorded">
            {patient.height_cm || patient.weight_kg
              ? `${patient.height_cm ? `${patient.height_cm} cm` : '—'} · ${patient.weight_kg ? `${patient.weight_kg} kg` : '—'}`
              : undefined}
          </Detail>
          <Detail label="BMI Score" empty="Not recorded">
            {bmiOf(patient.height_cm, patient.weight_kg)}
          </Detail>
          <Detail label="Marital Status" empty="Not specified">
            {patient.marital_status ? titleCase(patient.marital_status) : undefined}
          </Detail>
          <Detail label="Occupation" empty="Not specified">
            {patient.occupation?.trim() ? patient.occupation : undefined}
          </Detail>
        </dl>
      </Section>

      <Section icon={Mail} title="Support">
        {patient.email ? (
          <a href={`mailto:${patient.email}`} className="patient-record-link">
            {patient.email}
          </a>
        ) : (
          <span className="patient-muted">No email recorded</span>
        )}
      </Section>

      <Section icon={Phone} title="Call Me">
        {patient.phone ? (
          <a href={`tel:${patient.phone}`} className="patient-record-link">
            {patient.phone}
          </a>
        ) : (
          <span className="patient-muted">No phone recorded</span>
        )}
      </Section>

      {children}
    </aside>
  );
}
