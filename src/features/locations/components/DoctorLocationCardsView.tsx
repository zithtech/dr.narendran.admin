import { App } from 'antd';
import {
  ArrowLeft,
  Building2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ListFilter,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { CommonPagination } from '../../../components/ui/CommonTable';
import { ConfirmDialog } from '../../../components/ui/Modal';
import { cx, StatusDot } from '../../../components/ui/primitives';
import { SearchableSelect } from '../../../components/ui/SearchableSelect';
import { ViewModeSwitcher } from '../../../components/ui/ViewModeSwitcher';
import { usePermission } from '../../../context/PermissionContext';
import { timeAgo } from '../../../lib/format';
import { locationsApi } from '../services/locationsApi';
import type {
  DoctorLocation,
  DoctorSummaryWithLocations,
} from '../types/locations';
import { LocationModal } from './LocationModal';
import '../locations.css';

const SKELETON_ROWS = Array.from({ length: 4 }, (_, i) => i);

interface DoctorLocationCardsViewProps {
  doctorId?: string; // If in Admin mode, doctor's specific ID
  doctorProfile?: DoctorSummaryWithLocations | null;
  isDoctorRole?: boolean;
}

export const DoctorLocationCardsView: React.FC<DoctorLocationCardsViewProps> = ({
  doctorId,
  doctorProfile,
  isDoctorRole = false,
}) => {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const { canCreate, canUpdate, canDelete, canManage } = usePermission();
  const isLocCreatable = canCreate('LOCATIONS', ['DOCTORS']) || canManage('LOCATIONS', ['DOCTORS']);
  const isLocUpdatable = canUpdate('LOCATIONS', ['DOCTORS']) || canManage('LOCATIONS', ['DOCTORS']);
  const isLocDeletable = canDelete('LOCATIONS', ['DOCTORS']) || canManage('LOCATIONS', ['DOCTORS']);

  const [locations, setLocations] = useState<DoctorLocation[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Search & Filter State
  const [search, setSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [isFilterAccordionOpen, setIsFilterAccordionOpen] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(10);
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Modal & Confirm State
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingLocation, setEditingLocation] = useState<DoctorLocation | null>(null);
  const [locationToDelete, setLocationToDelete] = useState<DoctorLocation | null>(null);
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('table');

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Keyboard shortcut ⌘K / Ctrl+K to focus search (matching Patients page)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Update relative sync label periodically
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const fetchLocations = useCallback(async () => {
    try {
      setLoading(true);
      const data = await locationsApi.getLocations(doctorId);
      setLocations(data);
      setSyncedAt(Date.now());
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Failed to load locations');
      setLocations([]);
    } finally {
      setLoading(false);
    }
  }, [doctorId, message]);

  useEffect(() => {
    void fetchLocations();
  }, [fetchLocations]);

  const handleMakePrimary = async (record: DoctorLocation) => {
    if (record.is_primary) return;
    try {
      setActionLoading(`primary-${record.id}`);
      await locationsApi.setPrimaryLocation(record.id, doctorId);
      message.success(`"${record.location_name}" set as primary practice location`);
      await fetchLocations();
    } catch (err: any) {
      message.error(err?.response?.data?.error || 'Failed to update primary location');
    } finally {
      setActionLoading(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!locationToDelete) return;
    if (locationToDelete.is_primary) {
      message.error('Cannot delete primary location. Set another location as primary first.');
      setLocationToDelete(null);
      return;
    }

    try {
      setActionLoading(`delete-${locationToDelete.id}`);
      await locationsApi.deleteLocation(locationToDelete.id, doctorId);
      message.success(`Location "${locationToDelete.location_name}" deleted successfully`);
      setLocationToDelete(null);
      await fetchLocations();
    } catch (err: any) {
      message.error(
        err?.response?.data?.error ||
        'Cannot delete primary location. Set another location as primary first.',
      );
    } finally {
      setActionLoading(null);
    }
  };

  const openAddModal = () => {
    setEditingLocation(null);
    setModalOpen(true);
  };

  const openEditModal = (loc: DoctorLocation) => {
    setEditingLocation(loc);
    setModalOpen(true);
  };

  const doctorDisplayName = doctorProfile?.name
    ? doctorProfile.name.startsWith('Dr.')
      ? doctorProfile.name
      : `Dr. ${doctorProfile.name}`
    : isDoctorRole
      ? 'My Practice Locations'
      : 'Doctor Locations';

  // Filtered rows
  const filteredLocations = useMemo(() => {
    let result = locations;

    if (search.trim()) {
      const q = search.toLowerCase().trim();
      result = result.filter(
        (loc) =>
          loc.location_name?.toLowerCase().includes(q) ||
          loc.address?.toLowerCase().includes(q),
      );
    }

    if (statusFilter) {
      result = result.filter((loc) => {
        const isActive = !loc.status || loc.status.toUpperCase() === 'ACTIVE';
        return statusFilter === 'ACTIVE' ? isActive : !isActive;
      });
    }

    return result;
  }, [locations, search, statusFilter]);

  const hasActiveFilters = Boolean(search || statusFilter);

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('');
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(filteredLocations.length / limit));
  const startIdx = (page - 1) * limit;
  const endIdx = Math.min(startIdx + limit, filteredLocations.length);
  const pageRows = filteredLocations.slice(startIdx, endIdx);

  const syncedLabel = syncedAt
    ? `Last synced ${timeAgo(new Date(syncedAt).toISOString(), now)}`
    : null;

  return (
    <div className="ui-page location-management-page w-full min-w-0 max-w-full space-y-3">
      {/* ── Compact Page Header Matching Patients Page ── */}
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2.5 py-1 w-full min-w-0 max-w-full">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0 flex-[1_1_260px] max-w-full">
          {!isDoctorRole && (
            <button
              type="button"
              className="inline-flex items-center gap-1.5 h-7.5 px-3 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-2xs transition-colors cursor-pointer shrink-0"
              onClick={() => navigate('/locations')}
              title="Return to doctors listing"
            >
              <ArrowLeft size={13} />
              <span>All Doctors</span>
            </button>
          )}

          <div className="min-w-[min(100%,180px)] flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight leading-tight break-words">
                {doctorDisplayName}
              </h1>
              {doctorProfile?.specialization && (
                <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 shrink-0 whitespace-nowrap">
                  {doctorProfile.specialization}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5 font-normal leading-normal max-w-2xl break-words">
              {isDoctorRole
                ? 'Manage your clinical practice locations, consultation chambers, and primary clinic.'
                : `Managing clinical practice locations and consultation chambers for ${doctorDisplayName}.`}
            </p>
          </div>
        </div>

        {/* Right Header Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0 max-w-full justify-start sm:justify-end sm:pt-0.5">
          {syncedLabel && (
            <span className="text-[11px] text-slate-400 font-medium hidden md:inline-block mr-1 whitespace-nowrap shrink-0">
              {syncedLabel}
            </span>
          )}

          <button
            type="button"
            className="w-7.5 h-7.5 shrink-0 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center transition-colors shadow-2xs cursor-pointer"
            onClick={() => void fetchLocations()}
            disabled={loading}
            title="Refresh locations"
            aria-label="Refresh"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>

          <ViewModeSwitcher
            viewMode={viewMode}
            onViewModeChange={setViewMode}
          />

          {isLocCreatable && (
            <button
              type="button"
              className="inline-flex items-center gap-1.5 h-7.5 px-3.5 shrink-0 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
              onClick={openAddModal}
              aria-label="Add New Location"
            >
              <Plus size={13} strokeWidth={2.4} />
              <span className="hidden sm:inline">Add New Location</span>
              <span className="sm:hidden">Add Location</span>
            </button>
          )}
        </div>
      </header>

      {/* ── Main Unified Container: Filters Toolbar + Table + Pagination (Matching Patients Page Design) ── */}
      <div className="bg-white border border-slate-200/90 rounded-lg shadow-2xs overflow-hidden flex flex-col w-full min-w-0 max-w-full">
        {/* ── Filter Bar Section ── */}
        {(() => {
          const activeFilterCount = statusFilter !== '' ? 1 : 0;

          return (
            <div className="flex flex-wrap items-center gap-2 px-2.5 sm:px-3.5 py-2.5 border-b border-slate-100 bg-white w-full min-w-0 max-w-full">
              {/* Search Input with ⌘K */}
              <div className="order-1 relative flex items-center w-full sm:w-64 md:w-72 sm:min-w-[200px] max-w-full sm:max-w-xs sm:shrink-0 min-w-0">
                <Search size={13} className="absolute left-2.5 text-slate-400 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search location name, address..."
                  className="w-full h-8 pl-8 pr-7 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all shadow-2xs"
                  aria-label="Search locations"
                />
                <span className="absolute right-2 text-[10px] text-slate-400 pointer-events-none select-none font-medium hidden sm:inline">
                  ⌘K
                </span>
              </div>

              {/* Mobile Filter Accordion Toggle Button (sm:hidden, matching Pharmacy / DataView) */}
              <button
                type="button"
                onClick={() => setIsFilterAccordionOpen((prev) => !prev)}
                className={cx(
                  'order-2 sm:hidden inline-flex items-center gap-1.5 h-8 px-2 sm:px-2.5 rounded-lg border text-xs font-semibold transition-all shrink-0 cursor-pointer shadow-2xs',
                  isFilterAccordionOpen
                    ? 'border-blue-300 bg-blue-50 text-blue-700'
                    : activeFilterCount > 0
                      ? 'border-blue-200 bg-blue-50/70 text-blue-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                )}
                aria-expanded={isFilterAccordionOpen}
                aria-label="Toggle filters"
                data-testid="locations-cards-filter-accordion-toggle"
              >
                <ListFilter
                  size={13}
                  className={activeFilterCount > 0 ? 'text-blue-600' : 'text-slate-500'}
                />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-600 text-white leading-none">
                    {activeFilterCount}
                  </span>
                )}
                {isFilterAccordionOpen ? (
                  <ChevronUp size={13} className="text-slate-500" />
                ) : (
                  <ChevronDown size={13} className="text-slate-500" />
                )}
              </button>

              {/* Status Filter Dropdown & Reset */}
              <div
                className={cx(
                  'order-4 sm:order-3 w-full sm:contents min-w-0',
                  isFilterAccordionOpen
                    ? 'flex flex-col items-stretch gap-2 pt-2 sm:pt-0 border-t border-slate-100 sm:border-0'
                    : 'hidden sm:contents',
                )}
                data-testid="locations-cards-filter-content"
              >
                <div className="shrink-0 w-full sm:w-auto sm:min-w-[125px] max-w-full min-w-0">
                  <SearchableSelect
                    size="sm"
                    variant="default"
                    aria-label="Status"
                    value={statusFilter}
                    onChange={(val) => {
                      setStatusFilter(val);
                      setPage(1);
                    }}
                    placeholder="All Status"
                    searchable={false}
                    options={[
                      { value: '', label: 'All Status' },
                      { value: 'ACTIVE', label: 'Active only' },
                      { value: 'INACTIVE', label: 'Inactive only' },
                    ]}
                  />
                </div>

                {/* Reset Filters Button */}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer shrink-0 w-full sm:w-auto"
                    title="Reset all filters"
                  >
                    <span>Reset</span>
                    <X size={12} className="text-slate-500" />
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {/* ── Cards View Section ── */}
        {viewMode === 'cards' && (
          <div className="p-3 sm:p-4 bg-slate-50/50 min-h-[260px] border-b border-slate-200 w-full min-w-0 max-w-full">
            {loading && locations.length === 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 w-full min-w-0">
                {SKELETON_ROWS.map((i) => (
                  <div
                    key={i}
                    className="animate-pulse bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3 w-full min-w-0"
                  >
                    <div className="flex items-center justify-between">
                      <div className="h-4 bg-slate-100 rounded w-32" />
                      <div className="h-4 bg-slate-100 rounded w-16" />
                    </div>
                    <div className="h-3.5 bg-slate-50 rounded w-full" />
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                      <div className="h-5 bg-slate-100 rounded w-20" />
                      <div className="h-5 bg-slate-100 rounded w-16" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredLocations.length === 0 ? (
              <div className="py-12 text-center bg-white rounded-xl border border-slate-200 shadow-2xs">
                <div className="flex flex-col items-center justify-center gap-2 text-slate-400">
                  <div className="p-2.5 rounded-full bg-slate-50 text-slate-400">
                    {hasActiveFilters ? <SearchX size={22} /> : <Building2 size={22} />}
                  </div>
                  <strong className="text-xs font-semibold text-slate-700">
                    {hasActiveFilters ? 'No matching locations found' : 'No locations added yet'}
                  </strong>
                  <span className="text-[11px] text-slate-500 max-w-sm">
                    {hasActiveFilters
                      ? 'Try adjusting your search criteria or clearing filters.'
                      : "This doctor doesn't have any registered practice locations yet."}
                  </span>
                  <div className="mt-1.5">
                    {hasActiveFilters ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 h-7 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        onClick={resetFilters}
                      >
                        Clear filters
                      </button>
                    ) : isLocCreatable ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 h-7 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer shadow-2xs"
                        onClick={openAddModal}
                      >
                        <Plus size={13} /> Add First Location
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 w-full min-w-0">
                {pageRows.map((loc) => {
                  const isCurrentPrimary = Boolean(loc.is_primary);
                  const isActive = !loc.status || loc.status.toUpperCase() === 'ACTIVE';

                  return (
                    <div
                      key={loc.id}
                      className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3.5 flex flex-col justify-between hover:border-slate-300 transition-all gap-3 w-full min-w-0"
                    >
                      {/* Location Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-slate-900 text-sm">
                              {loc.location_name}
                            </span>
                            {isCurrentPrimary && (
                              <span className="inline-flex items-center gap-1 rounded bg-amber-50 border border-amber-200/80 px-2 py-0.5 text-[10.5px] font-bold text-amber-800 whitespace-nowrap">
                                <Star size={10} className="fill-amber-500 text-amber-500" />
                                Primary
                              </span>
                            )}
                          </div>
                        </div>
                        <StatusDot active={isActive} label={isActive ? 'Active' : 'Inactive'} />
                      </div>

                      {/* Location Address & Map Link */}
                      <div className="flex flex-col gap-1.5 text-xs">
                        {loc.address ? (
                          <div className="flex items-start gap-1 text-[11px] text-slate-600">
                            <MapPin size={12} className="text-slate-400 shrink-0 mt-0.5" />
                            <span className="line-clamp-2">{loc.address}</span>
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-400 italic">
                            No street address specified
                          </div>
                        )}

                        {loc.map_link && (
                          <div className="mt-0.5">
                            <a
                              href={loc.map_link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 font-medium"
                            >
                              <span>View on Map</span>
                              <ExternalLink size={12} />
                            </a>
                          </div>
                        )}
                      </div>

                      {/* Location Actions */}
                      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                        <div>
                          {isLocUpdatable && !isCurrentPrimary && (
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 h-6 px-2 rounded-md border border-amber-200 bg-amber-50 text-[11px] font-semibold text-amber-800 hover:bg-amber-100/80 transition-colors shadow-2xs cursor-pointer"
                              onClick={() => void handleMakePrimary(loc)}
                              disabled={actionLoading === `primary-${loc.id}`}
                              title="Set as primary practice location"
                            >
                              <Star size={11} />
                              <span>Make Primary</span>
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          {isLocUpdatable && (
                            <button
                              type="button"
                              className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer border border-slate-200/60"
                              onClick={() => openEditModal(loc)}
                              title="Edit practice location"
                              aria-label="Edit Location"
                            >
                              <Pencil size={13} />
                            </button>
                          )}
                          {isLocDeletable && (
                            <button
                              type="button"
                              className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed border border-slate-200/60"
                              onClick={() => {
                                if (isCurrentPrimary) {
                                  message.warning(
                                    'Cannot delete the primary location. Please assign another primary location first.',
                                  );
                                  return;
                                }
                                setLocationToDelete(loc);
                              }}
                              disabled={isCurrentPrimary}
                              title={
                                isCurrentPrimary
                                  ? 'Cannot delete primary location'
                                  : 'Delete practice location'
                              }
                              aria-label="Delete Location"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Table Section ── */}
        {viewMode === 'table' && (
          <div
            className="location-table-scroll w-full min-w-0 max-w-full overflow-x-auto overscroll-x-contain min-h-[260px]"
            data-testid="locations-cards-table-scroll"
          >
            <table className="w-full text-left border-collapse" style={{ minWidth: 620 }}>
              <thead>
                <tr className="border-b border-slate-200/90 bg-[#f8fafc] text-[11px] font-semibold text-slate-600">
                  <th className="px-3.5 py-2 whitespace-nowrap">Location / Clinic</th>
                  <th className="px-3.5 py-2 whitespace-nowrap">Map Link</th>
                  <th className="px-3.5 py-2 text-center whitespace-nowrap">Status</th>
                  <th className="sticky top-0 right-0 z-30 bg-[#f8fafc] px-3.5 py-2 text-right whitespace-nowrap font-semibold shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)]">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs text-slate-600">
                {loading && locations.length === 0 ? (
                  SKELETON_ROWS.map((i) => (
                    <tr key={i} className="animate-pulse">
                      <td className="px-3.5 py-2">
                        <div className="h-4 bg-slate-100 rounded w-44 mb-1" />
                        <div className="h-3 bg-slate-50 rounded w-64" />
                      </td>
                      <td className="px-3.5 py-2">
                        <div className="h-3.5 bg-slate-100 rounded w-20" />
                      </td>
                      <td className="px-3.5 py-2 text-center">
                        <div className="h-4 bg-slate-100 rounded w-14 mx-auto" />
                      </td>
                      <td className="sticky right-0 z-10 bg-white px-3.5 py-2 text-right shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)]">
                        <div className="h-6 bg-slate-100 rounded w-32 ml-auto" />
                      </td>
                    </tr>
                  ))
                ) : filteredLocations.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-12 text-center">
                      <div className="flex flex-col items-center justify-center gap-2 text-slate-400">
                        <div className="p-2.5 rounded-full bg-slate-50 text-slate-400">
                          {hasActiveFilters ? <SearchX size={22} /> : <Building2 size={22} />}
                        </div>
                        <strong className="text-xs font-semibold text-slate-700">
                          {hasActiveFilters
                            ? 'No matching practice locations found'
                            : 'No practice locations registered yet'}
                        </strong>
                        <span className="text-[11px] text-slate-500 max-w-sm">
                          {hasActiveFilters
                            ? 'Try adjusting your search criteria or clearing filters.'
                            : isDoctorRole
                              ? "You haven't added any practice locations yet. Add your primary consultation chamber to get started."
                              : "This doctor doesn't have any registered practice locations yet."}
                        </span>
                        <div className="mt-1.5">
                          {hasActiveFilters ? (
                            <button
                              type="button"
                              className="inline-flex items-center gap-1.5 h-7 px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              onClick={resetFilters}
                            >
                              Clear filters
                            </button>
                          ) : isLocCreatable ? (
                            <button
                              type="button"
                              className="inline-flex items-center gap-1.5 h-7 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer shadow-2xs"
                              onClick={openAddModal}
                            >
                              <Plus size={13} /> Add First Location
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  pageRows.map((loc) => {
                    const isCurrentPrimary = Boolean(loc.is_primary);
                    const isActive = !loc.status || loc.status.toUpperCase() === 'ACTIVE';

                    return (
                      <tr key={loc.id} className="group hover:bg-slate-50/70 transition-colors">
                        {/* Location & Address */}
                        <td className="px-3.5 py-2">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900 text-sm">
                              {loc.location_name}
                            </span>
                            {isCurrentPrimary && (
                              <span className="inline-flex items-center gap-1 rounded bg-amber-50 border border-amber-200/80 px-2 py-0.5 text-[10.5px] font-bold text-amber-800 whitespace-nowrap">
                                <Star size={10} className="fill-amber-500 text-amber-500" />
                                Primary Practice Location
                              </span>
                            )}
                          </div>
                          {loc.address ? (
                            <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-0.5 max-w-xl truncate">
                              <MapPin size={11} className="text-slate-400 shrink-0" />
                              <span className="truncate">{loc.address}</span>
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-400 italic mt-0.5">
                              No street address specified
                            </div>
                          )}
                        </td>

                        {/* Map Link */}
                        <td className="px-3.5 py-2 whitespace-nowrap">
                          {loc.map_link ? (
                            <a
                              href={loc.map_link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 font-medium"
                            >
                              <span>View on Map</span>
                              <ExternalLink size={12} />
                            </a>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        {/* Status */}
                        <td className="px-3.5 py-2 text-center whitespace-nowrap">
                          <StatusDot active={isActive} label={isActive ? 'Active' : 'Inactive'} />
                        </td>

                        {/* Actions */}
                        <td className="sticky right-0 z-10 bg-white group-hover:bg-slate-50 px-3.5 py-2 text-right whitespace-nowrap shadow-[-4px_0_6px_-2px_rgba(0,0,0,0.05)] transition-colors">
                          <div className="flex items-center justify-end gap-1.5">
                            {isLocUpdatable && !isCurrentPrimary && (
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 h-6 px-2 rounded-md border border-amber-200 bg-amber-50 text-[11px] font-semibold text-amber-800 hover:bg-amber-100/80 transition-colors shadow-2xs cursor-pointer"
                                onClick={() => void handleMakePrimary(loc)}
                                disabled={actionLoading === `primary-${loc.id}`}
                                title="Set as primary practice location"
                              >
                                <Star size={11} />
                                <span>Make Primary</span>
                              </button>
                            )}

                            {isLocUpdatable && (
                              <button
                                type="button"
                                className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                                onClick={() => openEditModal(loc)}
                                title="Edit practice location"
                                aria-label="Edit Location"
                              >
                                <Pencil size={13} />
                              </button>
                            )}

                            {isLocDeletable && (
                              <button
                                type="button"
                                className={cx(
                                  'p-1 rounded-md transition-colors',
                                  isCurrentPrimary
                                    ? 'text-slate-300 cursor-not-allowed opacity-50'
                                    : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer',
                                )}
                                onClick={() => {
                                  if (isCurrentPrimary) {
                                    message.error(
                                      'Cannot delete primary location. Set another location as primary first.',
                                    );
                                    return;
                                  }
                                  setLocationToDelete(loc);
                                }}
                                disabled={isCurrentPrimary}
                                title={
                                  isCurrentPrimary
                                    ? 'Cannot delete primary location'
                                    : 'Delete practice location'
                                }
                                aria-label="Delete Location"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* ── Footer / Pagination (Matching SupportCenterPage & CommonTable) ── */}
        <CommonPagination
          total={filteredLocations.length}
          startIdx={filteredLocations.length === 0 ? 0 : startIdx + 1}
          endIdx={endIdx}
          nounPlural="locations"
          page={page}
          pageCount={totalPages}
          perPage={limit}
          onPageChange={(p) => setPage(p)}
          onPerPageChange={(n) => {
            setLimit(n);
            setPage(1);
          }}
        />
      </div>

      {/* Add / Edit Location Drawer */}
      <LocationModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={() => void fetchLocations()}
        editingLocation={editingLocation}
        doctorId={doctorId}
        doctorName={doctorDisplayName}
      />

      {/* Confirm Deletion Dialog */}
      <ConfirmDialog
        open={Boolean(locationToDelete)}
        title="Delete Practice Location"
        message={
          locationToDelete ? (
            <p>
              Are you sure you want to delete practice location{' '}
              <strong>"{locationToDelete.location_name}"</strong>? This will remove the clinic from
              the doctor's available appointment locations.
            </p>
          ) : null
        }
        confirmLabel="Delete Location"
        onConfirm={handleConfirmDelete}
        onClose={() => setLocationToDelete(null)}
      />
    </div>
  );
};
