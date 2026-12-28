import {
  ArrowLeftRight,
  ArrowRight,
  BedDouble,
  Building2,
  Check,
  CircleCheck,
  ClipboardList,
  Hotel,
  LayoutGrid,
  type LucideIcon,
  MapPin,
  Network,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Outlet } from 'react-router';

import { FormDrawerTitle } from '../../components/ui/FormDrawerParts';
import { HeartbeatLoader } from '../../components/ui/HeartbeatLoader';
import { Modal } from '../../components/ui/Modal';
import { Alert, cx } from '../../components/ui/primitives';
import type { WardBranch, WardHospital } from './types';
import { useOptions } from './useOptions';

/**
 * The hospital and branch the whole Admission module works in (Ward, Room, Bed and
 * Bed Booking). Chosen once, remembered in this browser for this user, and changed
 * from the bar above each list. The server still checks every request: this only
 * saves picking the same hospital and branch on every page and form.
 */
export interface AdmissionLocation {
  hospitalId: string;
  hospitalName: string;
  branchId: string;
  branchName: string;
  branchCode: string | null;
  /** The login works in this one branch only, so it cannot be changed. */
  locked: boolean;
  /** The branch was made inactive: only its present patients can be handled. */
  inactive: boolean;
}

interface LocationState {
  location: AdmissionLocation;
  choose: (branch: WardBranch) => void;
}

const LocationContext = createContext<LocationState | null>(null);

/** The Admission hospital and branch; null outside the Admission pages. */
export function useAdmissionLocation(): AdmissionLocation | null {
  return useContext(LocationContext)?.location ?? null;
}

/** Under the locked Hospital field of the Admission forms. */
export const ADMISSION_LOCATION_HINT =
  'Set for the Admission module. Change it from the bar above the list.';

/** Adds the chosen branch to a list URL: `wards` → `wards?branch_id=…`. */
export function inBranch(endpoint: string, location: AdmissionLocation | null): string {
  if (!location) return endpoint;
  return `${endpoint}${endpoint.includes('?') ? '&' : '?'}branch_id=${location.branchId}`;
}

/** Each user of this browser keeps their own choice. */
export const admissionLocationKey = () =>
  `admissionLocation:${localStorage.getItem('adminUserId') ?? 'me'}`;

function readStored(): string {
  try {
    return localStorage.getItem(admissionLocationKey()) ?? '';
  } catch {
    return '';
  }
}

/** These lists also offer inactive branches that still have admitted patients. */
const WITH_PATIENTS = 'with_open_admissions=true';

const isInactive = (b: WardBranch) => Boolean(b.status) && b.status !== 'ACTIVE';

const toLocation = (b: WardBranch, locked: boolean): AdmissionLocation => ({
  hospitalId: b.hospital_id,
  hospitalName: b.hospital_name ?? 'Unknown hospital',
  branchId: b.id,
  branchName: b.name,
  branchCode: b.branch_code,
  locked,
  inactive: isInactive(b),
});

/**
 * Hospital → branch, as in the Ward and Room forms: every active hospital, then the
 * active branches of the one chosen, loaded again whenever the hospital changes. Unlike
 * those forms, it also lists inactive ones that still have admitted patients.
 */
function useChoice(initial: AdmissionLocation | null) {
  const [chosen, setChosen] = useState({
    hospital: initial?.hospitalId ?? '',
    branch: initial?.branchId ?? '',
  });
  const hospitals = useOptions<WardHospital>(`rooms/hospitals?${WITH_PATIENTS}`);
  const hospitalOptions = hospitals.items.map((h) => ({
    value: h.id,
    label: h.name,
    sublabel: h.hospital_code ?? undefined,
  }));
  const hospitalId =
    chosen.hospital || (hospitalOptions.length === 1 ? hospitalOptions[0]!.value : '');
  const branches = useOptions<WardBranch>(
    hospitalId ? `rooms/branches?hospital_id=${hospitalId}&${WITH_PATIENTS}` : null,
  );
  const branchOptions = branches.items.map((b) => ({
    value: b.id,
    label: b.name,
    sublabel: isInactive(b)
      ? 'Inactive, still has admitted patients'
      : (b.branch_code ?? undefined),
  }));
  const branchId = chosen.branch || (branchOptions.length === 1 ? branchOptions[0]!.value : '');
  return {
    hospitals,
    hospitalOptions,
    hospitalId,
    branches,
    branchOptions,
    branchId,
    /** The chosen branch, once the hospital's branches have loaded. */
    branch: branches.items.find((b) => b.id === branchId),
    error: hospitals.error || branches.error,
    setHospital: (hospital: string) => setChosen({ hospital, branch: '' }),
    setBranch: (branch: string) => setChosen((c) => ({ ...c, branch })),
  };
}

