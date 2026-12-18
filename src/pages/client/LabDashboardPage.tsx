import { App } from 'antd';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FlaskConical,
  IndianRupee,
  ListChecks,
  Mail,
  MapPin,
  Phone,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';

import { Modal } from '../../components/ui/Modal';
import { headerButtonClass, PageHeader } from '../../components/ui/PageHeader';
import { Badge, cx, StatusDot } from '../../components/ui/primitives';
import { type StatItem, StatStrip } from '../../components/ui/StatStrip';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';

interface DashboardData {
  lab: {
    id: string;
    name: string;
    phone?: string | null;
    email?: string | null;
    address_line_1?: string | null;
    address_line_2?: string | null;
    city?: string | null;
    state?: string | null;
    pincode?: string | null;
    status: string;
    start_time?: string | null;
    end_time?: string | null;
    map_link?: string | null;
    contact_visibility?: boolean;
  };
  profileCompletion: number;
  checklist: { label: string; completed: boolean }[];
  totalServices: number;
  recentServices: {
    id: string;
    name: string;
    description?: string | null;
    price: number | string;
    status: string;
    created_at: string;
  }[];
}

/** Minutes after midnight for "09:00", "09:00:00" or "9:00 AM"; null when the text is not a time. */
function toMinutes(time: string | null | undefined): number | null {
  const match = /^\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?\s*$/.exec(time ?? '');
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** Opening hours per day, or null when either time is missing or unreadable. */
function hoursPerDay(
  start: string | null | undefined,
  end: string | null | undefined,
): number | null {
  const from = toMinutes(start);
  const to = toMinutes(end);
  if (from === null || to === null || from === to) return null;
  const span = to > from ? to - from : to + 24 * 60 - from;
  return Math.round((span / 60) * 10) / 10;
}

/** Panel shell used by the Web App dashboard: white card, icon tile, title, link on the right. */
function Panel({
  icon: Icon,
  title,
  subtitle,
  actions,
  footer,
  className,
  children,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  actions?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cx(
        'flex flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-2xs',
        className,
      )}
    >
      <div>
        <div className="flex flex-col gap-2.5 border-b border-slate-100 pb-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
                <Icon size={15} />
              </div>
              <h2 className="text-sm font-bold tracking-tight text-slate-900">{title}</h2>
            </div>
            <p className="mt-0.5 text-[11.5px] text-slate-500">{subtitle}</p>
          </div>
          {actions && (
            <div className="flex shrink-0 items-center gap-2 self-start sm:self-auto">
              {actions}
            </div>
          )}
        </div>
        {children}
      </div>
      {footer && (
        <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-500">
          {footer}
        </div>
      )}
    </section>
  );
}

const panelLinkClass =
  'flex cursor-pointer items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700';

