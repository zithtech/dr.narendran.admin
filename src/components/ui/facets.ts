import { monthKey, monthLabel, titleCase } from '../../lib/format';
import type { Facet } from './DataView';

/** Facets every admin resource shares: status and the month it was added. */

export function statusFacet<T extends { status: string }>(): Facet<T> {
  return {
    id: 'status',
    label: 'Status',
    allLabel: 'All statuses',
    value: (item) => item.status,
    optionLabel: titleCase,
    order: ['ACTIVE', 'INACTIVE'],
  };
}

export function addedFacet<T extends { created_at: string }>(): Facet<T> {
  return {
    id: 'added',
    label: 'Added',
    allLabel: 'All months',
    value: (item) => monthKey(item.created_at),
    optionLabel: monthLabel,
    sortBy: 'value-desc',
  };
}

/**
 * Gender is stored as Male / MALE / male etc. Group and filter on one
 * upper-case key (shown title-cased), and treat empty or blank values as
 * not specified.
 */
export function genderFacet<T extends { gender?: string | null | undefined }>(): Facet<T> {
  return {
    id: 'gender',
    label: 'Gender',
    allLabel: 'All genders',
    value: (item) => item.gender?.trim().toUpperCase() || 'UNSPECIFIED',
    optionLabel: (v) => (v === 'UNSPECIFIED' ? 'Not specified' : titleCase(v)),
    order: ['MALE', 'FEMALE', 'OTHER', 'UNSPECIFIED'],
  };
}

export function bloodFacet<T extends { blood_group?: string | null | undefined }>(): Facet<T> {
  return {
    id: 'blood',
    label: 'Blood group',
    allLabel: 'All blood groups',
    // Some records hold "o+" instead of "O+": one group, one filter option.
    value: (item) => item.blood_group?.trim().toUpperCase() ?? null,
    order: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
  };
}
