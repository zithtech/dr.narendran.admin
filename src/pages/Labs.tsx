import { App } from 'antd';
import { FlaskConical } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import CreateLabPortalModal, { type LabWithPortal } from '../components/CreateLabPortalModal';
import LabModal, { type Lab } from '../components/LabModal';
import {
  AddressCell,
  ChangeCell,
  hoursOf,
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
  deleteWithView,
  fetchPagedRow,
  saveWithView,
  usePagedResource,
} from '../hooks/usePagedResource';
import { addressLines } from '../lib/address';
import { formatExportDate, tenure } from '../lib/format';
import api from '../utils/api';
import { labStats } from './networkStats';

const FACETS: Facet<Lab>[] = [
  { ...statusFacet<Lab>(), quick: true },
  {
    id: 'portal',
    label: 'Client portal',
    allLabel: 'Any portal state',
    quick: true,
    value: (l) => (l.portal_account ? 'active' : 'none'),
    optionLabel: (v) => (v === 'active' ? 'Portal active' : 'Not provisioned'),
    order: ['active', 'none'],
  },
  {
    id: 'city',
    label: 'City',
    allLabel: 'All cities',
    value: (l) => l.city?.trim(),
  },
  addedFacet<Lab>(),
];

const COLUMN_GROUPS = [
  { id: 'details', label: 'Lab details', description: 'What the lab offers and how to reach it.' },
  {
    id: 'record',
    label: 'Status & changes',
    description: 'Whether it is active, its portal, and recent changes.',
  },
];

/** The first service by name, then how many more there are. */
function LabServices({ services = [] }: { services?: { id: string; name: string }[] | undefined }) {
  if (services.length === 0) return <span className="ui-muted">No services listed</span>;
  const shown = services.slice(0, 1);
  return (
    <div className="flex items-center gap-1" title={services.map((s) => s.name).join(', ')}>
      {shown.map((s) => (
        <span
          key={s.id}
          className="max-w-32 truncate rounded-md border border-slate-200/80 bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-700"
        >
          {s.name}
        </span>
      ))}
      {services.length > shown.length && (
        <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10.5px] font-semibold whitespace-nowrap text-blue-700">
          +{services.length - shown.length} more
        </span>
      )}
    </div>
  );
}

const portalText = (l: Lab) => (l.portal_account ? 'Portal active' : 'Not provisioned');
const portalButtonName = (l: Lab) =>
  l.portal_account ? `Manage client portal of ${l.name}` : `Create client portal for ${l.name}`;