export default function LabDashboardPage() {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewingRecentService, setViewingRecentService] = useState<
    DashboardData['recentServices'][0] | null
  >(null);

  useEffect(() => {
    let active = true;
    const fetchDashboard = async () => {
      try {
        const response = await api.get<DashboardData>('lab-portal/dashboard');
        if (active) {
          setData(response.data);
        }
      } catch (err: unknown) {
        if (active) {
          void message.error(getErrorMessage(err, 'Failed to load dashboard data.'));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void fetchDashboard();
    return () => {
      active = false;
    };
  }, [message]);

  const lab = data?.lab;
  const profileCompletion = data?.profileCompletion ?? 0;
  const checklist = data?.checklist ?? [];
  const completedSteps = checklist.filter((c) => c.completed).length;
  const totalServices = data?.totalServices ?? 0;
  const recentServices = data?.recentServices ?? [];
  const shownServices = recentServices.slice(0, 5);
  const activeRecent = recentServices.filter((s) => s.status === 'ACTIVE').length;
  const isVisible = lab?.contact_visibility !== undefined ? Boolean(lab.contact_visibility) : true;
  const hasSchedule = Boolean(lab?.start_time && lab?.end_time);

  const addressFormatted = [
    lab?.address_line_1,
    lab?.address_line_2,
    lab?.city,
    lab?.state,
    lab?.pincode ? `PIN: ${lab.pincode}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  const goToServices = () => {
    void navigate('/client/services');
  };
  const goToProfile = () => {
    void navigate('/client/profile');
  };
  const goToReports = () => {
    void navigate('/client/reports');
  };

  const stats: StatItem[] = [
    {
      id: 'tests',
      label: 'Diagnostic tests',
      value: totalServices,
      note: 'Investigations in your catalog',
      icon: FlaskConical,
      onSelect: goToServices,
    },
    {
      id: 'active',
      label: 'Active tests',
      value: activeRecent,
      note:
        recentServices.length > 0
          ? `Of the ${recentServices.length} most recently added`
          : 'No tests added yet',
      icon: CheckCircle2,
      onSelect: goToServices,
    },
    {
      id: 'profile',
      label: 'Profile completion',
      value: profileCompletion,
      format: (v) => `${v}%`,
      note: profileCompletion >= 80 ? 'Optimal' : 'Incomplete',
      icon: ShieldCheck,
      tone: profileCompletion < 100 ? 'attention' : 'accent',
      onSelect: goToProfile,
    },
    {
      id: 'checklist',
      label: 'Verification steps',
      value: completedSteps,
      format: (v) => `${v} / ${checklist.length}`,
      note:
        completedSteps < checklist.length
          ? `${checklist.length - completedSteps} still to complete`
          : 'All steps verified',
      icon: ListChecks,
      tone: completedSteps < checklist.length ? 'attention' : 'accent',
      onSelect: goToProfile,
    },
    {
      id: 'hours',
      label: 'Operating hours',
      value: hoursPerDay(lab?.start_time, lab?.end_time),
      format: (v) => `${v} h / day`,
      note: hasSchedule ? `${lab?.start_time} – ${lab?.end_time}` : 'Schedule not set',
      icon: Clock,
      tone: hasSchedule ? 'accent' : 'attention',
      onSelect: goToProfile,
    },
    {
      id: 'visibility',
      label: 'Directory visibility',
      value: isVisible ? 1 : 0,
      format: (v) => (v ? 'Public' : 'Hidden'),
      note: isVisible ? 'Referral directory visible' : 'Direct referrals only',
      icon: isVisible ? Eye : EyeOff,
      tone: isVisible ? 'accent' : 'attention',
      onSelect: goToProfile,
    },
  ];

  return (
    <div className="ui-page ui-dashboard-page ui-theme-teal no-scrollbar space-y-3 pb-8">
      <PageHeader
        overline="Diagnostic Partner · Verified Facility"
        title={`Welcome back, ${lab?.name ?? 'Diagnostic Laboratory'}`}
        subtitle="Hospital Diagnostic Partner Portal · Manage prescribed lab test reports, directory presence, and test investigations."
        icon={FlaskConical}
        meta={lab ? <StatusDot active={lab.status === 'ACTIVE'} /> : undefined}
        actions={
          <button type="button" onClick={goToProfile} className={headerButtonClass.secondary}>
            <Building2 size={13} />
            <span>Edit Profile</span>
          </button>
        }
        primaryAction={
          <button type="button" onClick={goToReports} className={headerButtonClass.primary}>
            <FileCheck2 size={13} />
            <span>Doctor Prescribed Tests</span>
            <ArrowRight size={11} />
          </button>
        }
      />

      {/* Key figures, then the catalog list: one card, as on the Web App list pages. */}
      <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-2xs">
        <StatStrip label="Lab summary" items={stats} loading={loading} />

        <div className="p-3.5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
                  <FlaskConical size={15} />
                </div>
                <h2 className="text-sm font-bold tracking-tight text-slate-900">
                  Diagnostic Services &amp; Rates
                </h2>
              </div>
              <p className="mt-0.5 text-[11.5px] text-slate-500">
                Investigation directory &amp; standard charges
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2 self-start sm:self-auto">
              <button type="button" onClick={goToServices} className={panelLinkClass}>
                View all ({totalServices})
              </button>
              <button
                type="button"
                onClick={goToServices}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700"
              >
                <Plus size={12} />
                <span>Add Test</span>
              </button>
            </div>
          </div>

          {loading ? (
            <div className="flex min-h-[160px] items-center justify-center">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            </div>
          ) : recentServices.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600">
                <FlaskConical size={20} />
              </div>
              <p className="text-xs font-bold text-slate-700">No diagnostic tests listed yet</p>
              <p className="mt-0.5 max-w-sm text-[11px] text-slate-400">
                Add standard clinical tests and charges to help doctors prescribe investigations
                correctly.
              </p>
              <button
                type="button"
                onClick={goToServices}
                className="mt-3 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700"
              >
                <Plus size={12} />
                <span>Add First Test</span>
              </button>
            </div>
          ) : (
            <div className="mt-2.5 overflow-x-auto rounded-xl border border-slate-100">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[10.5px] font-semibold tracking-wider text-slate-500 uppercase">
                    <th className="px-2.5 py-1.5">Investigation Name</th>
                    <th className="px-2.5 py-1.5 text-right">Standard Price</th>
                    <th className="px-2.5 py-1.5">Status</th>
                    <th className="px-2.5 py-1.5 text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shownServices.map((service) => (
                    <tr key={service.id} className="transition-colors hover:bg-slate-50/70">
                      <td className="px-2.5 py-1.5">
                        <div className="font-semibold text-slate-800">{service.name}</div>
                        {service.description && (
                          <div className="max-w-xs truncate text-[10px] text-slate-400">
                            {service.description}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-semibold whitespace-nowrap text-slate-800 tabular-nums">
                        {Number(service.price) > 0
                          ? `₹${Number(service.price).toFixed(2)}`
                          : 'Standard'}
                      </td>
                      <td className="px-2.5 py-1.5 whitespace-nowrap">
                        <StatusDot active={service.status === 'ACTIVE'} label={service.status} />
                      </td>
                      <td className="px-2.5 py-1.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <button
                            type="button"
                            onClick={() => setViewingRecentService(service)}
                            className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-slate-500 transition-colors hover:text-blue-600"
                            title="View Investigation Details"
                            aria-label="View Investigation Details"
                          >
                            <Eye size={11} />
                            <span>View</span>
                          </button>
                          <button type="button" onClick={goToServices} className={panelLinkClass}>
                            Edit Rate
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-500">
            <span>
              Showing {shownServices.length} of {totalServices} investigations
            </span>
            <button
              type="button"
              onClick={goToServices}
              className="cursor-pointer font-semibold text-blue-600 hover:text-blue-700"
            >
              Manage Test Catalog →
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12">
        {/* Facility overview */}
        <Panel
          className="lg:col-span-7"
          icon={Building2}
          title="Facility Overview"
          subtitle="Clinical registration & directory card"
          actions={
            <button type="button" onClick={goToProfile} className={panelLinkClass}>
              <span>Edit Profile</span>
              <ArrowRight size={11} />
            </button>
          }
          footer={
            <>
              <span className="inline-flex items-center gap-1">
                <ShieldCheck size={12} className="text-blue-600" />
                <span>Verified Facility Profile</span>
              </span>
              <button
                type="button"
                onClick={goToProfile}
                className="cursor-pointer font-semibold text-blue-600 hover:text-blue-700"
              >
                Update Profile Details →
              </button>
            </>
          }
        >
          <div className="grid grid-cols-1 gap-2 pt-2.5 text-xs sm:grid-cols-2">
            {/* Phone */}
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500">
                <Phone size={13} />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                  Contact Phone
                </div>
                {lab?.phone ? (
                  <a
                    href={`tel:${lab.phone}`}
                    className="text-xs font-semibold text-slate-800 hover:text-blue-600"
                  >
                    {lab.phone}
                  </a>
                ) : (
                  <span className="text-xs text-slate-400 italic">Not set</span>
                )}
              </div>
            </div>

            {/* Email */}
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500">
                <Mail size={13} />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                  Facility Email
                </div>
                {lab?.email ? (
                  <a
                    href={`mailto:${lab.email}`}
                    className="block max-w-[220px] truncate text-xs font-semibold text-slate-800 hover:text-blue-600"
                  >
                    {lab.email}
                  </a>
                ) : (
                  <span className="text-xs text-slate-400 italic">Not set</span>
                )}
              </div>
            </div>

            {/* Address */}
            <div className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-2 sm:col-span-2">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500">
                <MapPin size={13} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="mb-0.5 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                  Physical Location
                </div>
                <p className="text-xs leading-relaxed font-medium text-slate-800">
                  {addressFormatted || (
                    <span className="font-normal text-slate-400 italic">
                      No physical address provided
                    </span>
                  )}
                </p>
                {lab?.map_link && (
                  <a
                    href={lab.map_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                  >
                    <span>Open in Google Maps</span>
                    <ExternalLink size={11} />
                  </a>
                )}
              </div>
            </div>
          </div>
        </Panel>

        <div className="flex flex-col gap-2.5 lg:col-span-5">
          {/* Verification checklist */}
          <Panel
            icon={ListChecks}
            title="Verification Steps"
            subtitle={`${completedSteps} / ${checklist.length} Complete`}
          >
            <div className="grid grid-cols-2 gap-1.5 pt-2.5">
              {checklist.map((item, idx) => (
                <div key={idx} className="flex items-center gap-1.5 text-[10.5px] text-slate-600">
                  {item.completed ? (
                    <CheckCircle2 size={12} className="shrink-0 text-emerald-600" />
                  ) : (
                    <Clock size={12} className="shrink-0 text-amber-500" />
                  )}
                  <span
                    className={item.completed ? 'font-medium text-slate-800' : 'text-slate-500'}
                  >
                    {item.label}
                  </span>
                </div>
              ))}
            </div>
          </Panel>

          {/* Quick actions (the Web App dashboard's action list) */}
          <Panel
            icon={ArrowRight}
            title="Quick Actions"
            subtitle="Jump to your most used lab tools"
          >
            <div className="space-y-1.5 pt-2.5">
              {[
                {
                  label: 'Doctor Prescribed Lab Tests & Uploads',
                  hint: 'Look up patients, review prescribed investigations, and upload medical test records.',
                  icon: FileCheck2,
                  onClick: goToReports,
                },
                {
                  label: 'Add Diagnostic Test / Investigation',
                  hint: 'Configure clinical investigations, standard test rates, and turnaround times in your catalog.',
                  icon: Plus,
                  onClick: goToServices,
                },
              ].map((act) => (
                <button
                  key={act.label}
                  type="button"
                  onClick={act.onClick}
                  className="group flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-100 bg-white p-2 text-left text-xs font-semibold text-slate-700 transition-all hover:border-slate-200 hover:bg-slate-50/80"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <act.icon size={13} className="shrink-0 text-blue-600" />
                    <span className="min-w-0">
                      <span className="block truncate">{act.label}</span>
                      <span className="block truncate text-[11px] font-normal text-slate-500">
                        {act.hint}
                      </span>
                    </span>
                  </span>
                  <ArrowRight
                    size={12}
                    className="shrink-0 text-slate-400 transition-all group-hover:translate-x-0.5 group-hover:text-blue-700"
                  />
                </button>
              ))}
            </div>
          </Panel>
        </div>
      </div>

      {/* ── View Investigation Details Drawer ── */}
      <Modal
        variant="drawer"
        size="xl"
        open={Boolean(viewingRecentService)}
        onClose={() => setViewingRecentService(null)}
        title={
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-600">
              <FlaskConical size={16} />
            </div>
            <div>
              <div className="text-sm leading-snug font-semibold text-slate-900">
                {viewingRecentService?.name ?? 'Investigation Details'}
              </div>
              <div className="text-[11px] font-normal text-slate-500">
                Laboratory catalog service details
              </div>
            </div>
          </div>
        }
      >
        {viewingRecentService && (
          <div className="space-y-4 overflow-y-auto p-5 text-xs sm:p-6">
            {/* Header Status & Price Banner */}
            <div className="flex items-center justify-between rounded-lg border border-slate-200/90 bg-slate-50 p-3.5">
              <div>
                <span className="block text-[11px] font-medium text-slate-500">Catalog Price</span>
                <span className="flex items-center text-lg font-bold text-slate-900">
                  <IndianRupee size={15} className="mr-0.5 text-slate-500" />
                  {Number(viewingRecentService.price) > 0
                    ? Number(viewingRecentService.price).toFixed(2)
                    : 'Standard'}
                </span>
              </div>
              <Badge tone={viewingRecentService.status === 'ACTIVE' ? 'green' : 'neutral'}>
                <span
                  className={cx(
                    'mr-1 inline-block h-1.5 w-1.5 rounded-full',
                    viewingRecentService.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-slate-400',
                  )}
                />
                <span>
                  {viewingRecentService.status === 'ACTIVE' ? 'Active in Catalog' : 'Inactive'}
                </span>
              </Badge>
            </div>

            {/* Service Information Grid */}
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-100 bg-white p-3">
              <div>
                <span className="mb-0.5 block text-[11px] font-medium text-slate-400">
                  Investigation Name
                </span>
                <span className="font-semibold text-slate-800">{viewingRecentService.name}</span>
              </div>
              <div>
                <span className="mb-0.5 block text-[11px] font-medium text-slate-400">
                  Investigation ID
                </span>
                <span className="font-mono text-[11px] text-slate-600">
                  {viewingRecentService.id}
                </span>
              </div>
            </div>

            {/* Description */}
            <div className="rounded-lg border border-slate-100 bg-white p-3">
              <span className="mb-1 block text-[11px] font-medium text-slate-400">Description</span>
              <p className="leading-relaxed text-slate-700">
                {viewingRecentService.description ?? (
                  <span className="text-slate-400 italic">
                    No description provided for this diagnostic service.
                  </span>
                )}
              </p>
            </div>

            {/* Created Timestamp */}
            {viewingRecentService.created_at && (
              <div className="px-1 text-[11px] text-slate-400">
                Added on{' '}
                {new Date(viewingRecentService.created_at).toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
              </div>
            )}

            {/* Footer Actions */}
            <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setViewingRecentService(null)}
                className="h-8 cursor-pointer rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewingRecentService(null);
                  void navigate('/client/services');
                }}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700"
              >
                <span>Manage in Catalog</span>
                <ArrowRight size={12} />
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
