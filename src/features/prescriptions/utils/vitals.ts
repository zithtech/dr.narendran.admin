/**
 * The six standard patient vitals of the prescription drawer: how a saved value is
 * read into the form, how the form value is saved, and each field's own rules.
 *
 * Saved values are text with their unit ("120/80 mmHg", "110 mg/dL", "37.2 °C"),
 * as the patient record, letterhead and PDF show them as written. A saved value
 * the form cannot read is never changed or dropped: it is kept as `legacy` and
 * saved back as it was until someone enters the reading again.
 *
 * Rules per field: an `error` is an entry that cannot be right (letters, zero, an
 * impossible reading) and blocks saving; a `warning` is a possible but clinically
 * unusual reading, which may be saved once the user confirms it.
 */

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export type TempUnit = 'C' | 'F';

export interface VitalsForm {
  systolic: string;
  diastolic: string;
  bloodSugar: string;
  temperature: string;
  tempUnit: TempUnit;
  heightCm: string;
  weightKg: string;
  bloodGroup: string;
  /** Saved values the form could not read, kept unchanged (see above). */
  legacy: Partial<Record<VitalField, string>>;
}

export type VitalField =
  'bloodPressure' | 'bloodSugar' | 'temperature' | 'heightCm' | 'weightKg' | 'bloodGroup';

export interface SavedVitals {
  blood_pressure?: string | null | undefined;
  blood_sugar?: string | null | undefined;
  body_temperature?: string | null | undefined;
  height_cm?: number | string | null | undefined;
  weight_kg?: number | string | null | undefined;
  blood_group?: string | null | undefined;
}

export const EMPTY_VITALS: VitalsForm = {
  systolic: '',
  diastolic: '',
  bloodSugar: '',
  temperature: '',
  tempUnit: 'C',
  heightCm: '',
  weightKg: '',
  bloodGroup: '',
  legacy: {},
};

/** What each text box accepts while typing: digits, and a decimal part where it makes sense. */
export const VITAL_INPUT_PATTERN = {
  systolic: /^\d{0,3}$/,
  diastolic: /^\d{0,3}$/,
  bloodSugar: /^\d{0,4}(\.\d?)?$/,
  temperature: /^\d{0,3}(\.\d{0,2})?$/,
  heightCm: /^\d{0,3}(\.\d?)?$/,
  weightKg: /^\d{0,3}(\.\d{0,2})?$/,
} as const;

export type NumericVitalInput = keyof typeof VITAL_INPUT_PATTERN;

const text = (v: string | number | null | undefined) =>
  v === null || v === undefined ? '' : String(v).trim();
/** The first value that is not empty: a new reading, else the kept old one. */
const firstFilled = (...values: (string | undefined)[]) => values.find((v) => v) ?? undefined;
const NUMBER = String.raw`(\d+(?:\.\d+)?)`;

/** "O +ve", "o positive", "AB-" → the dropdown's value; anything else → undefined. */
export function normaliseBloodGroup(raw: string): string | undefined {
  const compact = raw
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/(\+VE|POSITIVE|POS)$/, '+')
    .replace(/(-VE|NEGATIVE|NEG)$/, '-');
  return (BLOOD_GROUPS as readonly string[]).includes(compact) ? compact : undefined;
}

/** The form values for a patient's saved vitals. */
export function readVitals(saved: SavedVitals | null | undefined): VitalsForm {
  const form: VitalsForm = { ...EMPTY_VITALS, legacy: {} };
  if (!saved) return form;

  const bp = text(saved.blood_pressure);
  const bpMatch = /^(\d{1,3})\s*\/\s*(\d{1,3})\s*(mm\s*hg)?$/i.exec(bp);
  if (bpMatch) {
    form.systolic = bpMatch[1]!;
    form.diastolic = bpMatch[2]!;
  } else if (bp) form.legacy.bloodPressure = bp;

  const sugar = text(saved.blood_sugar);
  const sugarMatch = new RegExp(`^${NUMBER}\\s*(mg\\s*/?\\s*dl)?$`, 'i').exec(sugar);
  if (sugarMatch) form.bloodSugar = sugarMatch[1]!;
  else if (sugar) form.legacy.bloodSugar = sugar;

  const temp = text(saved.body_temperature);
  const tempMatch = new RegExp(`^${NUMBER}\\s*°?\\s*([CF])?$`, 'i').exec(temp);
  if (tempMatch) {
    form.temperature = tempMatch[1]!;
    const unit = tempMatch[2]?.toUpperCase();
    // A reading saved without its unit: body temperatures above 50 can only be °F.
    form.tempUnit = unit === 'F' || (!unit && Number(tempMatch[1]) > 50) ? 'F' : 'C';
  } else if (temp) form.legacy.temperature = temp;

  for (const [key, field] of [
    ['height_cm', 'heightCm'],
    ['weight_kg', 'weightKg'],
  ] as const) {
    const value = text(saved[key]);
    if (/^\d+(\.\d+)?$/.test(value)) form[field] = String(Number(value));
    else if (value) form.legacy[field] = value;
  }

  const group = text(saved.blood_group);
  if (group) {
    const known = normaliseBloodGroup(group);
    if (known) form.bloodGroup = known;
    else form.legacy.bloodGroup = group;
  }
  return form;
}

