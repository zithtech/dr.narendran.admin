import {
  Building2,
  CalendarClock,
  Hospital,
  MapPin,
  Stethoscope,
  Tags,
  UserPlus,
} from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router';

import { patientPortalApi } from '../../api/patientPortalApi';
import type { Doctor } from '../../components/DoctorModal';
import { DoctorQualificationTable } from '../../components/DoctorQualificationBadge';
import { type Column, DataView, type Facet, PrimaryCell } from '../../components/ui/DataView';
import { Badge, StatusDot } from '../../components/ui/primitives';
import { type StatItem, StatStrip } from '../../components/ui/StatStrip';
import { Stars } from '../../features/reviews/components/ReviewListParts';
import { doctorRatingOf } from '../../features/reviews/lib/doctorRating';
import { usePortalList } from '../../hooks/usePortalList';
import { monthKey } from '../../lib/format';

const specializationOf = (d: Doctor): string =>
  [d.specialization?.trim(), (d as { specialty?: string }).specialty].find(Boolean) ?? 'General';

/** The figures above the list. They cover every doctor, whatever is filtered. */
function doctorStats(doctors: Doctor[]): StatItem[] {
  const distinct = (value: (d: Doctor) => string | null | undefined) =>
    new Set(doctors.map(value).filter(Boolean)).size;
  const experienced = doctors.filter((d) => (d.years_of_experience ?? 0) >= 10).length;
  const thisMonth = monthKey(new Date().toISOString());
  const joined = doctors.filter((d) => monthKey(d.created_at) === thisMonth).length;
  return [
    {
      id: 'doctors',
      label: 'Available doctors',
      value: doctors.length,
      note: 'Active and open for booking',
      icon: Stethoscope,
    },
    {
      id: 'specializations',
      label: 'Specializations',
      value: distinct(specializationOf),
      note: 'Areas of care you can book',
      icon: Tags,
    },
    {
      id: 'hospitals',
      label: 'Hospitals',
      value: distinct((d) => d.hospital_name),
      note: 'Where the doctors practise',
      icon: Hospital,
    },
    {
      id: 'branches',
      label: 'Branches',
      value: distinct((d) => d.branch_name),
      note: 'Locations for a visit',
      icon: MapPin,
    },
    {
      id: 'experienced',
      label: '10+ years experience',
      value: experienced,
      note: 'Senior consultants',
      icon: CalendarClock,
    },
    {
      id: 'joined',
      label: 'New this month',
      value: joined,
      note: 'Doctors who joined recently',
      icon: UserPlus,
    },
  ];
}

const FACETS: Facet<Doctor>[] = [
  {
    id: 'specialization',
    label: 'Specializations',
    allLabel: 'All specializations',
    quick: true,
    value: specializationOf,
  },
  {
    id: 'hospital',
    label: 'Hospitals',
    allLabel: 'All hospitals',
    quick: true,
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

  const loadDoctors = useCallback(() => patientPortalApi.getDoctors(), []);
  const resource = usePortalList(loadDoctors, 'available doctors');
  const stats = useMemo(() => doctorStats(resource.items), [resource.items]);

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
        <Badge tone="green">{d.specialization || (d as any).specialty || 'General'}</Badge>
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
      id: 'rating',
      header: 'Rating',
      sort: (d) => doctorRatingOf(d)?.average ?? -1,
      cell: (d) => {
        const r = doctorRatingOf(d);
        return r ? (
          <div>
            <Stars rating={r.average} />
            <div className="ui-cell-sub">
              {r.count} {r.count === 1 ? 'review' : 'reviews'}
            </div>
          </div>
        ) : (
          <span className="ui-muted">No ratings yet</span>
        );
      },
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
      prefsKey="patient-doctors"
      layout="workspace"
      accent="teal"
      summary={
        resource.error && !resource.syncedAt ? null : (
          <StatStrip label="Doctor summary" items={stats} loading={!resource.syncedAt} />
        )
      }
      title="Doctors & Booking"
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
      dateLabel="Joined"
      emptyTitle="No doctors available"
      emptyHint="Doctors open for booking will appear here."
      columns={columns}
      nameOf={(d) => d.name}
      view="drawer"
      // The Client Portals look: the doctor on a teal header, then cards of details.
      viewProfile={(d) => ({
        name: d.name,
        sub: specializationOf(d),
        avatarSrc: d.profile_image_url,
        status: {
          label: (d.status || 'ACTIVE').toUpperCase() === 'ACTIVE' ? 'Available' : 'Unavailable',
          active: (d.status || 'ACTIVE').toUpperCase() === 'ACTIVE',
        },
      })}
      viewOpenLabel="View Slots"
      onRowClick={openBookingPage}
      rowActions={(d) => (
        <button
          type="button"
          className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700"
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
            className="cursor-pointer space-y-3 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs transition-colors hover:border-slate-300"
            onClick={() => openBookingPage(d)}
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full border border-slate-200 bg-linear-to-br from-indigo-500 to-purple-600 text-xs font-bold text-white">
                  {d.profile_image_url ? (
                    <img
                      src={d.profile_image_url}
                      alt={d.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </div>
                <div className="min-w-0">
                  <h4 className="truncate text-xs font-bold text-slate-900 sm:text-sm">{d.name}</h4>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span className="rounded border border-blue-200/60 bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold text-blue-700">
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
              <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-slate-100 bg-slate-50/70 p-2 text-[11px] text-slate-600 sm:grid-cols-2">
                {(d.hospital_name || (d as any).clinic) && (
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Building2 size={12} className="shrink-0 text-slate-400" />
                    <span className="truncate">{d.hospital_name || (d as any).clinic}</span>
                  </div>
                )}
                {(d.branch_name || d.city) && (
                  <div className="flex min-w-0 items-center gap-1.5">
                    <MapPin size={12} className="shrink-0 text-slate-400" />
                    <span className="truncate">{d.branch_name || d.city}</span>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
              <span className="text-[11px] text-slate-500">
                {(d as any).fee ? `Fee: ₹${(d as any).fee}` : 'In-Clinic Consultation'}
              </span>
              <button
                type="button"
                className="inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-700"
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
