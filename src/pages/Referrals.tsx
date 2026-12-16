import { App } from 'antd';
import { UserCheck } from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  AddressCell,
  ChangeCell,
  lastChangeOf,
  NetworkCard,
  NetworkNameCell,
} from '../components/NetworkListParts';
import { PatientContactCell } from '../components/PatientListParts';
import ReferralModal, { type Referral } from '../components/ReferralModal';
import { type Column, DataView, type Facet } from '../components/ui/DataView';
import { addedFacet, genderFacet, statusFacet } from '../components/ui/facets';
import { StatusDot } from '../components/ui/primitives';
import { activeStatus, addressRow } from '../components/ui/ProfileDrawer';
import { StatStrip } from '../components/ui/StatStrip';
import { usePermission } from '../context/PermissionContext';
import { useResource } from '../hooks/useResource';
import { addressLines } from '../lib/address';
import { formatDate, formatExportDate, titleCase } from '../lib/format';
import api from '../utils/api';
import { referralStats } from './networkStats';

const FACETS: Facet<Referral>[] = [
  { ...statusFacet<Referral>(), quick: true },
  {
    id: 'occupation',
    label: 'Occupation',
    allLabel: 'All occupations',
    quick: true,
    value: (r) => r.occupation?.trim(),
  },
  genderFacet<Referral>(),
  {
    id: 'city',
    label: 'City',
    allLabel: 'All cities',
    value: (r) => r.city?.trim(),
  },
  addedFacet<Referral>(),
];

const COLUMN_GROUPS = [
  {
    id: 'details',
    label: 'Partner details',
    description: 'Who the partner is and how to reach them.',
  },
  {
    id: 'record',
    label: 'Status & changes',
    description: 'Whether they are active, and recent changes.',
  },
];

const occupationOf = (r: Referral) => [r.occupation?.trim()].find(Boolean) ?? 'Healthcare Partner';
const genderOf = (r: Referral) => (r.gender?.trim() ? titleCase(r.gender.trim()) : 'Not given');