/** The values to save: a field left empty keeps a value the form could not read. */
export function writeVitals(form: VitalsForm) {
  const bp = form.systolic && form.diastolic ? `${form.systolic}/${form.diastolic} mmHg` : '';
  const num = (v: string) => (v ? Number(v) : undefined);
  return {
    blood_pressure: firstFilled(bp, form.legacy.bloodPressure),
    blood_sugar: firstFilled(form.bloodSugar && `${form.bloodSugar} mg/dL`, form.legacy.bloodSugar),
    body_temperature: firstFilled(
      form.temperature && `${form.temperature} °${form.tempUnit}`,
      form.legacy.temperature,
    ),
    height_cm: num(form.heightCm),
    weight_kg: num(form.weightKg),
    blood_group: firstFilled(form.bloodGroup, form.legacy.bloodGroup),
  };
}

export interface VitalsCheck {
  errors: Partial<Record<VitalField, string>>;
  warnings: Partial<Record<VitalField, string>>;
}

interface Range {
  /** Outside it the reading cannot be a real one: an error. */
  possible: [number, number];
  /** Outside it the reading is unusual: a warning to confirm. */
  usual: [number, number];
}

const RANGES = {
  systolic: { possible: [40, 300], usual: [90, 180] },
  diastolic: { possible: [20, 200], usual: [60, 120] },
  bloodSugar: { possible: [10, 1500], usual: [70, 250] },
  temperatureC: { possible: [25, 45], usual: [35, 40] },
  temperatureF: { possible: [77, 113], usual: [95, 104] },
  heightCm: { possible: [30, 272], usual: [50, 220] },
  weightKg: { possible: [0.5, 400], usual: [2.5, 200] },
} satisfies Record<string, Range>;

const span = ([lo, hi]: [number, number], unit: string) => `${lo}–${hi} ${unit}`;

/** A single reading against its range: what is wrong with it, if anything. */
function checkReading(raw: string, range: Range, name: string, unit: string) {
  if (!raw) return {};
  if (!/^\d+(\.\d+)?$/.test(raw)) return { error: `${name} must be a number.` };
  const value = Number(raw);
  if (value <= 0) return { error: `${name} must be greater than 0.` };
  const [lo, hi] = range.possible;
  if (value < lo || value > hi)
    return { error: `${name} must be between ${span(range.possible, unit)}.` };
  const [ulo, uhi] = range.usual;
  if (value < ulo || value > uhi)
    return { warning: `${name} ${value} ${unit} is unusual (usually ${span(range.usual, unit)}).` };
  return {};
}

/** Each field's own rules; every field is optional. */
export function checkVitals(form: VitalsForm): VitalsCheck {
  const errors: VitalsCheck['errors'] = {};
  const warnings: VitalsCheck['warnings'] = {};
  const put = (
    field: VitalField,
    r: { error?: string | undefined; warning?: string | undefined },
  ) => {
    if (r.error) errors[field] = r.error;
    else if (r.warning) warnings[field] = r.warning;
  };

  // Blood pressure: both parts or neither, systolic above diastolic.
  const { systolic: s, diastolic: d } = form;
  if (s || d) {
    if (!s || !d)
      put('bloodPressure', { error: 'Enter both systolic and diastolic (e.g. 120 / 80).' });
    else {
      const sys = checkReading(s, RANGES.systolic, 'Systolic', 'mmHg');
      const dia = checkReading(d, RANGES.diastolic, 'Diastolic', 'mmHg');
      if (sys.error || dia.error) put('bloodPressure', { error: sys.error ?? dia.error });
      else if (Number(s) <= Number(d))
        put('bloodPressure', { error: 'Systolic must be higher than diastolic.' });
      else if (sys.warning || dia.warning)
        put('bloodPressure', {
          warning: `Blood pressure ${s}/${d} mmHg is unusual (usually 90–180 / 60–120 mmHg).`,
        });
    }
  }

  put('bloodSugar', checkReading(form.bloodSugar, RANGES.bloodSugar, 'Blood sugar', 'mg/dL'));
  put(
    'temperature',
    checkReading(
      form.temperature,
      form.tempUnit === 'F' ? RANGES.temperatureF : RANGES.temperatureC,
      'Temperature',
      `°${form.tempUnit}`,
    ),
  );
  put('heightCm', checkReading(form.heightCm, RANGES.heightCm, 'Height', 'cm'));
  put('weightKg', checkReading(form.weightKg, RANGES.weightKg, 'Weight', 'kg'));

  if (form.bloodGroup && !normaliseBloodGroup(form.bloodGroup))
    put('bloodGroup', { error: 'Choose a blood group from the list.' });

  return { errors, warnings };
}

/** What a confirmation of unusual readings covers: changing any value asks again. */
export const confirmationKey = (form: VitalsForm) => JSON.stringify(writeVitals(form));
