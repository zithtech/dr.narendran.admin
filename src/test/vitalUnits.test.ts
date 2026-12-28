import { describe, expect, it } from 'vitest';

import { compileTemplateLayout } from '../features/prescriptions/utils/compileTemplateLayout';
import { resolvePrescriptionTemplate } from '../features/prescriptions/utils/resolvePrescriptionTemplate';
import { temperatureText } from '../features/prescriptions/utils/vitalUnits';

type Layout = Parameters<typeof compileTemplateLayout>[0];

/** The text of the Vitals block of a prescription, as printed. */
function printed(patient: Record<string, unknown>): string {
  const html = compileTemplateLayout({
    sections: [{ id: 'v', type: 'VITALS_BLOCK', title: 'Vitals', enabled: true, order: 1 }],
  } as unknown as Layout);
  const { renderedHtml } = resolvePrescriptionTemplate(html, { patient });
  const page = new DOMParser().parseFromString(renderedHtml, 'text/html');
  // Never shown: they only mark the placeholders as used.
  page.querySelector('.rx-compatibility-placeholders')?.remove();
  return (page.body.textContent ?? '').replace(/\s+/g, ' ');
}

describe('one unit per vital', () => {
  it('prints the unit a reading was saved with, once', () => {
    const text = printed({
      blood_pressure: '120/80 mmHg',
      blood_sugar: '110 mg/dL',
      body_temperature: '37.2 °C',
      height_cm: 170,
    });
    expect(text).toContain('37.2 °C');
    expect(text).not.toContain('°F');
    expect(text.match(/mmHg/g)).toHaveLength(1);
    expect(text.match(/mg\/dL/g)).toHaveLength(1);
    expect(text).not.toContain('cm cm');
  });

  it('adds the unit to a reading saved without one', () => {
    const text = printed({ blood_pressure: '120/80', body_temperature: '98.4' });
    expect(text).toContain('120/80 mmHg');
    expect(text).toContain('98.4 °F');
  });

  it.each([
    ['37.2 °C', '37.2 °C'],
    ['99 F', '99 F'],
    ['98.4', '98.4 °F'],
    [37, '37 °C'],
    ['', ''],
    [null, ''],
  ])('temperature %s → %s', (value, expected) => {
    expect(temperatureText(value)).toBe(expected);
  });
});
