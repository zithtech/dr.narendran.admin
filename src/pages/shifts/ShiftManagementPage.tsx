import './shifts.css';

import { CalendarDays, Clock, History, Users } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Alert } from '../../components/ui/primitives';
import { usePermission } from '../../context/PermissionContext';
import { useResource } from '../../hooks/useResource';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import AssignShiftDrawer, { type AssignPreset } from './AssignShiftDrawer';
import CalendarTab from './CalendarTab';
import HistoryTab from './HistoryTab';
import PeopleTab from './PeopleTab';
import ShiftsTab from './ShiftsTab';
import type { DirectoryUser, Shift, ShiftMeta } from './shiftTypes';
import { type ModuleTab, ShiftTabs } from './shiftUi';

type Tab = 'shifts' | 'people' | 'calendar' | 'history';

export default function ShiftManagementPage() {
  const { canView, canCreate, canUpdate, canDelete } = usePermission();
  const canSeeShifts = canView('SHIFT_MANAGEMENT');
  const canSeeAssignments = canView('SHIFT_ASSIGNMENTS');
  const canAssign = canCreate('SHIFT_ASSIGNMENTS');
  // Separate permissions on the server too: editing needs update, cancelling needs delete.
  const canEditAssignments = canUpdate('SHIFT_ASSIGNMENTS');
  const canCancelAssignments = canDelete('SHIFT_ASSIGNMENTS');

  const [tab, setTab] = useState<Tab>(canSeeShifts ? 'shifts' : 'people');
  const [tabChanged, setTabChanged] = useState(false);
  const changeTab = (next: Tab) => {
    setTab(next);
    setTabChanged(true);
  };
  const [meta, setMeta] = useState<ShiftMeta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [people, setPeople] = useState<DirectoryUser[]>([]);
  const [assignOpen, setAssignOpen] = useState(false);
  const [preset, setPreset] = useState<AssignPreset | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const rawShifts = useResource<Omit<Shift, 'status'>>('shifts', 'shifts');
  const shiftsResource = useMemo(
    () => ({
      ...rawShifts,
      items: rawShifts.items.map((s) => ({
        ...s,
        status: s.is_active ? ('ACTIVE' as const) : ('INACTIVE' as const),
      })),
    }),
    [rawShifts],
  );

  const loadMeta = useCallback(async () => {
    try {
      const res = await api.get<{ data: ShiftMeta }>('shifts/meta');
      setMeta(res.data.data);
      setMetaError(null);
    } catch (err) {
      setMetaError(getErrorMessage(err, 'Could not load roles and branches.'));
    }
  }, []);

  const loadPeople = useCallback(async () => {
    if (!canSeeAssignments) return;
    try {
      const res = await api.get<{ data: { users: DirectoryUser[] } }>('shifts/users');
      setPeople(res.data.data.users);
    } catch {
      // The Assignments tab reports its own load errors.
    }
  }, [canSeeAssignments]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches when the query changes; the loading flag is part of that request.
    void loadMeta();
    void loadPeople();
  }, [loadMeta, loadPeople]);

  // The full shift list is only for the Assign drawer: after a shift changes it loads again
  // when the drawer next opens, not with every change.
  const shiftsStale = useRef(false);
  const openAssign = (p: AssignPreset | null) => {
    if (shiftsStale.current) {
      shiftsStale.current = false;
      void rawShifts.refresh();
    }
    setPreset(p);
    setAssignOpen(true);
  };

  const tabs: ModuleTab<Tab>[] = [
    ...(canSeeShifts
      ? [
          {
            value: 'shifts' as const,
            label: 'Shifts',
            icon: <Clock size={13} aria-hidden="true" />,
          },
        ]
      : []),
    ...(canSeeAssignments
      ? [
          {
            value: 'people' as const,
            label: 'Assignments',
            icon: <Users size={13} aria-hidden="true" />,
          },
          {
            value: 'calendar' as const,
            label: 'Calendar',
            icon: <CalendarDays size={13} aria-hidden="true" />,
          },
          {
            value: 'history' as const,
            label: 'History',
            icon: <History size={13} aria-hidden="true" />,
          },
        ]
      : []),
  ];

  // Same position on every tab: the first row inside the list panel.
  const tabsNode = (
    <>
      <ShiftTabs tabs={tabs} value={tab} onChange={changeTab} focusActive={tabChanged} />
      {/* On the Shifts tab the list reports the same failure itself. */}
      {metaError && !(tab === 'shifts' && rawShifts.error) && (
        <div className="border-b border-slate-100 px-2.5 py-2">
          <Alert>{metaError}</Alert>
        </div>
      )}
    </>
  );
  const shared = { tabs: tabsNode, canAssign, onAssign: openAssign };

  return (
    <>
      {tab === 'shifts' && canSeeShifts ? (
        <ShiftsTab
          {...shared}
          reloadKey={reloadKey}
          onChanged={(shiftMeta) => {
            shiftsStale.current = true;
            if (shiftMeta) setMeta(shiftMeta);
            else void loadMeta();
          }}
          meta={meta}
        />
      ) : tab === 'history' ? (
        <HistoryTab
          {...shared}
          canEdit={canEditAssignments}
          canCancel={canCancelAssignments}
          reloadKey={reloadKey}
        />
      ) : tab === 'calendar' ? (
        <CalendarTab {...shared} meta={meta} reloadKey={reloadKey} />
      ) : (
        <PeopleTab {...shared} meta={meta} reloadKey={reloadKey} />
      )}

      <AssignShiftDrawer
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        onSaved={() => {
          setAssignOpen(false);
          setReloadKey((k) => k + 1);
          void rawShifts.refresh();
        }}
        meta={meta}
        shifts={shiftsResource.items}
        people={people}
        preset={preset}
      />
    </>
  );
}
