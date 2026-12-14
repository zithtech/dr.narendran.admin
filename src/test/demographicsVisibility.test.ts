/**
 * Demographics Field Visibility (Patient Demographics Grid) controls which
 * demographic fields the template renders: canvas, preview, PDF and print all
 * use this compiled HTML.
 */
import { describe, expect, it } from 'vitest';

import { SAMPLE_ADMIN_PREVIEW_DATA } from '../features/prescriptions/templates/templateData';
import type { TemplateLayoutConfig } from '../features/prescriptions/types/template';
import { compileLayoutToHtml, DEFAULT_LAYOUT_CONFIG } from '../features/prescriptions/utils/compileTemplateLayout';
import { resolvePrescriptionTemplate } from '../features/prescriptions/utils/resolvePrescriptionTemplate';

type Flags = Partial<Record<'showDate' | 'showAppointmentId' | 'showAgeGender' | 'showBranch', boolean>>;

function compileWith(flags: Flags): string {
  const config: TemplateLayoutConfig = JSON.parse(JSON.stringify(DEFAULT_LAYOUT_CONFIG));
  const sec = config.sections.find((s) => s.type === 'PATIENT_DETAILS')!;
  sec.props = { ...sec.props, ...flags };
  return compileLayoutToHtml(config);
}

/** The demographics grid as rows of [label, value] pairs. */
function grid(html: string): string[][][] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const table = doc.querySelector('.rx-patient-table');
  if (!table) throw new Error('no demographics grid');
  return [...table.querySelectorAll('tr')].map((tr) => {
    const cells = [...tr.querySelectorAll('td')].map((td) => td.textContent?.trim() ?? '');
    const pairs: string[][] = [];
    for (let i = 0; i < cells.length; i += 2) if (cells[i]) pairs.push([cells[i]!, cells[i + 1]!]);
    return pairs;
  });
}

const NAME = ['Patient Name:', '{{patient_name}}'];
const DATE = ['Date:', '{{prescription_date}}'];
const ID = ['Patient ID:', '{{patient_id}}'];
const APPT = ['Appointment ID:', '{{appointment_id}}'];
const AGE = ['Age / Gender:', '{{patient_age}} / {{patient_gender}}'];
const BRANCH = ['Branch:', '{{branch_name}}'];

describe('Patient Demographics Grid field visibility', () => {
  it('shows every field, in the original layout, when all are on (and for templates without the settings)', () => {
    const expected = [[NAME, DATE], [ID, APPT], [AGE, BRANCH]];
    expect(grid(compileWith({}))).toEqual(expected);
    expect(grid(compileWith({ showDate: true, showAppointmentId: true, showAgeGender: true, showBranch: true }))).toEqual(
      expected,
    );
  });

  it('Age / Gender and Branch off: both disappear with their labels, and no empty row is left', () => {
    const html = compileWith({ showAgeGender: false, showBranch: false });
    expect(grid(html)).toEqual([[NAME, DATE], [ID, APPT]]);
    const table = /<table[^>]*rx-patient-table[\s\S]*?<\/table>/.exec(html)?.[0] ?? '';
    expect(table).not.toMatch(/Age \/ Gender|patient_age|patient_gender|Branch:|branch_name/);
    // The footer's own {{branch_name}} is a different section and stays.
    expect(html).toContain('{{branch_name}}');
  });

  it.each([
    ['showDate', DATE, [[NAME, ID], [APPT, AGE], [BRANCH]]],
    ['showAppointmentId', APPT, [[NAME, DATE], [ID, AGE], [BRANCH]]],
    ['showAgeGender', AGE, [[NAME, DATE], [ID, APPT], [BRANCH]]],
    ['showBranch', BRANCH, [[NAME, DATE], [ID, APPT], [AGE]]],
  ] as const)('%s off removes only that field; the rest close up in order', (flag, hidden, rows) => {
    const g = grid(compileWith({ [flag]: false }));
    expect(g).toEqual(rows);
    expect(g.flat()).not.toContainEqual(hidden);
  });

  it('all optional fields off leaves just Patient Name and Patient ID on one row', () => {
    expect(
      grid(compileWith({ showDate: false, showAppointmentId: false, showAgeGender: false, showBranch: false })),
    ).toEqual([[NAME, ID]]);
  });

  it('switching a field back on restores it', () => {
    expect(grid(compileWith({ showBranch: false })).flat()).not.toContainEqual(BRANCH);
    expect(grid(compileWith({ showBranch: true })).flat()).toContainEqual(BRANCH);
  });

  it('the rendered prescription (preview / PDF / print) has no trace of hidden fields', () => {
    const { renderedHtml } = resolvePrescriptionTemplate(
      compileWith({ showAgeGender: false, showBranch: false }),
      SAMPLE_ADMIN_PREVIEW_DATA,
    );
    const table = new DOMParser().parseFromString(renderedHtml, 'text/html').querySelector('.rx-patient-table')!;
    expect(table.textContent).toContain('Patient Name:');
    expect(table.textContent).toContain('Appointment ID:');
    expect(table.textContent).not.toMatch(/Age \/ Gender|Branch:/);
  });

  it('other sections are unaffected', () => {
    const strip = (html: string) => html.replace(/<table[^>]*rx-patient-table[\s\S]*?<\/table>/, '');
    expect(strip(compileWith({ showAgeGender: false, showBranch: false, showDate: false }))).toBe(strip(compileWith({})));
  });
});
