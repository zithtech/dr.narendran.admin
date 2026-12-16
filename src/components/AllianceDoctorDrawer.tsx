import { addressLines } from '../lib/address';
import { formatDate, timeAgo, titleCase } from '../lib/format';
import type { AllianceDoctor } from '../types/allianceDoctor';
import { StatusDot } from './ui/primitives';
import {
  activeStatus,
  addressRow,
  emailRow,
  phoneRow,
  ProfileDrawer,
  ProfileSection,
} from './ui/ProfileDrawer';

interface AllianceDoctorDrawerProps {
  doctor: AllianceDoctor | null;
  onClose: () => void;
  onEdit: (doctor: AllianceDoctor) => void;
  onDelete?: (doctor: AllianceDoctor) => void;
  isEditable?: boolean;
  isDeletable?: boolean;
}

export default function AllianceDoctorDrawer({
  doctor,
  onClose,
  onEdit,
  onDelete,
  isEditable = true,
  isDeletable = true,
}: AllianceDoctorDrawerProps) {
  if (!doctor) return null;

  const name = doctor.name.trim();
  const years = doctor.experience_years;
  const address = addressRow(doctor);
  const place = addressLines(doctor).sub;
  const country = doctor.country?.trim() ?? '';
  const changed = Boolean(doctor.updated_at) && doctor.updated_at !== doctor.created_at;

  return (
    <ProfileDrawer
      open
      onClose={onClose}
      label="Alliance doctor details"
      profile={{
        name: /^Dr\.?\s+/i.test(name) ? name : `Dr. ${name}`,
        sub: doctor.specialization,
        status: activeStatus(doctor.status === 'ACTIVE'),
      }}
      footer={
        <>
          {isDeletable && onDelete && (
            <button type="button" className="ui-btn ui-btn-danger" onClick={() => onDelete(doctor)}>
              Delete
            </button>
          )}
          <button type="button" className="ui-btn ui-btn-neutral" onClick={onClose}>
            Close
          </button>
          {isEditable && (
            <button type="button" className="ui-btn ui-btn-primary" onClick={() => onEdit(doctor)}>
              Edit Doctor
            </button>
          )}
        </>
      }
    >
      <ProfileSection
        title="Reach out"
        rows={[
          phoneRow(doctor.mobile_number),
          ...(doctor.alternate_mobile_number
            ? [phoneRow(doctor.alternate_mobile_number, 'Alternate phone')]
            : []),
          emailRow(doctor.email),
          {
            ...address,
            sub: [place, country].filter(Boolean).join(', '),
          },
        ]}
      />
      <ProfileSection
        title="Doctor details"
        rows={[
          {
            label: 'Hospital / clinic',
            value: doctor.hospital_clinic_name,
            empty: 'Independent private practice',
          },
          { label: 'Category', value: doctor.category },
          { label: 'Specialization', value: doctor.specialization },
          { label: 'Qualification', value: doctor.qualification },
          {
            label: 'Experience',
            value: years === null ? null : `${years} ${years === 1 ? 'Year' : 'Years'}`,
          },
          { label: 'Gender', value: doctor.gender && titleCase(doctor.gender) },
          { label: 'Registration number', value: doctor.registration_number },
          ...(doctor.description
            ? [
                {
                  label: 'Description / referral notes',
                  value: <span className="profile-row-note">{doctor.description}</span>,
                },
              ]
            : []),
        ]}
      />
      <ProfileSection
        title="Status & changes"
        rows={[
          {
            label: 'Status',
            value: <StatusDot active={doctor.status === 'ACTIVE'} />,
          },
          { label: 'Added on', value: formatDate(doctor.created_at) },
          {
            label: 'Last activity',
            value: changed ? 'Doctor updated' : 'Doctor added',
            sub: timeAgo(changed ? doctor.updated_at : doctor.created_at),
          },
        ]}
      />
    </ProfileDrawer>
  );
}