interface PickOption {
  value: string;
  label: string;
  sublabel?: string | undefined;
}

/** One step of the picker: a searchable list of cards, one of them chosen. */
function PickList({
  step,
  title,
  icon: Icon,
  options,
  value,
  onChange,
  loading,
  emptyText,
  waitingText,
}: {
  step: number;
  title: string;
  icon: LucideIcon;
  options: PickOption[];
  value: string;
  onChange: (value: string) => void;
  loading: boolean;
  emptyText: string;
  /** Shown instead of the list until the step before it is done. */
  waitingText?: string | undefined;
}) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q
    ? options.filter((o) => `${o.label} ${o.sublabel ?? ''}`.toLowerCase().includes(q))
    : options;
  const note = (text: string) => (
    <p className="rounded-lg border border-dashed border-slate-200 bg-white/70 px-3 py-6 text-center text-sm text-slate-500">
      {text}
    </p>
  );

  let body: ReactNode;
  if (waitingText) body = note(waitingText);
  else if (loading) {
    body = [0, 1, 2].map((i) => (
      <div key={i} className="h-14 animate-pulse rounded-lg bg-white/80" aria-hidden="true" />
    ));
  } else if (options.length === 0) body = note(emptyText);
  else if (shown.length === 0) body = note(`No ${title.toLowerCase()} matches “${query.trim()}”.`);
  else {
    body = shown.map((o) => {
      const selected = o.value === value;
      return (
        <button
          key={o.value}
          type="button"
          aria-pressed={selected}
          onClick={() => onChange(o.value)}
          className={cx(
            'flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition',
            'focus-visible:ring-2 focus-visible:ring-teal-700/40 focus-visible:outline-none',
            selected
              ? 'border-teal-700 bg-white shadow-sm ring-2 ring-teal-700/15'
              : 'border-slate-200/70 bg-white/80 hover:border-teal-200 hover:bg-white',
          )}
        >
          <span
            className={cx(
              'grid h-9 w-9 shrink-0 place-items-center rounded-lg transition',
              selected ? 'bg-teal-700 text-white' : 'bg-teal-50 text-teal-700',
            )}
          >
            <Icon size={17} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-slate-800">{o.label}</span>
            {o.sublabel && (
              <span className="block truncate text-xs text-slate-500">{o.sublabel}</span>
            )}
          </span>
          <span
            className={cx(
              'grid h-5 w-5 shrink-0 place-items-center rounded-full border transition',
              selected ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 bg-white',
            )}
            aria-hidden="true"
          >
            {selected && <Check size={12} strokeWidth={3} />}
          </span>
        </button>
      );
    });
  }

  return (
    <section
      className="flex min-h-0 min-w-0 flex-col rounded-xl border border-slate-200 bg-slate-50/70 p-3"
      aria-label={title}
    >
      <header className="mb-2.5 flex shrink-0 items-center gap-2">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-teal-700 text-[11px] font-bold text-white">
          {step}
        </span>
        <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
        {!waitingText && !loading && options.length > 0 && (
          <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200">
            {options.length}
          </span>
        )}
      </header>
      {!waitingText && options.length > 6 && (
        <div className="relative mb-2 shrink-0">
          <Search
            size={15}
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${title.toLowerCase()}…`}
            aria-label={`Search ${title.toLowerCase()}`}
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-8 text-sm outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/20"
          />
        </div>
      )}
      <div className="-mx-1 min-h-0 flex-1 space-y-1.5 overflow-y-auto px-1 py-0.5">{body}</div>
    </section>
  );
}

function LocationPicker({
  choice,
  stacked = false,
}: {
  choice: ReturnType<typeof useChoice>;
  /** One list above the other, for the narrow drawer. */
  stacked?: boolean;
}) {
  return (
    <>
      {choice.error && (
        <div className="mb-3">
          <Alert>{choice.error}</Alert>
        </div>
      )}
      <div
        className={cx(
          'grid gap-3',
          stacked
            ? '[&>section]:max-h-[calc((100dvh-21rem)/2)] [&>section]:min-h-44'
            : 'min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] md:grid-cols-2 md:grid-rows-[minmax(0,1fr)]',
        )}
      >
        <PickList
          step={1}
          title="Hospital"
          icon={Building2}
          options={choice.hospitalOptions}
          value={choice.hospitalId}
          onChange={choice.setHospital}
          loading={choice.hospitals.loading}
          emptyText="No active hospitals."
        />
        <PickList
          step={2}
          title="Branch"
          icon={Network}
          options={choice.branchOptions}
          value={choice.branchId}
          onChange={choice.setBranch}
          loading={choice.branches.loading}
          emptyText="This hospital has no active branch yet."
          waitingText={choice.hospitalId ? undefined : 'Choose a hospital to see its branches.'}
        />
      </div>
    </>
  );
}

/** "City Hospital › North" once both are chosen; otherwise what to do next. */
function ChoiceSummary({ choice }: { choice: ReturnType<typeof useChoice> }) {
  const hospital = choice.hospitalOptions.find((h) => h.value === choice.hospitalId)?.label;
  if (!choice.branch) {
    return (
      <span className="text-sm text-slate-500">
        {choice.hospitalId ? 'Now choose a branch.' : 'Choose a hospital, then a branch.'}
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-2 text-sm text-slate-700" aria-live="polite">
      <CircleCheck size={17} className="shrink-0 text-teal-700" aria-hidden="true" />
      <span className="truncate">
        <span className="font-semibold">{hospital ?? choice.branch.hospital_name}</span>
        <span className="mx-1.5 text-slate-400">›</span>
        <span className="font-semibold">{choice.branch.name}</span>
      </span>
    </span>
  );
}

const APPLIES_TO: [LucideIcon, string][] = [
  [LayoutGrid, 'Wards'],
  [Hotel, 'Rooms'],
  [BedDouble, 'Beds'],
  [ClipboardList, 'Bed bookings'],
];

/** Shown in place of the Admission pages until a hospital and branch are chosen. */
function LocationGate({
  previous,
  onChoose,
}: {
  previous: string;
  onChoose: (branch: WardBranch) => void;
}) {
  const choice = useChoice(null);
  return (
    <div className="ui-page ui-theme-teal ui-admission-location">
      <section
        className="mx-auto mt-2 flex max-h-[calc(100dvh-9rem)] min-h-[26rem] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
        aria-labelledby="admission-location-title"
      >
        <div className="relative shrink-0 overflow-hidden bg-linear-to-r from-teal-800 to-teal-700 px-5 py-4 text-white">
          <span
            className="absolute -top-14 -right-8 h-36 w-36 rounded-full bg-white/10"
            aria-hidden="true"
          />
          <div className="relative flex items-start gap-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25">
              <MapPin size={20} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="admission-location-title" className="text-base font-semibold">
                Choose your hospital and branch
              </h2>
              <p className="mt-0.5 text-sm text-teal-50">
                Choose once: every Admission page opens in it. Change it any time from the bar above
                the list.
              </p>
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Applies to">
                {APPLIES_TO.map(([Icon, name]) => (
                  <li
                    key={name}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium ring-1 ring-white/20"
                  >
                    <Icon size={13} aria-hidden="true" />
                    {name}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          {previous && (
            <Alert>
              The branch you worked in before is no longer available. Please choose another.
            </Alert>
          )}
          <LocationPicker choice={choice} />
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          <ChoiceSummary choice={choice} />
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            disabled={!choice.branch}
            onClick={() => {
              if (choice.branch) onChoose(choice.branch);
            }}
          >
            Continue
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        </footer>
      </section>
    </div>
  );
}

function LocationStatus({
  busy = false,
  text,
  onRetry,
}: {
  busy?: boolean;
  text: string;
  onRetry?: () => void;
}) {
  return (
    <div className={busy ? 'ui-page ui-theme-teal ui-busy-host is-busy' : 'ui-page ui-theme-teal'}>
      {busy ? (
        <HeartbeatLoader active label={text} />
      ) : (
        <div className="mx-auto mt-6 w-full max-w-xl space-y-3">
          <Alert>{text}</Alert>
          {onRetry && (
            <button type="button" className="ui-btn ui-btn-neutral" onClick={onRetry}>
              <RefreshCw size={14} aria-hidden="true" />
              Try again
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Holds the Admission hospital and branch for the pages inside it. */
export function AdmissionLocationProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0);
  // Every branch this login may work in, each with its hospital.
  const branches = useOptions<WardBranch>(`rooms/branches?${WITH_PATIENTS}`, version);
  const [stored, setStored] = useState(readStored);

  // A change made in another tab applies here too.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === admissionLocationKey()) setStored(e.newValue ?? '');
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // The branch just picked, in case it was added after the list above was loaded.
  const [picked, setPicked] = useState<WardBranch | null>(null);
  const choose = useCallback((branch: WardBranch) => {
    setPicked(branch);
    setStored(branch.id);
    try {
      localStorage.setItem(admissionLocationKey(), branch.id);
    } catch {
      // Not saved (private mode): it still applies until the page is reloaded.
    }
  }, []);

  const items = branches.items;
  // A login with one branch works there; otherwise the saved branch, if still available.
  const only = items.length === 1 ? items[0] : undefined;
  const current =
    only ?? items.find((b) => b.id === stored) ?? (picked?.id === stored ? picked : undefined);
  const value = useMemo(
    () => (current ? { location: toLocation(current, Boolean(only)), choose } : null),
    [current, only, choose],
  );

  if (branches.loading) {
    return <LocationStatus busy text="Loading your hospitals and branches…" />;
  }
  if (branches.error) {
    return <LocationStatus text={branches.error} onRetry={() => setVersion((v) => v + 1)} />;
  }
  if (items.length === 0) {
    return (
      <LocationStatus text="There is no active branch you can work in. Ask an administrator to add one or give you access to one." />
    );
  }
  if (!value) return <LocationGate previous={stored} onChoose={choose} />;
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

/** The route element around the four Admission pages. */
export default function AdmissionLayout() {
  return (
    <AdmissionLocationProvider>
      <Outlet />
    </AdmissionLocationProvider>
  );
}

function ChangeLocation({ state, onClose }: { state: LocationState; onClose: () => void }) {
  const choice = useChoice(state.location);
  const { location } = state;
  const unchanged = choice.branch?.id === location.branchId;
  return (
    <Modal
      open
      onClose={onClose}
      variant="drawer"
      size="md"
      className="ui-form-drawer ui-theme-teal ui-admission-location"
      title={
        <FormDrawerTitle
          icon={<ArrowLeftRight size={19} />}
          title="Change hospital and branch"
          subtitle="Wards, rooms, beds and bed bookings will show the branch you choose, and new ones are added to it."
        />
      }
    >
      <div className="ui-modal-body space-y-4">
        <div className="flex items-center gap-3 rounded-xl border border-teal-100 bg-teal-50/70 px-3.5 py-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-teal-700 shadow-sm">
            <MapPin size={17} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold tracking-wide text-teal-700 uppercase">
              Currently working in
            </div>
            <div className="truncate text-sm font-semibold text-slate-800">
              {location.hospitalName} <span className="text-slate-400">›</span>{' '}
              {location.branchName}
            </div>
          </div>
          <span className="rounded-full bg-teal-700 px-2 py-0.5 text-[11px] font-semibold text-white">
            Current
          </span>
        </div>
        <LocationPicker choice={choice} stacked />
      </div>
      <div className="ui-modal-foot">
        <ChoiceSummary choice={choice} />
        <div className="ui-form-foot-actions">
          <button type="button" className="ui-btn ui-btn-subtle" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="ui-btn ui-btn-primary"
            disabled={!choice.branch || unchanged}
            onClick={() => {
              if (choice.branch) state.choose(choice.branch);
              onClose();
            }}
          >
            <Check size={15} aria-hidden="true" />
            Apply
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** The hospital and branch the Admission pages show, above each list. */
export function AdmissionLocationBar() {
  const state = useContext(LocationContext);
  const [changing, setChanging] = useState(false);
  if (!state) return null;
  const { location } = state;
  return (
    <div
      className="ui-admission-location flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-teal-100 bg-teal-50/70 px-3.5 py-2.5"
      role="region"
      aria-label="Admission location"
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-teal-700 text-white shadow-sm">
        <MapPin size={17} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-semibold tracking-wide text-teal-700 uppercase">
          Working in
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="truncate text-sm font-semibold text-slate-800"
            data-testid="admission-location"
          >
            {location.hospitalName} <span className="text-slate-400">›</span> {location.branchName}
          </span>
          {location.branchCode && (
            <span className="shrink-0 rounded-md bg-white px-1.5 py-0.5 text-[11px] font-medium text-teal-700 ring-1 ring-teal-100">
              {location.branchCode}
            </span>
          )}
        </div>
        {location.inactive && (
          <p className="mt-0.5 text-xs font-medium text-amber-700">
            This branch is inactive. You can move or discharge its patients, but not admit new ones.
          </p>
        )}
      </div>
      {location.locked ? (
        <span className="text-xs text-slate-500">Your account works in this branch only.</span>
      ) : (
        <button type="button" className="ui-btn ui-btn-neutral" onClick={() => setChanging(true)}>
          <ArrowLeftRight size={14} aria-hidden="true" />
          Change
        </button>
      )}
      {changing && <ChangeLocation state={state} onClose={() => setChanging(false)} />}
    </div>
  );
}