/** `inClientPortal`: the portal keeps its own layout and colours. */
export default function Labs({ inClientPortal = false }: { inClientPortal?: boolean }) {
  const resource = usePagedResource<Lab>('labs', 'labs');
  const stats = useMemo(
    () => labStats(resource.server, new Date(resource.syncedAt ?? 0)),
    [resource.server, resource.syncedAt],
  );
  const { message } = App.useApp();
  const { canCreate, canUpdate } = usePermission();
  const isCreatable = canCreate('LABS');
  const isUpdatable = canUpdate('LABS');
  const canCreatePortal = canCreate('CLIENT_PORTALS');
  const canUpdatePortal = canUpdate('CLIENT_PORTALS');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingLab, setEditingLab] = useState<Lab | null>(null);

  const [portalLab, setPortalLab] = useState<LabWithPortal | null>(null);
  const [isPortalModalOpen, setIsPortalModalOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  const activePortalLab = portalLab
    ? ((resource.items.find((l) => l.id === portalLab.id) as unknown as LabWithPortal | undefined) ??
        portalLab)
    : null;

  // Deep link: /labs?portalLabId=<id> opens that lab's portal form.
  const linkedLabId = searchParams.get('portalLabId');
  useEffect(() => {
    if (!linkedLabId) return undefined;
    let stale = false;
    const open = (lab: Lab | null) => {
      if (stale) return;
      if (lab) {
        setPortalLab(lab);
        setIsPortalModalOpen(true);
      } else {
        void message.info('That lab could not be opened.');
      }
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('portalLabId');
          return next;
        },
        { replace: true },
      );
    };
    fetchPagedRow<Lab>('labs', linkedLabId).then(open, () => open(null));
    return () => {
      stale = true;
    };
  }, [linkedLabId, message, setSearchParams]);

  const openEditor = (lab: Lab | null) => {
    if (lab ? !isUpdatable : !isCreatable) return;
    setEditingLab(lab);
    setIsModalOpen(true);
  };

  const openPortal = (lab: Lab) => {
    setPortalLab(lab);
    setIsPortalModalOpen(true);
  };

  const mayOpenPortal = (l: Lab) => (l.portal_account ? canUpdatePortal : canCreatePortal);

  /** Portal state and the button that creates or manages it. */
  const portalControls = (l: Lab) => {
    const mayOpen = mayOpenPortal(l);
    return (
      <div className="flex items-center gap-1.5">
        {l.portal_account ? (
          <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
              l.portal_account.status === 'ACTIVE'
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700'
            }`}
          >
            {l.portal_account.status === 'ACTIVE' ? 'Portal Active' : 'Portal Inactive'}
          </span>
        ) : (
          !mayOpen && <span className="ui-muted">Not provisioned</span>
        )}
        {mayOpen && (
          <button
            type="button"
            className="ui-tap inline-flex h-7 cursor-pointer items-center rounded-md border border-slate-200 bg-white px-2 text-[11px] font-semibold whitespace-nowrap text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
            onClick={(e) => {
              e.stopPropagation();
              openPortal(l);
            }}
            title={l.portal_account ? 'Manage Portal Details' : undefined}
            aria-label={portalButtonName(l)}
          >
            {l.portal_account ? 'Manage' : 'Create Portal'}
          </button>
        )}
      </div>
    );
  };

  const columns: Column<Lab>[] = [
    {
      id: 'name',
      header: 'Lab',
      group: 'details',
      hideable: false,
      sort: (l) => l.name.toLowerCase(),
      exportAs: [
        { header: 'Lab Name', value: (l) => l.name },
        { header: 'Opening Hours', value: hoursOf },
      ],
      cell: (l, openView) => (
        <NetworkNameCell
          name={l.name}
          sub={hoursOf(l) ?? 'No opening hours'}
          onOpen={openView}
        />
      ),
    },
    {
      id: 'contact',
      header: 'Contact',
      group: 'details',
      sort: (l) => [l.phone, l.email].find(Boolean) ?? '',
      exportAs: [
        { header: 'Phone Number', value: (l) => l.phone },
        { header: 'Email', value: (l) => l.email },
      ],
      cell: (l) => <PatientContactCell phone={l.phone} email={l.email} />,
    },
    {
      id: 'address',
      header: 'Address',
      group: 'details',
      sort: (l) => (l.city ?? '').toLowerCase(),
      exportValue: (l) => addressLines(l).full,
      cell: (l) => <AddressCell place={l} mapLink={l.map_link} />,
      viewAs: (l) => [addressRow(l, l.map_link)],
    },
    {
      id: 'services',
      header: 'Services',
      group: 'details',
      hideBelow: '2xl',
      sort: (l) => l.services?.length ?? 0,
      exportValue: (l) => (l.services ?? []).map((s) => s.name).join('; '),
      cell: (l) => <LabServices services={l.services} />,
      viewAs: (l) => [
        {
          label: 'Services',
          value: (l.services ?? []).map((s) => s.name).join(', '),
          empty: 'No services listed',
        },
      ],
    },
    {
      id: 'status',
      header: 'Status',
      group: 'record',
      sort: (l) => l.status,
      exportValue: (l) => (l.status === 'ACTIVE' ? 'Active' : 'Inactive'),
      cell: (l) => <StatusDot active={l.status === 'ACTIVE'} />,
    },
    {
      id: 'portal',
      header: 'Client portal',
      group: 'record',
      hideBelow: 'xl',
      sort: (l) => (l.portal_account ? 0 : 1),
      exportValue: (l) => (l.portal_account ? 'Portal Active' : 'Not Provisioned'),
      cell: portalControls,
      viewAs: (l) => [
        {
          label: 'Client portal',
          value: <StatusDot active={Boolean(l.portal_account)} label={portalText(l)} />,
          action: mayOpenPortal(l)
            ? {
                label: l.portal_account ? 'Manage' : 'Create',
                name: portalButtonName(l),
                onClick: () => openPortal(l),
              }
            : undefined,
        },
      ],
    },
    {
      id: 'activity',
      header: 'Last activity',
      group: 'record',
      hideBelow: '2xl',
      sort: (l) => new Date(lastChangeOf(l)).getTime(),
      exportAs: [
        { header: 'Added on', value: (l) => formatExportDate(l.created_at) },
        {
          header: 'Last activity',
          value: (l) =>
            `Lab ${lastChangeOf(l) === l.created_at ? 'added' : 'updated'} ${formatExportDate(lastChangeOf(l), true)}`,
        },
      ],
      cell: (l) => <ChangeCell record={l} noun="Lab" />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="LABS"
        {...(!inClientPortal && {
          layout: 'workspace',
          accent: 'teal',
          viewProfile: (l: Lab) => ({
            name: l.name,
            sub: [l.city, l.state].filter(Boolean).join(', '),
            status: activeStatus(l.status === 'ACTIVE'),
          }),
          // Nothing to count when the list itself failed to load; the table shows the error.
          summary:
            resource.error && !resource.syncedAt ? null : (
              <StatStrip label="Lab summary" items={stats} loading={!resource.syncedAt} />
            ),
        })}
        columnGroups={COLUMN_GROUPS}
        title="Linked Labs"
        subtitle="Recommended laboratories for patients."
        icon={FlaskConical}
        noun="lab"
        nounPlural="labs"
        resource={resource}
        searchPlaceholder="Search lab name, phone, city…"
        facets={FACETS}
        dateOf={(l) => l.created_at}
        columns={columns}
        createLabel="Add Linked Lab"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        // The answer brings the page as it is after the delete: no second request.
        onDelete={(l) =>
          deleteWithView(resource, (view) =>
            api.delete(`labs/${l.id}`, view ? { params: view } : undefined),
          )
        }
        nameOf={(l) => l.name}
        rowOpensView
        minTableWidth={820}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(l, helpers) => (
          <NetworkCard
            key={l.id}
            testId={`lab-card-${l.id}`}
            record={l}
            noun="Lab"
            icon={FlaskConical}
            sub={[l.city, l.state].filter(Boolean).join(', ') || undefined}
            details={[
              { label: 'Opening hours', value: hoursOf(l) ?? 'Not added' },
              { label: 'Member for', value: tenure(l.created_at, 'New lab') },
            ]}
            phone={l.phone}
            email={l.email}
            mapLink={l.map_link}
            helpers={helpers}
            onOpen={helpers.onView}
          >
            <div className="text-[11px]">
              <LabServices services={l.services} />
            </div>
            <div className="flex min-w-0 items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-500">Client portal</span>
              {portalControls(l)}
            </div>
          </NetworkCard>
        )}
      />

      <LabModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        lab={editingLab}
        // An edit answers with its row and the list's figures: shown in place, no reload.
        saveUpdate={(id, body) =>
          saveWithView(resource, id, (view) =>
            api.put<Lab>(`labs/${id}`, body, view ? { params: view } : undefined),
          )
        }
        onSave={() => {
          setIsModalOpen(false);
          void message.success(editingLab ? 'Lab updated' : 'Lab created');
          // A new lab has to be placed in the list's order: load the page.
          if (!editingLab) void resource.refresh();
        }}
      />

      <CreateLabPortalModal
        isOpen={isPortalModalOpen}
        onClose={() => setIsPortalModalOpen(false)}
        lab={activePortalLab}
        onSuccess={() => {
          void resource.refresh();
        }}
      />
    </>
  );
}
