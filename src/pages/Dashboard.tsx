import { App } from 'antd';
import { Building2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import HospitalModal, { type Hospital } from '../components/HospitalModal';
import {
  AddressCell,
  ChangeCell,
  lastChangeOf,
  NetworkCard,
  NetworkNameCell,
} from '../components/NetworkListParts';
import { PatientContactCell } from '../components/PatientListParts';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet, statusFacet } from '../components/ui/facets';
import { StatusDot } from '../components/ui/primitives';
import { activeStatus, addressRow } from '../components/ui/ProfileDrawer';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import {
  type ServerListQuery,
  type ServerPage,
  useServerResource,
} from '../hooks/useServerResource';
import { addressLines } from '../lib/address';
import { formatExportDate, tenure } from '../lib/format';
import api from '../utils/api';
import { hospitalStats } from './networkStats';

const FACETS: Facet<Hospital>[] = [
  { ...statusFacet<Hospital>(), quick: true },
  {
    id: 'contact',
    label: 'Contact details',
    allLabel: 'Any contact info',
    quick: true,
    value: (h) => (h.email && h.phone ? 'complete' : h.email || h.phone ? 'partial' : 'missing'),
    optionLabel: (v) =>
      ({ complete: 'Email & phone', partial: 'Email or phone', missing: 'No contact info' })[v] ??
      v,
    order: ['complete', 'partial', 'missing'],
  },
  addedFacet<Hospital>(),
];

const COLUMN_GROUPS = [
  {
    id: 'details',
    label: 'Hospital details',
    description: 'What the hospital is called and how to reach it.',
  },
  {
    id: 'record',
    label: 'Status & changes',
    description: 'Whether it is active, and recent changes.',
  },
];

interface HospitalListResponse {
  data: Hospital[];
  meta: {
    total: number;
    overall: number;
    facets: Record<'status' | 'contact' | 'added', Record<string, number>>;
  };
}

/** API sort for each sortable column: tenure sorts newest first when ascending. */
const SORT_PARAMS: Record<
  string,
  (dir: 'asc' | 'desc') => { sortBy: string; sortOrder: 'asc' | 'desc' }
> = {
  name: (dir) => ({ sortBy: 'name', sortOrder: dir }),
  status: (dir) => ({ sortBy: 'status', sortOrder: dir }),
  tenure: (dir) => ({ sortBy: 'created_at', sortOrder: dir === 'asc' ? 'desc' : 'asc' }),
  activity: (dir) => ({ sortBy: 'updated_at', sortOrder: dir }),
};

/** The later of two ISO times (null = unbounded), or the earlier when `pick` is 'min'. */
function bound(a: string | null, b: string | null, pick: 'max' | 'min'): string | null {
  if (!a || !b) return a ?? b;
  return (pick === 'max' ? a > b : a < b) ? a : b;
}

