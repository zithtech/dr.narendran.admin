import { describe, expect, it } from 'vitest';

import {
  checkVitals,
  EMPTY_VITALS,
  normaliseBloodGroup,
  readVitals,
  type VitalsForm,
  writeVitals,
} from '../features/prescriptions/utils/vitals';

const form = (over: Partial<VitalsForm>): VitalsForm => ({ ...EMPTY_VITALS, legacy: {}, ...over });

describe('patient vitals: reading saved values', () => {
  it('splits blood pressure and reads numbers with or without their units', () => {
    expect(
      readVitals({
        blood_pressure: '120/80 mmHg',
        blood_sugar: '110 mg/dL',
        body_temperature: '37.2 °C',
        height_cm: 172,
        weight_kg: '68.50',
        blood_group: 'O+',
      }),
    ).toEqual(
      form({
        systolic: '120',
        diastolic: '80',
        bloodSugar: '110',
        temperature: '37.2',
        tempUnit: 'C',
        heightCm: '172',
        weightKg: '68.5',
        bloodGroup: 'O+',
      }),
    );
    expect(readVitals({ blood_pressure: '130 / 85', blood_sugar: '95' })).toMatchObject({
      systolic: '130',
      diastolic: '85',
      bloodSugar: '95',
    });
  });

  it('keeps the temperature unit it was saved in, and never converts it', () => {
    expect(readVitals({ body_temperature: '98.6 °F' })).toMatchObject({
      temperature: '98.6',
      tempUnit: 'F',
    });
    expect(readVitals({ body_temperature: '98.6' })).toMatchObject({
      temperature: '98.6',
      tempUnit: 'F',
    });
    expect(readVitals({ body_temperature: '36.8' })).toMatchObject({
      temperature: '36.8',
      tempUnit: 'C',
    });
  });

  it('reads the usual ways of writing a blood group', () => {
    expect(normaliseBloodGroup('O +ve')).toBe('O+');
    expect(normaliseBloodGroup('ab negative')).toBe('AB-');
    expect(normaliseBloodGroup('B-')).toBe('B-');
    expect(normaliseBloodGroup('Bombay')).toBeUndefined();
  });

  it('keeps a value it cannot read, and saves it back unchanged', () => {
    const read = readVitals({
      blood_pressure: 'normal',
      blood_group: 'Bombay',
      blood_sugar: 'high',
    });
    expect(read.legacy).toEqual({
      bloodPressure: 'normal',
      bloodGroup: 'Bombay',
      bloodSugar: 'high',
    });
    expect(read.systolic).toBe('');
    expect(writeVitals(read)).toMatchObject({
      blood_pressure: 'normal',
      blood_group: 'Bombay',
      blood_sugar: 'high',
    });
    // A new reading replaces it.
    expect(writeVitals({ ...read, systolic: '118', diastolic: '76' }).blood_pressure).toBe(
      '118/76 mmHg',
    );
  });
});

describe('patient vitals: saving', () => {
  it('saves each reading with its unit, and nothing for an empty field', () => {
    expect(
      writeVitals(
        form({
          systolic: '120',
          diastolic: '80',
          bloodSugar: '110.5',
          temperature: '37',
          heightCm: '172',
          weightKg: '68.5',
          bloodGroup: 'AB-',
        }),
      ),
    ).toEqual({
      blood_pressure: '120/80 mmHg',
      blood_sugar: '110.5 mg/dL',
      body_temperature: '37 °C',
      height_cm: 172,
      weight_kg: 68.5,
      blood_group: 'AB-',
    });
    expect(Object.values(writeVitals(form({})))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe('patient vitals: each field has its own rules', () => {
  const errors = (over: Partial<VitalsForm>) => checkVitals(form(over)).errors;
  const warnings = (over: Partial<VitalsForm>) => checkVitals(form(over)).warnings;

  it('accepts every field left empty: they are all optional', () => {
    expect(checkVitals(form({}))).toEqual({ errors: {}, warnings: {} });
  });

  it('blood pressure: both parts, systolic above diastolic, a possible reading', () => {
    expect(errors({ systolic: '120' }).bloodPressure).toMatch(/both systolic and diastolic/);
    expect(errors({ systolic: '80', diastolic: '90' }).bloodPressure).toBe(
      'Systolic must be higher than diastolic.',
    );
    expect(errors({ systolic: '0', diastolic: '0' }).bloodPressure).toMatch(/greater than 0/);
    expect(errors({ systolic: '900', diastolic: '80' }).bloodPressure).toMatch(/between 40–300/);
    expect(errors({ systolic: '120', diastolic: '80' })).toEqual({});
    expect(warnings({ systolic: '210', diastolic: '95' }).bloodPressure).toMatch(/unusual/);
  });

  it('blood sugar: decimals allowed, zero and impossible values refused, unusual ones flagged', () => {
    expect(errors({ bloodSugar: '0' }).bloodSugar).toMatch(/greater than 0/);
    expect(errors({ bloodSugar: '5000' }).bloodSugar).toMatch(/between 10–1500 mg\/dL/);
    expect(checkVitals(form({ bloodSugar: '110.5' }))).toEqual({ errors: {}, warnings: {} });
    expect(warnings({ bloodSugar: '45' }).bloodSugar).toMatch(/unusual/);
  });

  it('temperature: checked in the unit it is entered in', () => {
    expect(checkVitals(form({ temperature: '37.0' }))).toEqual({ errors: {}, warnings: {} });
    expect(errors({ temperature: '98.6' }).temperature).toMatch(/°C/);
    expect(checkVitals(form({ temperature: '98.6', tempUnit: 'F' }))).toEqual({
      errors: {},
      warnings: {},
    });
    expect(warnings({ temperature: '41.2' }).temperature).toMatch(/unusual/);
  });

  it('height and weight: no zero, negative or unrealistic values', () => {
    expect(errors({ heightCm: '0' }).heightCm).toMatch(/greater than 0/);
    expect(errors({ heightCm: '1720' }).heightCm).toMatch(/between 30–272 cm/);
    expect(errors({ weightKg: '0' }).weightKg).toMatch(/greater than 0/);
    expect(errors({ weightKg: '999' }).weightKg).toMatch(/between 0.5–400 kg/);
    expect(errors({ heightCm: '-5' }).heightCm).toMatch(/must be a number/);
    expect(warnings({ heightCm: '40' }).heightCm).toMatch(/unusual/);
    expect(checkVitals(form({ heightCm: '172', weightKg: '68.5' }))).toEqual({
      errors: {},
      warnings: {},
    });
  });

  it('blood group: only one of the list', () => {
    expect(errors({ bloodGroup: 'O+' })).toEqual({});
    expect(errors({ bloodGroup: 'X' }).bloodGroup).toBe('Choose a blood group from the list.');
  });
});
