import {
  CalendarDays,
  Edit3,
  Eye,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { message, Popconfirm, Select, Table, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useCallback, useEffect, useState } from 'react';

import {
  type ExistingPatientListingItem,
  existingPatientsApi,
} from '../api/existingPatientsApi';
import { AddExistingPatientDrawer } from '../components/AddExistingPatientDrawer';
import { ExistingPatientDrawer } from '../components/ExistingPatientDrawer';
import { CommonPagination, PrimaryAvatarCell } from '../components/ui/CommonTable';
import { Badge, StatusDot } from '../components/ui/primitives';
import {
  formatDate,
  formatPatientAge,
  formatPatientDisplayName,
  titleCase,
} from '../lib/format';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function ExistingPatientsPage() {
  const [loading, setLoading] = useState(false);
  const [patients, setPatients] = useState<ExistingPatientListingItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  // Filters
  const [search, setSearch] = useState('');
  const [genderFilter, setGenderFilter] = useState<string>('ALL');
  const [bloodGroupFilter, setBloodGroupFilter] = useState<string>('ALL');

  // Drawers
  const [isAddDrawerOpen, setIsAddDrawerOpen] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [drawerMode, setDrawerMode] = useState<'view' | 'edit'>('view');
  const [drawerTab, setDrawerTab] = useState<'basic' | 'visits'>('basic');
  const [autoOpenAddVisit, setAutoOpenAddVisit] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const fetchPatients = useCallback(async () => {
    setLoading(true);
    try {
      const res = await existingPatientsApi.list({
        search: search.trim() || undefined,
        gender: genderFilter !== 'ALL' ? genderFilter : undefined,
        blood_group: bloodGroupFilter !== 'ALL' ? bloodGroupFilter : undefined,
        page,
        limit,
      });
      setPatients(res.items || []);
      setTotal(res.total || 0);
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Failed to fetch existing patients');
    } finally {
      setLoading(false);
    }
  }, [search, genderFilter, bloodGroupFilter, page, limit]);

  useEffect(() => {
    void fetchPatients();
  }, [fetchPatients]);

  const handleOpenDrawer = (
    patientId: string,
    mode: 'view' | 'edit' = 'view',
    tab: 'basic' | 'visits' = 'basic',
    autoOpenVisit = false,
  ) => {
    setSelectedPatientId(patientId);
    setDrawerMode(mode);
    setDrawerTab(tab);
    setAutoOpenAddVisit(autoOpenVisit);
    setIsDrawerOpen(true);
  };

  const handleDeletePatient = async (patientId: string) => {
    try {
      await existingPatientsApi.delete(patientId);
      message.success('Patient record deleted successfully');
      void fetchPatients();
    } catch (err: any) {
      console.error('Delete patient error:', err);
      message.error(err?.response?.data?.error || 'Failed to delete patient record');
    }
  };

  const handleResetFilters = () => {
    setSearch('');
    setGenderFilter('ALL');
    setBloodGroupFilter('ALL');
    setPage(1);
  };

  const columns: ColumnsType<ExistingPatientListingItem> = [
    {
      title: 'Patient',
      key: 'name',
      render: (_: any, record) => (
        <PrimaryAvatarCell
          name={formatPatientDisplayName(record.name, record.patient_id)}
          sub={record.phone || record.email || <span className="text-slate-400 italic">No contact info</span>}
          onOpen={() => handleOpenDrawer(record.id, 'view', 'basic', false)}
        />
      ),
    },
    {
      title: 'Age & gender',
      key: 'profile',
      width: 170,
      render: (_: any, record) => {
        const ageDisplay = formatPatientAge(record.date_of_birth);
        return (
          <div>
            <div style={{ fontWeight: 500, color: 'var(--ui-text)' }}>
              {ageDisplay}
              {record.gender && (
                <span style={{ color: 'var(--ui-muted)', fontWeight: 400 }}>
                  {' '}· {titleCase(record.gender)}
                </span>
              )}
            </div>
            <div className="ui-cell-sub">
              {record.date_of_birth ? `Born ${formatDate(record.date_of_birth)}` : 'DOB not set'}
            </div>
          </div>
        );
      },
    },
    {
      title: 'Blood',
      dataIndex: 'blood_group',
      key: 'blood_group',
      width: 90,
      render: (bg: string | null) =>
        bg ? (
          <Badge tone="red">{bg}</Badge>
        ) : (
          <span className="ui-muted">—</span>
        ),
    },
    {
      title: 'Previous visits',
      dataIndex: 'total_previous_visits',
      key: 'total_previous_visits',
      width: 150,
      render: (count: any) => {
        const num = Number(count) || 0;
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
            {num} {num === 1 ? 'Visit' : 'Visits'}
          </span>
        );
      },
    },
    {
      title: 'Last visit date',
      dataIndex: 'last_visit_date',
      key: 'last_visit_date',
      width: 160,
      render: (dateStr: string | null) => {
        if (!dateStr) return <span className="ui-muted text-xs italic">No visits yet</span>;
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
            <CalendarDays size={13} className="text-slate-400 shrink-0" />
            <span>{dayjs(dateStr).format('D MMM YYYY')}</span>
          </span>
        );
      },
    },
    {
      title: 'Status',
      key: 'status',
      width: 110,
      render: () => <StatusDot active={true} />,
    },
    {
      title: 'Actions',
      key: 'actions',
      align: 'right',
      width: 110,
      render: (_: any, record) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Tooltip title="View Patient Details">
            <button
              type="button"
              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                handleOpenDrawer(record.id, 'view', 'basic', false);
              }}
            >
              <Eye size={14} />
            </button>
          </Tooltip>
          <Tooltip title="Edit Patient Details">
            <button
              type="button"
              className="p-1.5 rounded-lg text-slate-500 hover:text-amber-700 hover:bg-amber-50 transition-colors cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                handleOpenDrawer(record.id, 'edit', 'basic', false);
              }}
            >
              <Edit3 size={14} />
            </button>
          </Tooltip>
          <Popconfirm
            title="Delete Patient Record?"
            description={`Are you sure you want to permanently delete patient ${record.name}?`}
            onConfirm={(e) => {
              e?.stopPropagation();
              void handleDeletePatient(record.id);
            }}
            onCancel={(e) => e?.stopPropagation()}
            okText="Delete"
            okButtonProps={{ danger: true }}
          >
            <Tooltip title="Delete Patient">
              <button
                type="button"
                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                onClick={(e) => e.stopPropagation()}
              >
                <Trash2 size={14} />
              </button>
            </Tooltip>
          </Popconfirm>
        </div>
      ),
    },
  ];

  return (
    <div className="ui-page space-y-3">
      {/* ── 1. Page Header (Matching Reference Patients UI) ── */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 py-1">
        <div className="flex flex-col min-w-0 flex-1">
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight leading-tight">
            Existing Patients
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 font-normal leading-normal">
            Maintain existing hospital patients&apos; previous visits, medical history, and documents.
          </p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap w-full sm:w-auto justify-start sm:justify-end">
          <button
            type="button"
            onClick={() => void fetchPatients()}
            className="inline-flex items-center justify-center w-8 h-8 sm:w-7.5 sm:h-7.5 shrink-0 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
            title="Refresh"
            aria-label="Refresh"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin text-blue-600' : ''} />
          </button>

          <button
            type="button"
            onClick={() => setIsAddDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 h-8 sm:h-7.5 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
          >
            <Plus size={13} strokeWidth={2.4} />
            <span>Add Existing Patient</span>
          </button>
        </div>
      </header>

      {/* ── 2. Main Container: Filter Bar + Table (Matching Patients DataView styling) ── */}
      <div className="bg-white border border-slate-200/90 rounded-lg shadow-2xs overflow-hidden flex flex-col">
        {/* Filter Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 px-4 py-2.5 border-b border-slate-100 bg-white">
          {/* Search Box */}
          <div className="relative flex items-center flex-1 max-w-sm">
            <Search size={13} className="absolute left-2.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, phone, doctor…"
              className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all shadow-2xs"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Gender Filter */}
            <Select
              value={genderFilter}
              onChange={(val) => {
                setGenderFilter(val);
                setPage(1);
              }}
              style={{ width: 130 }}
              size="middle"
              options={[
                { label: 'All genders', value: 'ALL' },
                { label: 'Male', value: 'MALE' },
                { label: 'Female', value: 'FEMALE' },
                { label: 'Other', value: 'OTHER' },
              ]}
            />

            {/* Blood Group Filter */}
            <Select
              value={bloodGroupFilter}
              onChange={(val) => {
                setBloodGroupFilter(val);
                setPage(1);
              }}
              style={{ width: 155 }}
              size="middle"
              options={[
                { label: 'All blood groups', value: 'ALL' },
                ...BLOOD_GROUPS.map((g) => ({ label: g, value: g })),
              ]}
            />

            {/* Reset Filters */}
            <button
              type="button"
              onClick={handleResetFilters}
              disabled={!search && genderFilter === 'ALL' && bloodGroupFilter === 'ALL'}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ml-auto"
            >
              <RotateCcw size={12} className="text-slate-400" />
              <span>Reset Filters</span>
            </button>
          </div>
        </div>

        {/* Patient Listing Table */}
        <Table
          columns={columns}
          dataSource={patients}
          rowKey="id"
          loading={loading}
          size="middle"
          scroll={{ x: 960 }}
          onRow={(record) => ({
            onClick: () => handleOpenDrawer(record.id, 'view', 'basic', false),
            style: { cursor: 'pointer' },
          })}
          pagination={false}
        />

        {/* ── Footer / Pagination (Exact Match with Doctor Page & CommonPagination) ── */}
        <CommonPagination
          total={total}
          startIdx={total === 0 ? 0 : (page - 1) * limit + 1}
          endIdx={Math.min(page * limit, total)}
          nounPlural="existing patients"
          page={page}
          pageCount={Math.max(1, Math.ceil(total / limit))}
          perPage={limit}
          onPageChange={(p) => setPage(p)}
          onPerPageChange={(n) => {
            setLimit(n);
            setPage(1);
          }}
        />
      </div>

      {/* ── 4. Add Existing Patient Drawer ── */}
      <AddExistingPatientDrawer
        open={isAddDrawerOpen}
        onClose={() => setIsAddDrawerOpen(false)}
        onSuccess={() => void fetchPatients()}
      />

      {/* ── 5. Patient Profile & Previous Visits Drawer ── */}
      <ExistingPatientDrawer
        patientId={selectedPatientId}
        open={isDrawerOpen}
        mode={drawerMode}
        initialTab={drawerTab}
        autoOpenAddVisit={autoOpenAddVisit}
        onClose={() => setIsDrawerOpen(false)}
        onRefreshList={() => void fetchPatients()}
      />
    </div>
  );
}
