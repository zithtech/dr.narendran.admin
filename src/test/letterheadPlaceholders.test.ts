/**
 * Hospital Letterhead & Doctor Header: each line is an editable field whose
 * placeholders can be replaced or deleted whole on the canvas. The edited
 * text is kept in the section's props and compiled into the template.
 */
import { describe, expect, it } from 'vitest';

import { SAMPLE_ADMIN_PREVIEW_DATA } from '../features/prescriptions/templates/templateData';
import type { TemplateLayoutConfig, TemplateSectionBlock } from '../features/prescriptions/types/template';
import {
  compileLayoutToHtml,
  DEFAULT_LAYOUT_CONFIG,
  sectionFieldText,
} from '../features/prescriptions/utils/compileTemplateLayout';
import { resolvePrescriptionTemplate } from '../features/prescriptions/utils/resolvePrescriptionTemplate';

function compileHeader(props: Record<string, unknown>): Document {
  const config: TemplateLayoutConfig = JSON.parse(JSON.stringify(DEFAULT_LAYOUT_CONFIG));
  const header = config.sections.find((s) => s.type === 'HEADER_LETTERHEAD')!;
  header.props = { ...header.props, customLogoUrl: undefined, ...props };
  return new DOMParser().parseFromString(compileLayoutToHtml(config), 'text/html');
}

const field = (doc: Document, name: string) => doc.querySelector<HTMLElement>(`[data-field="${name}"]`);

describe('Hospital Letterhead fields', () => {
  it('untouched, each line shows exactly the placeholders it always had, marked as an editable field', () => {
    const doc = compileHeader({});
    expect(
      ['logoText', 'doctorNameText', 'qualificationText', 'specializationText', 'regNumberText'].map((f) => [
        f,
        field(doc, f)?.textContent,
        field(doc, f)?.hasAttribute('data-inline-edit'),
        field(doc, f)?.getAttribute('data-section-id'),
      ]),
    ).toEqual([
      ['logoText', '{{hospital_logo}}', true, 'sec_header'],
      ['doctorNameText', 'Dr. {{doctor_name}}', true, 'sec_header'],
      ['qualificationText', '{{doctor_qualification}}', true, 'sec_header'],
      ['specializationText', '{{doctor_specialization}}', true, 'sec_header'],
      ['regNumberText', '{{doctor_registration_number}}', true, 'sec_header'],
    ]);
    expect(doc.querySelector('.rx-reg')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Reg. No: {{doctor_registration_number}}',
    );
  });

  it('a replaced or deleted placeholder is kept as edited; the other lines keep theirs', () => {
    const doc = compileHeader({ specializationText: 'Medical Oncology', qualificationText: '', regNumberText: '{{doctor_id}}' });
    expect(field(doc, 'specializationText')?.textContent).toBe('Medical Oncology');
    expect(field(doc, 'qualificationText')?.textContent).toBe('');
    expect(field(doc, 'regNumberText')?.textContent).toBe('{{doctor_id}}');
    expect(field(doc, 'doctorNameText')?.textContent).toBe('Dr. {{doctor_name}}');
    expect(field(doc, 'logoText')?.textContent).toBe('{{hospital_logo}}');
  });

  it('typed text stays text (escaped), never markup', () => {
    const doc = compileHeader({ specializationText: '<img src=x onerror=alert(1)> & Co' });
    const el = field(doc, 'specializationText')!;
    expect(el.textContent).toBe('<img src=x onerror=alert(1)> & Co');
    expect(el.querySelector('img')).toBeNull();
  });

  it('an uploaded logo still replaces the logo placeholder', () => {
    const doc = compileHeader({ customLogoUrl: 'https://example.com/logo.png' });
    expect(field(doc, 'logoText')).toBeNull();
    expect(doc.querySelector('.rx-header-left img.rx-logo-img')?.getAttribute('src')).toBe('https://example.com/logo.png');
  });

  it('remaining placeholders still fill in with real data in the rendered prescription', () => {
    const config: TemplateLayoutConfig = JSON.parse(JSON.stringify(DEFAULT_LAYOUT_CONFIG));
    const header = config.sections.find((s) => s.type === 'HEADER_LETTERHEAD')!;
    header.props = { ...header.props, specializationText: 'Medical Oncology' };
    const { renderedHtml } = resolvePrescriptionTemplate(compileLayoutToHtml(config), SAMPLE_ADMIN_PREVIEW_DATA);
    const doc = new DOMParser().parseFromString(renderedHtml, 'text/html');
    expect(doc.querySelector('.rx-doctor-specialization')?.textContent).toBe('Medical Oncology');
    expect(doc.querySelector('.rx-doctor-name')?.textContent).not.toContain('{{');
    expect(doc.querySelector('.rx-reg-number')?.textContent?.trim()).not.toBe('');
    expect(renderedHtml).not.toContain('{{doctor_');
  });

  it("sectionFieldText gives a field's saved text, or the text it shows by default", () => {
    const header = { type: 'HEADER_LETTERHEAD', props: {} } as unknown as TemplateSectionBlock;
    expect(sectionFieldText(header, 'doctorNameText')).toBe('Dr. {{doctor_name}}');
    expect(sectionFieldText({ ...header, props: { doctorNameText: '' } }, 'doctorNameText')).toBe('');
    expect(sectionFieldText({ type: 'PLACEHOLDER_BLOCK', props: {} } as unknown as TemplateSectionBlock, 'token')).toBe(
      '{{patient_name}}',
    );
    expect(sectionFieldText({ type: 'HEADING', props: { text: 'Rx' } } as unknown as TemplateSectionBlock, 'text')).toBe('Rx');
  });
});
