import { Building2, CalendarClock, MapPin, Stethoscope } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';

import { patientPortalApi } from '../../api/patientPortalApi';
import type { Doctor } from '../../components/DoctorModal';
import { DoctorQualificationTable } from '../../components/DoctorQualificationBadge';
import { type Column, DataView, type Facet, PrimaryCell } from '../../components/ui/DataView';
import { Badge, StatusDot } from '../../components/ui/primitives';
import type { Resource } from '../../hooks/useResource';
import { getErrorMessage } from '../../utils/errors';

const FACETS: Facet<Doctor>[] = [
  {
    id: 'specialization',
    label: 'Specializations',
    allLabel: 'All specializations',
    value: (d) => d.specialization?.trim() || (d as any).specialty || 'General',
  },
  {
    id: 'hospital',
    label: 'Hospitals',
    allLabel: 'All hospitals',
    value: (d) => d.hospital_name || (d as any).clinic || 'Main Clinic',
  },
  {
    id: 'branch',
    label: 'Branches',
    allLabel: 'All branches',
    value: (d) => d.branch_name || 'Main Branch',
    inPanel: false,
  },
];

export default function PatientDoctorsPage() {
  const navigate = useNavigate();

  const [items, setItems] = useState<Doctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncedAt, setSyncedAt] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await patientPortalApi.getDoctors();
      setItems(list);
      setSyncedAt(Date.now());
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Unable to load available doctors.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const resource: Resource<Doctor> = {
    items,
    loading,
    error,
    syncedAt,
    refresh,
  };

  const openBookingPage = (doc: Doctor) => {
    void navigate(`/patient/doctors/${doc.id}`);
  };

  const columns: Column<Doctor>[] = [
    {
      id: 'name',
      header: 'Doctor',
      sort: (d) => d.name.toLowerCase(),
      cell: (d) => (
        <PrimaryCell
          name={d.name}
          sub={
            <DoctorQualificationTable
              qualification={d.qualification || (d as any).degrees}
              maxVisible={2}
              contact={(d as any).experience}
            />
          }
          avatarSrc={d.profile_image_url || (d as any).profileImageUrl}
          onOpen={() => openBookingPage(d)}
        />
      ),
    },
    {
      id: 'specialization',
      header: 'Specialization',
      sort: (d) => (d.specialization || (d as any).specialty || '').toLowerCase(),
      cell: (d) => (
        <Badge tone="green">
          {d.specialization || (d as any).specialty || 'General'}
        </Badge>
      ),
    },
    {
      id: 'hospital',
      header: 'Hospital & branch',
      sort: (d) => (d.hospital_name || (d as any).clinic || '').toLowerCase(),
      cell: (d) => (
        <div>
          <div style={{ fontWeight: 500, color: 'var(--ui-text)' }}>
            {d.hospital_name || (d as any).clinic || 'Main Clinic'}
          </div>
          <div className="ui-cell-sub">{d.branch_name || d.city || 'In-Clinic Consultation'}</div>
        </div>
      ),
    },
    {
      id: 'experience',
      header: 'Experience',
      sort: (d) => d.years_of_experience ?? -1,
      cell: (d) =>
        d.years_of_experience !== undefined && d.years_of_experience !== null ? (
          `${d.years_of_experience} ${d.years_of_experience === 1 ? 'year' : 'years'}`
        ) : (
          <span className="ui-muted">{(d as any).experience || '—'}</span>
        ),
    },
    {
      id: 'status',
      header: 'Availability',
      sort: (d) => d.status,
      cell: (d) => <StatusDot active={(d.status || 'ACTIVE').toUpperCase() === 'ACTIVE'} />,
    },
  ];

  return (
    <DataView
      moduleSlug="DOCTORS"
      title="Available Doctors"
      subtitle="Select an active doctor to view weekly availability, time slots, and book an appointment."
      icon={Stethoscope}
      noun="doctor"
      nounPlural="doctors"
      resource={resource}
      searchPlaceholder="Search name, specialization, hospital…"
      searchFields={(d) => [
        d.name,
        d.specialization,
        (d as any).specialty,
        d.qualification,
        (d as any).degrees,
        d.hospital_name,
        (d as any).clinic,
        d.branch_name,
        d.city,
        d.clinic_address,
        (d as any).doctor_code,
      ]}
      facets={FACETS}
      dateOf={(d) => d.created_at}
      columns={columns}
      nameOf={(d) => d.name}
      view="drawer"
      onRowClick={openBookingPage}
      rowActions={(d) => (
        <button
          type="button"
          className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
          onClick={(e) => {
            e.stopPropagation();
            openBookingPage(d);
          }}
        >
          <CalendarClock size={12} />
          <span>View Slots</span>
        </button>
      )}
      minTableWidth={760}
      renderMobileCard={(d) => {
        const initials = d.name
          ? d.name
              .replace(/^Dr\.\s*/i, '')
              .split(' ')
              .map((n) => n[0])
              .join('')
              .slice(0, 2)
              .toUpperCase()
          : 'DR';

        return (
          <div
            key={d.id}
            data-testid={`patient-doctor-card-${d.id}`}
            className="bg-white rounded-xl border border-slate-200/90 p-3.5 shadow-2xs space-y-3 cursor-pointer hover:border-slate-300 transition-colors"
            onClick={() => openBookingPage(d)}
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-full bg-linear-to-br from-indigo-500 to-purple-600 text-white font-bold text-xs grid place-items-center shrink-0 overflow-hidden border border-slate-200">
                  {d.profile_image_url ? (
                    <img
                      src={d.profile_image_url}
                      alt={d.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                    {d.name}
                  </h4>
                  <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                    <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200/60">
                      {d.specialization || (d as any).specialty || 'General Specialist'}
                    </span>
                    {d.years_of_experience ? (
                      <span className="text-[11px] text-slate-500">
                        • {d.years_of_experience} yrs exp
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
              <StatusDot active={true} />
            </div>

            {(d.hospital_name || (d as any).clinic || d.branch_name) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-600 bg-slate-50/70 p-2 rounded-lg border border-slate-100">
                {(d.hospital_name || (d as any).clinic) && (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Building2 size={12} className="text-slate-400 shrink-0" />
                    <span className="truncate">{d.hospital_name || (d as any).clinic}</span>
                  </div>
                )}
                {(d.branch_name || d.city) && (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <MapPin size={12} className="text-slate-400 shrink-0" />
                    <span className="truncate">{d.branch_name || d.city}</span>
                  </div>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                {(d as any).fee ? `Fee: ₹${(d as any).fee}` : 'In-Clinic Consultation'}
              </span>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 h-7.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  openBookingPage(d);
                }}
              >
                <CalendarClock size={13} />
                <span>View Slots</span>
              </button>
            </div>
          </div>
        );
      }}
    />
  );
}
