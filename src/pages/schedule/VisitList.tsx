import { cx } from '../../components/ui/primitives';
import { splitPatientName } from '../../lib/appointmentPatient';
import { VISIT_STAGE_LABELS, VISIT_STAGES, type VisitStage, visitStage } from '../../lib/schedule';
import type { ScheduleVisit } from './visits';

const TONE: Record<VisitStage, string> = {
  scheduled: 'is-green',
  confirmed: 'is-green',
  rescheduled: 'is-amber',
  checked_in: 'is-accent',
  in_consultation: 'is-accent',
  completed: 'is-grey',
  cancelled: 'is-red',
  no_show: 'is-grey',
};

export function StagePill({ stage }: { stage: VisitStage }) {
  return (
    <span className={cx('schedule-pill', TONE[stage] ?? 'is-grey')}>
      {VISIT_STAGE_LABELS[stage] ?? stage}
    </span>
  );
}

/** The left-hand side of Today's Schedule: search, status chips and the day in order of time. */
export function VisitList({
  visits,
  shown,
  search,
  stage,
  selectedId,
  loading,
  emptyTitle,
  onSearch,
  onStage,
  onSelect,
}: {
  /** The whole day, for the counts on the chips. */
  visits: ScheduleVisit[];
  shown: ScheduleVisit[];
  search: string;
  stage: VisitStage | null;
  selectedId: string | null;
  loading: boolean;
  emptyTitle: string;
  onSearch: (text: string) => void;
  onStage: (stage: VisitStage | null) => void;
  onSelect: (id: string) => void;
}) {
  const chips = [
    { id: null, label: 'All', count: visits.length },
    ...VISIT_STAGES.map((id) => ({
      id,
      label: VISIT_STAGE_LABELS[id],
      count: visits.filter((v) => visitStage(v) === id).length,
    })).filter((c) => c.count > 0 || c.id === stage),
  ];

  return (
    <section className="schedule-card schedule-list" aria-label="Appointments of the day">
      <div className="schedule-list-tools">
        <input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Search patient, doctor, token…"
          aria-label="Search appointments"
        />
        <div className="schedule-chips" role="group" aria-label="Filter by status">
          {chips.map((c) => (
            <button
              key={c.label}
              type="button"
              className={cx('schedule-chip', c.id === stage && 'is-on')}
              aria-pressed={c.id === stage}
              onClick={() => onStage(c.id)}
            >
              {c.label} {loading ? '…' : c.count}
            </button>
          ))}
        </div>
      </div>

      {shown.length > 0 ? (
        <ul className="schedule-rows">
          {shown.map((v) => {
            const { name } = splitPatientName(v.patientName);
            return (
              <li key={v.id}>
                <button
                  type="button"
                  className={cx('schedule-row', v.id === selectedId && 'is-selected')}
                  aria-current={v.id === selectedId ? 'true' : undefined}
                  onClick={() => onSelect(v.id)}
                >
                  <span className="schedule-row-time">{v.time}</span>
                  <span className="schedule-row-who">
                    <b title={name}>{name}</b>
                    <span title={v.doctorName}>{v.doctorName}</span>
                  </span>
                  <StagePill stage={visitStage(v)} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="schedule-none">
          {loading
            ? 'Loading appointments…'
            : visits.length > 0
              ? 'No appointments match your search.'
              : emptyTitle}
        </p>
      )}

      {!loading && visits.length > 0 && (
        <p className="schedule-foot">
          Showing {shown.length} of {visits.length}{' '}
          {visits.length === 1 ? 'appointment' : 'appointments'}
        </p>
      )}
    </section>
  );
}