/** One page of hospitals from `GET /hospitals`, filtered and sorted by the API. */
export async function fetchHospitalPage(q: ServerListQuery): Promise<ServerPage<Hospital>> {
  let { from, to } = q;
  // "Added" month (YYYY-MM, in the viewer's time zone) becomes a created_at range.
  const month = /^(\d{4})-(\d{2})$/.exec(q.filters.added ?? '');
  if (month) {
    const y = Number(month[1]);
    const m = Number(month[2]);
    from = bound(from, new Date(y, m - 1, 1).toISOString(), 'max');
    to = bound(to, new Date(new Date(y, m, 1).getTime() - 1).toISOString(), 'min');
  }
  const sort = q.sort ? SORT_PARAMS[q.sort.id]?.(q.sort.dir) : undefined;
  const params: Record<string, string | number> = {
    page: q.page,
    limit: q.perPage,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(q.search ? { search: q.search } : {}),
    ...(q.filters.status ? { status: q.filters.status } : {}),
    ...(q.filters.contact ? { contact: q.filters.contact } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(sort ?? {}),
  };
  const { data } = await api.get<HospitalListResponse>('hospitals', { params });
  return {
    items: data.data,
    total: data.meta.total,
    overall: data.meta.overall,
    facetCounts: data.meta.facets,
  };
}

export default function Dashboard() {
  const resource = useServerResource<Hospital>(fetchHospitalPage, 'hospitals');
  const { syncedAt } = resource;
  const { overall, facetCounts } = resource.server;
  const stats = useMemo(
    () => hospitalStats(overall, facetCounts ?? {}, new Date(syncedAt ?? 0)),
    [overall, facetCounts, syncedAt],
  );
  const { message } = App.useApp();
  const { canCreate, canUpdate } = usePermission();
  const isCreatable = canCreate('HOSPITALS');
  const isUpdatable = canUpdate('HOSPITALS');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingHospital, setEditingHospital] = useState<Hospital | null>(null);

  const openEditor = (hospital: Hospital | null) => {
    if (hospital ? !isUpdatable : !isCreatable) return;
    setEditingHospital(hospital);
    setIsModalOpen(true);
  };

  const columns: Column<Hospital>[] = [
    {
      id: 'name',
      header: 'Hospital',
      group: 'details',
      hideable: false,
      sort: (h) => h.name.toLowerCase(),
      exportAs: [
        { header: 'Hospital Name', value: (h) => h.name },
        { header: 'Hospital Code', value: (h) => h.hospital_code },
      ],
      cell: (h) => (
        <NetworkNameCell
          name={h.name}
          code={h.hospital_code}
          codeLabel="hospital code"
          onOpen={isUpdatable ? () => openEditor(h) : undefined}
        />
      ),
    },
    {
      id: 'contact',
      header: 'Contact',
      group: 'details',
      exportAs: [
        { header: 'Phone Number', value: (h) => h.phone },
        { header: 'Email', value: (h) => h.email },
      ],
      cell: (h) => <PatientContactCell phone={h.phone} email={h.email} />,
    },
    {
      id: 'address',
      header: 'Address',
      group: 'details',
      exportValue: (h) => addressLines(h).full,
      cell: (h) => <AddressCell place={h} mapLink={h.map_link} />,
      viewAs: (h) => [addressRow(h, h.map_link)],
    },
    {
      id: 'tenure',
      header: 'Member for',
      group: 'record',
      hideBelow: '2xl',
      sort: (h) => -new Date(h.created_at).getTime(),
      exportValue: (h) => tenure(h.created_at, 'New hospital'),
      cell: (h) => tenure(h.created_at, 'New hospital'),
    },
    {
      id: 'status',
      header: 'Status',
      group: 'record',
      sort: (h) => h.status,
      exportValue: (h) => (h.status === 'ACTIVE' ? 'Active' : 'Inactive'),
      cell: (h) => <StatusDot active={h.status === 'ACTIVE'} />,
    },
    {
      id: 'activity',
      header: 'Last activity',
      group: 'record',
      hideBelow: '2xl',
      sort: (h) => new Date(lastChangeOf(h)).getTime(),
      exportValue: (h) =>
        `Hospital ${lastChangeOf(h) === h.created_at ? 'added' : 'updated'} ${formatExportDate(lastChangeOf(h), true)}`,
      cell: (h) => <ChangeCell record={h} noun="Hospital" />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="HOSPITALS"
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          // Nothing to count when the list itself failed to load; the table shows the error.
          resource.error && !resource.syncedAt ? null : (
            <StatStrip label="Hospital summary" items={stats} loading={!resource.syncedAt} />
          )
        }
        title="Hospitals"
        subtitle="Every hospital registered on the platform."
        icon={Building2}
        noun="hospital"
        nounPlural="hospitals"
        resource={resource}
        searchPlaceholder="Search name, code, email, phone…"
        searchFields={(h) => [
          h.name,
          h.hospital_code,
          h.email,
          h.phone,
          h.address_line_1,
          h.city,
          h.state,
          h.pincode,
          h.address,
        ]}
        facets={FACETS}
        dateOf={(h) => h.created_at}
        columns={columns}
        createLabel="New hospital"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        onDelete={(h) => api.delete(`hospitals/${h.id}`)}
        nameOf={(h) => h.name}
        viewProfile={(h) => ({
          name: h.name,
          sub: h.hospital_code,
          status: activeStatus(h.status === 'ACTIVE'),
        })}
        deleteWarning="Branches, doctors and patients linked to it may be affected."
        minTableWidth={720}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(h, helpers) => (
          <NetworkCard
            key={h.id}
            testId={`hospital-card-${h.id}`}
            record={h}
            noun="Hospital"
            icon={Building2}
            code={h.hospital_code}
            codeLabel="hospital code"
            details={[
              { label: 'Member for', value: tenure(h.created_at, 'New hospital') },
              { label: 'City', value: [h.city].find(Boolean) ?? 'Not added' },
            ]}
            phone={h.phone}
            email={h.email}
            mapLink={h.map_link}
            helpers={helpers}
            onOpen={isUpdatable ? () => openEditor(h) : undefined}
          />
        )}
      />

      <HospitalModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        hospital={editingHospital}
        onSave={() => {
          setIsModalOpen(false);
          void message.success(editingHospital ? 'Hospital updated' : 'Hospital created');
          void resource.refresh();
        }}
      />
    </>
  );
}