export default function Referrals() {
  const resource = useResource<Referral>('referrals', 'referrals');
  const stats = useMemo(
    () => referralStats(resource.items, new Date(resource.syncedAt ?? 0)),
    [resource.items, resource.syncedAt],
  );
  const { message } = App.useApp();
  const { canCreate, canUpdate, canDelete } = usePermission();

  const isCreatable = canCreate('REFERRALS');
  const isUpdatable = canUpdate('REFERRALS');
  const isDeletable = canDelete('REFERRALS');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingReferral, setEditingReferral] = useState<Referral | null>(null);

  const openEditor = (r: Referral | null) => {
    if (r ? !isUpdatable : !isCreatable) return;
    setEditingReferral(r);
    setIsModalOpen(true);
  };

  /**
   * DataView asks for confirmation ("Delete referral?") before calling this,
   * and guards against repeated clicks while the request runs. Resolves with
   * nothing so DataView shows its own "Referral deleted" message; an API error
   * rejects so DataView shows it instead.
   */
  const deleteReferral = async (r: Referral): Promise<void> => {
    await api.delete(`referrals/${r.id}`);
  };

  const columns: Column<Referral>[] = [
    {
      id: 'name',
      header: 'Referral partner',
      group: 'details',
      hideable: false,
      sort: (r) => r.name.toLowerCase(),
      exportAs: [
        { header: 'Partner Name', value: (r) => r.name },
        { header: 'Occupation', value: (r) => r.occupation },
      ],
      cell: (r) => (
        <NetworkNameCell
          name={r.name}
          sub={occupationOf(r)}
          avatarSrc={r.profile_image_url}
          onOpen={isUpdatable ? () => openEditor(r) : undefined}
        />
      ),
    },
    {
      id: 'contact',
      header: 'Contact',
      group: 'details',
      sort: (r) => [r.phone, r.email].find(Boolean) ?? '',
      exportAs: [
        { header: 'Phone Number', value: (r) => r.phone },
        { header: 'Email', value: (r) => r.email },
      ],
      cell: (r) => <PatientContactCell phone={r.phone} email={r.email} />,
    },
    {
      id: 'gender',
      header: 'Gender',
      group: 'details',
      hideBelow: 'lg',
      sort: (r) => r.gender ?? '',
      cell: (r) => (r.gender?.trim() ? genderOf(r) : <span className="ui-muted">Not given</span>),
    },
    {
      id: 'address',
      header: 'Location',
      group: 'details',
      sort: (r) => (r.city ?? '').toLowerCase(),
      exportValue: (r) => addressLines(r).full,
      cell: (r) => <AddressCell place={r} />,
      viewAs: (r) => [addressRow(r)],
    },
    {
      id: 'status',
      header: 'Status',
      group: 'record',
      sort: (r) => r.status,
      exportValue: (r) => (r.status === 'ACTIVE' ? 'Active' : 'Inactive'),
      cell: (r) => <StatusDot active={r.status === 'ACTIVE'} />,
    },
    {
      id: 'added',
      header: 'Added on',
      group: 'record',
      hideBelow: '2xl',
      sort: (r) => new Date(r.created_at).getTime(),
      exportValue: (r) => formatExportDate(r.created_at),
      cell: (r) => formatDate(r.created_at),
    },
    {
      id: 'activity',
      header: 'Last activity',
      group: 'record',
      hideBelow: '2xl',
      sort: (r) => new Date(lastChangeOf(r)).getTime(),
      exportValue: (r) =>
        `Referral ${lastChangeOf(r) === r.created_at ? 'added' : 'updated'} ${formatExportDate(lastChangeOf(r), true)}`,
      cell: (r) => <ChangeCell record={r} noun="Referral" />,
    },
  ];

  return (
    <>
      <DataView
        moduleSlug="REFERRALS"
        layout="workspace"
        accent="teal"
        columnGroups={COLUMN_GROUPS}
        summary={
          // Nothing to count when the list itself failed to load; the table shows the error.
          resource.error && !resource.syncedAt ? null : (
            <StatStrip label="Referral summary" items={stats} loading={!resource.syncedAt} />
          )
        }
        fallbackSlugs={['HOSPITALS', 'DOCTORS']}
        title="Referrals"
        subtitle="Manage patient referrals, partner doctors, and clinical network directory."
        icon={UserCheck}
        noun="referral"
        nounPlural="referrals"
        resource={resource}
        searchPlaceholder="Search name, phone, city…"
        searchFields={(r) => [
          r.name,
          r.phone,
          r.email,
          r.occupation,
          r.city,
          r.state,
          r.pincode,
          r.gender,
        ]}
        facets={FACETS}
        dateOf={(r) => r.created_at}
        columns={columns}
        createLabel="Add Referral"
        onCreate={() => openEditor(null)}
        onEdit={openEditor}
        {...(isDeletable ? { onDelete: deleteReferral } : {})}
        nameOf={(r) => r.name}
        viewProfile={(r) => ({
          name: r.name,
          sub: occupationOf(r),
          avatarSrc: r.profile_image_url,
          status: activeStatus(r.status === 'ACTIVE'),
        })}
        minTableWidth={760}
        enableDesktopCardView
        desktopViewModePlacement="header"
        renderMobileCard={(r, helpers) => (
          <NetworkCard
            key={r.id}
            testId={`referral-card-${r.id}`}
            record={r}
            noun="Referral"
            avatarSrc={r.profile_image_url}
            sub={occupationOf(r)}
            details={[
              { label: 'Gender', value: genderOf(r) },
              { label: 'Added on', value: formatDate(r.created_at) },
            ]}
            phone={r.phone}
            email={r.email}
            helpers={helpers}
            onOpen={isUpdatable ? () => openEditor(r) : undefined}
          />
        )}
      />

      <ReferralModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        referral={editingReferral}
        onSave={() => {
          setIsModalOpen(false);
          void message.success(
            editingReferral ? 'Referral updated successfully' : 'Referral registered successfully',
          );
          void resource.refresh();
        }}
      />
    </>
  );
}
