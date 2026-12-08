import type { Column } from '../../components/ui/DataView';
import { ONBOARDING_STATUS_LABEL, OnboardingEmailStatusCell } from './OnboardingEmailStatusCell';
import { OnboardingSendEmailCell } from './OnboardingSendEmailCell';
import type { OnboardingStatusState } from './useOnboardingEmailStatus';

const SORT_ORDER = { FAILED: 0, NO_EMAIL: 1, SENDING: 2, PENDING: 3, NOT_SENT: 4, SENT: 5 } as const;

/** The "Onboarding Email Status" column shared by the Patients, Doctors and User Accounts tables. */
export function onboardingEmailColumn<T extends { id: string }>(status: OnboardingStatusState): Column<T> {
  return {
    id: 'onboarding_email',
    header: 'Onboarding Email Status',
    hideBelow: 'lg',
    sort: (item) => {
      const s = status.statusOf(item.id)?.status;
      return s ? SORT_ORDER[s] : 6;
    },
    exportValue: (item) => {
      const s = status.statusOf(item.id)?.status;
      return s ? ONBOARDING_STATUS_LABEL[s] : '';
    },
    cell: (item) => <OnboardingEmailStatusCell item={status.statusOf(item.id)} loaded={status.loaded} />,
  };
}

/**
 * The separate "Send Email" column. Pages include it only for users with
 * update permission on the table's module (the backend checks it again).
 */
export function onboardingSendEmailColumn<T extends { id: string }>(
  status: OnboardingStatusState,
  { nameOf }: { nameOf: (item: T) => string },
): Column<T> {
  return {
    id: 'onboarding_send_email',
    header: 'Send Email',
    hideBelow: 'lg',
    export: false,
    cell: (item) => (
      <OnboardingSendEmailCell
        item={status.statusOf(item.id)}
        loaded={status.loaded}
        onSend={() => status.send(item.id)}
        rowLabel={nameOf(item)}
      />
    ),
  };
}

/** Both onboarding columns, with Send Email only when the viewer may send. */
export function onboardingEmailColumns<T extends { id: string }>(
  status: OnboardingStatusState,
  { canSend, nameOf }: { canSend: boolean; nameOf: (item: T) => string },
): Column<T>[] {
  return canSend
    ? [onboardingEmailColumn<T>(status), onboardingSendEmailColumn<T>(status, { nameOf })]
    : [onboardingEmailColumn<T>(status)];
}
