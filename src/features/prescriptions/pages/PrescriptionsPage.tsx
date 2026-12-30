import { App } from 'antd';
import { FileText } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { CARD_SCROLL } from '../../../components/ui/cardScrollLayout';
import { DataView } from '../../../components/ui/DataView';
import { WorkspaceHeader } from '../../../components/ui/DataViewWorkspace';
import { QuickSelect } from '../../../components/ui/QuickSelect';
import { StatStrip } from '../../../components/ui/StatStrip';
import { isDoctorRole, usePermission } from '../../../context/PermissionContext';
import { saveWithView, usePagedResource } from '../../../hooks/usePagedResource';
import { getErrorMessage } from '../../../utils/errors';
import {
  type Prescription,
  prescriptionsApi,
  type UpdatePrescriptionPayload,
} from '../api/prescriptionsApi';
import CreatePrescriptionModal from '../components/CreatePrescriptionModal';
import { PrescriptionDrawer } from '../components/PrescriptionDrawer';
import {
  prescribedOn,
  PRESCRIPTION_COLUMN_GROUPS,
  PRESCRIPTION_FACETS,
  type PrescriptionActions,
  PrescriptionCard,
  prescriptionColumns,
  PrescriptionRowActions,
  type PrescriptionSection,
  PrescriptionsNav,
} from '../components/PrescriptionListParts';
import {
  PRESCRIPTION_STATUS_LABELS,
  prescriptionStats,
  type PrescriptionStatus,
} from '../lib/prescriptionStats';
import { PrescriptionTemplatesPage } from './PrescriptionTemplatesPage';

const TITLE = 'Prescriptions & Consultations';
const SUBTITLE = 'Doctor prescriptions, patient history, adherence tracking and PDF generation.';

/** The server sends a doctor only their own prescriptions, so there is no doctor to filter by. */
const DOCTOR_FACETS = PRESCRIPTION_FACETS.filter((f) => f.id !== 'doctor');

export default function PrescriptionsPage() {
  const { message } = App.useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const { canCreate, canUpdate, roleName } = usePermission();
  const isRxUpdatable = canUpdate('PRESCRIPTIONS');

  const section: PrescriptionSection =
    searchParams.get('tab') === 'templates' ? 'templates' : 'list';
  const [status, setStatus] = useState<PrescriptionStatus | ''>('');
  const [isCreateOpen, setIsCreateOpen] = useState(searchParams.get('create') === 'true');
  const [viewing, setViewing] = useState<Prescription | null>(null);
  const [editing, setEditing] = useState<Prescription | null>(null);

  const resource = usePagedResource<Prescription>('prescriptions', 'prescriptions');

  const changeSection = (next: PrescriptionSection) => {
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      if (next === 'templates') params.set('tab', 'templates');
      else params.delete('tab');
      return params;
    });
  };

  const download = useCallback(
    async (p: Prescription) => {
      const hideLoading = message.loading('Downloading prescription PDF...', 0);
      try {
        await prescriptionsApi.downloadPdf(p.id);
      } catch (err: unknown) {
        void message.error(getErrorMessage(err, 'Failed to download prescription PDF.'));
      } finally {
        hideLoading();
      }
    },
    [message],
  );

  const actions: PrescriptionActions = {
    onOpen: setViewing,
    onDownload: (p) => {
      void download(p);
    },
    onEdit: isRxUpdatable ? setEditing : undefined,
  };
  const columns = useMemo(() => prescriptionColumns(setViewing), []);
  const nav = <PrescriptionsNav active={section} onChange={changeSection} />;
  const statusSelect = {
    label: 'Prescription status',
    allLabel: 'All statuses',
    labels: PRESCRIPTION_STATUS_LABELS,
    value: status,
    onChange: setStatus,
  };
  const loaded = resource.syncedAt !== null;
  const refreshList = () => {
    void resource.refresh();
  };
  // An edit answers with its row and the list's figures: shown in place, no reload.
  const saveUpdate = async (id: string, payload: UpdatePrescriptionPayload) => {
    const res = await saveWithView(resource, id, (view) =>
      prescriptionsApi.updateInView(id, payload, view),
    );
    return res.data.data;
  };

  return (
    <>
      {section === 'list' ? (
        <DataView<Prescription>
          moduleSlug="PRESCRIPTIONS"
          prefsKey="PRESCRIPTIONS"
          layout="workspace"
          accent="teal"
          title={TITLE}
          subtitle={SUBTITLE}
          icon={FileText}
          noun="prescription"
          nounPlural="prescriptions"
          resource={resource}
          summary={
            <>
              {nav}
              {resource.error && !loaded ? null : (
                <StatStrip
                  label="Prescriptions summary"
                  items={prescriptionStats(resource.server, status, setStatus)}
                  loading={!loaded}
                />
              )}
              <QuickSelect placement="phone" {...statusSelect} />
            </>
          }
          searchPlaceholder="Search patient, phone, doctor, diagnosis, medicine…"
          facets={isDoctorRole(roleName) ? DOCTOR_FACETS : PRESCRIPTION_FACETS}
          dateOf={prescribedOn}
          dateLabel="Prescribed"
          activeTab={status}
          onTabChange={() => setStatus('')}
          scope={status}
          toolbarExtra={<QuickSelect placement="toolbar" {...statusSelect} />}
          columnGroups={PRESCRIPTION_COLUMN_GROUPS}
          columns={columns}
          onRowClick={setViewing}
          activeId={viewing?.id ?? null}
          rowActions={(p) => <PrescriptionRowActions prescription={p} actions={actions} />}
          createLabel="Create Prescription"
          onCreate={() => setIsCreateOpen(true)}
          canCreate={canCreate('PRESCRIPTIONS')}
          enableDesktopCardView
          desktopViewModePlacement="header"
          renderMobileCard={(p) => (
            <PrescriptionCard key={p.id} prescription={p} actions={actions} />
          )}
          emptyTitle="No prescriptions yet"
          emptyHint="Prescriptions that doctors write, or that you create here, appear in this list."
        />
      ) : (
        <div className={`ui-page ui-page--workspace ui-theme-teal ${CARD_SCROLL.page}`}>
          <div className={`flex min-w-0 flex-col overflow-hidden ${CARD_SCROLL.panel}`}>
            <WorkspaceHeader
              title={TITLE}
              subtitle={SUBTITLE}
              icon={FileText}
              count={null}
              syncedLabel=""
              actions={null}
            />
            {nav}
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              <PrescriptionTemplatesPage />
            </div>
          </div>
        </div>
      )}

      <CreatePrescriptionModal
        open={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSuccess={refreshList}
      />
      {editing && (
        <CreatePrescriptionModal
          open
          editingPrescription={editing}
          saveUpdate={saveUpdate}
          onClose={() => setEditing(null)}
          onSuccess={() => setEditing(null)}
        />
      )}
      {viewing && (
        <PrescriptionDrawer
          key={viewing.id}
          prescription={viewing}
          onClose={() => setViewing(null)}
          onEdit={
            isRxUpdatable
              ? (p) => {
                  // The form opens in place of the details.
                  setViewing(null);
                  setEditing(p);
                }
              : undefined
          }
        />
      )}
    </>
  );
}
