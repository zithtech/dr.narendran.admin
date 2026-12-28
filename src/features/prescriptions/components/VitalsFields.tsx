import { AlertTriangle, Droplet, HeartPulse, Thermometer } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { useId, useState } from 'react';

import {
  BLOOD_GROUPS,
  type NumericVitalInput,
  type TempUnit,
  VITAL_INPUT_PATTERN,
  type VitalField,
  type VitalsCheck,
  type VitalsForm,
} from '../utils/vitals';

/**
 * The six standard vitals of the prescription drawer, in the drawer's own grid and
 * label style. Number boxes take digits only (a keystroke that is not shows
 * "Numbers only" instead of being typed). A field's error shows under it once the
 * field has been left, or after Save / Preview (`forced`); an unusual reading is
 * flagged as soon as the field is not being typed in, so a saved one shows at
 * once, and is listed for the user to confirm before saving.
 */
interface VitalsFieldsProps {
  value: VitalsForm;
  onChange: (next: VitalsForm) => void;
  check: VitalsCheck;
  /** Show every message now: Save or Preview was clicked. */
  forced: boolean;
  confirmed: boolean;
  onConfirmedChange: (confirmed: boolean) => void;
  /** Save was clicked with unusual readings not yet confirmed. */
  confirmError?: string | undefined;
}

const labelStyle: CSSProperties = {
  fontSize: 11,
  fontWeight: 650,
  color: '#334155',
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  marginBottom: 4,
};
const inputStyle: CSSProperties = { height: 34, fontSize: 12.5 };
const unitStyle: CSSProperties = {
  position: 'absolute',
  right: 10,
  top: '50%',
  transform: 'translateY(-50%)',
  fontSize: 11.5,
  fontWeight: 600,
  color: '#64748b',
  pointerEvents: 'none',
};
const noteStyle: CSSProperties = {
  marginTop: 5,
  fontSize: 11.5,
  fontWeight: 500,
  lineHeight: 1.35,
};
const warnStyle: CSSProperties = { ...noteStyle, color: '#b45309' };
const legacyStyle: CSSProperties = { ...noteStyle, color: '#64748b' };

/** A text box with its unit shown inside, on the right. */
function UnitInput({
  unit,
  inputProps,
}: {
  unit: string;
  inputProps: React.InputHTMLAttributes<HTMLInputElement> & { 'data-vital': string };
}) {
  return (
    <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        className="ui-input"
        {...inputProps}
        style={{ ...inputStyle, width: '100%', paddingRight: unit.length > 3 ? 48 : 34 }}
      />
      <span style={unitStyle} aria-hidden="true">
        {unit}
      </span>
    </div>
  );
}

export function VitalsFields({
  value,
  onChange,
  check,
  forced,
  confirmed,
  onConfirmedChange,
  confirmError,
}: VitalsFieldsProps) {
  const uid = useId();
  const [touched, setTouched] = useState<Partial<Record<VitalField, boolean>>>({});
  // The field being typed in: its messages wait until the user leaves it.
  const [editing, setEditing] = useState<VitalField | null>(null);
  // The field whose last keystroke was not a number, until the next accepted one.
  const [rejected, setRejected] = useState<NumericVitalInput | null>(null);

  const fieldOf = (input: NumericVitalInput): VitalField =>
    input === 'systolic' || input === 'diastolic'
      ? 'bloodPressure'
      : input === 'temperature'
        ? 'temperature'
        : input;

  const numberProps = (input: NumericVitalInput, label: string) => ({
    id: `${uid}-${input}`,
    'data-vital': input,
    'aria-label': label,
    value: value[input],
    'aria-invalid':
      Boolean(check.errors[fieldOf(input)]) && (forced || touched[fieldOf(input)] === true),
    onFocus: () => setEditing(fieldOf(input)),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = e.target.value.trim();
      if (!VITAL_INPUT_PATTERN[input].test(next)) {
        setRejected(input);
        return;
      }
      setRejected(null);
      onChange({ ...value, [input]: next });
    },
    onBlur: () => {
      setEditing(null);
      setTouched((t) => ({ ...t, [fieldOf(input)]: true }));
    },
  });

  /** The message under a field: an error, the "numbers only" hint, a warning, or a kept old value. */
  const messages = (
    field: VitalField,
    focus: NumericVitalInput | 'bloodGroup',
    inputs: NumericVitalInput[],
  ) => {
    const settled = editing !== field;
    const error = forced || (touched[field] && settled) ? check.errors[field] : undefined;
    const typedLetters = rejected && inputs.includes(rejected);
    const out: ReactNode[] = [];
    if (error)
      out.push(
        <div
          key="e"
          className="rx-field-error"
          role="alert"
          data-rx-invalid={`vital-${field}`}
          data-rx-focus={`[data-vital="${focus}"]`}
        >
          {error}
        </div>,
      );
    else if (typedLetters)
      out.push(
        <div key="n" className="rx-field-error" role="status">
          Numbers only.
        </div>,
      );
    else if ((settled || forced) && check.warnings[field])
      out.push(
        <div key="w" style={warnStyle}>
          {check.warnings[field]}
        </div>,
      );
    const kept = value.legacy[field];
    if (kept)
      out.push(
        <div key="l" style={legacyStyle}>
          Saved earlier as “{kept}”, which is kept until a new reading is entered here.
        </div>,
      );
    return out;
  };

  const warnings = (Object.entries(check.warnings) as [VitalField, string][])
    .filter(([field]) => forced || editing !== field)
    .map(([, text]) => text);
  const confirmId = `${uid}-confirm`;

  return (
    <>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
          gap: 12,
        }}
      >
        {/* BP: systolic / diastolic */}
        <div role="group" aria-labelledby={`${uid}-bp`}>
          <div id={`${uid}-bp`} style={labelStyle}>
            <HeartPulse size={12} style={{ color: '#dc2626' }} /> Blood Pressure (BP)
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              className="ui-input"
              placeholder="120"
              {...numberProps('systolic', 'Systolic (mmHg)')}
              style={{ ...inputStyle, flex: 1, minWidth: 0, textAlign: 'center' }}
            />
            <span aria-hidden="true" style={{ color: '#94a3b8', fontWeight: 600 }}>
              /
            </span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              className="ui-input"
              placeholder="80"
              {...numberProps('diastolic', 'Diastolic (mmHg)')}
              style={{ ...inputStyle, flex: 1, minWidth: 0, textAlign: 'center' }}
            />
            <span style={{ fontSize: 11.5, fontWeight: 600, color: '#64748b' }}>mmHg</span>
          </div>
          {messages('bloodPressure', 'systolic', ['systolic', 'diastolic'])}
        </div>

        {/* Blood Sugar */}
        <div>
          <label htmlFor={`${uid}-bloodSugar`} style={labelStyle}>
            <Droplet size={12} style={{ color: '#d97706' }} /> Blood Sugar
          </label>
          <UnitInput
            unit="mg/dL"
            inputProps={{
              placeholder: 'e.g. 110',
              ...numberProps('bloodSugar', 'Blood Sugar (mg/dL)'),
            }}
          />
          {messages('bloodSugar', 'bloodSugar', ['bloodSugar'])}
        </div>

        {/* Body Temperature, with its unit */}
        <div>
          <label htmlFor={`${uid}-temperature`} style={labelStyle}>
            <Thermometer size={12} style={{ color: '#0284c7' }} /> Body Temp
          </label>
          <div style={{ display: 'flex', gap: 4 }}>
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className="ui-input"
              placeholder={value.tempUnit === 'F' ? 'e.g. 98.6' : 'e.g. 37.0'}
              {...numberProps('temperature', `Body Temperature (°${value.tempUnit})`)}
              style={{ ...inputStyle, flex: 1, minWidth: 0 }}
            />
            <select
              className="ui-input"
              aria-label="Temperature unit"
              value={value.tempUnit}
              onChange={(e) => onChange({ ...value, tempUnit: e.target.value as TempUnit })}
              style={{ ...inputStyle, width: 58, flex: 'none', paddingInline: 6 }}
            >
              <option value="C">°C</option>
              <option value="F">°F</option>
            </select>
          </div>
          {messages('temperature', 'temperature', ['temperature'])}
        </div>

        {/* Blood Group: the list only */}
        <div>
          <label htmlFor={`${uid}-bloodGroup`} style={labelStyle}>
            Blood Group
          </label>
          <select
            id={`${uid}-bloodGroup`}
            data-vital="bloodGroup"
            className="ui-input"
            value={value.bloodGroup}
            onChange={(e) => onChange({ ...value, bloodGroup: e.target.value })}
            onFocus={() => setEditing('bloodGroup')}
            onBlur={() => {
              setEditing(null);
              setTouched((t) => ({ ...t, bloodGroup: true }));
            }}
            style={inputStyle}
          >
            <option value="">Not recorded</option>
            {BLOOD_GROUPS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          {messages('bloodGroup', 'bloodGroup', [])}
        </div>

        {/* Height */}
        <div>
          <label htmlFor={`${uid}-heightCm`} style={labelStyle}>
            Height (cm)
          </label>
          <UnitInput
            unit="cm"
            inputProps={{ placeholder: 'e.g. 172', ...numberProps('heightCm', 'Height (cm)') }}
          />
          {messages('heightCm', 'heightCm', ['heightCm'])}
        </div>

        {/* Weight */}
        <div>
          <label htmlFor={`${uid}-weightKg`} style={labelStyle}>
            Weight (kg)
          </label>
          <UnitInput
            unit="kg"
            inputProps={{ placeholder: 'e.g. 68', ...numberProps('weightKg', 'Weight (kg)') }}
          />
          {messages('weightKg', 'weightKg', ['weightKg'])}
        </div>
      </div>

      {/* Unusual readings: saved only once someone confirms them. */}
      {warnings.length > 0 && (
        <div
          style={{
            marginTop: 12,
            padding: '10px 12px',
            borderRadius: 8,
            border: '1px solid #fde68a',
            background: '#fffbeb',
            fontSize: 12,
            color: '#92400e',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
            <AlertTriangle size={14} aria-hidden="true" /> Please check{' '}
            {warnings.length === 1 ? 'this reading' : 'these readings'}
          </div>
          <ul style={{ margin: '4px 0 8px 20px', padding: 0, listStyle: 'disc' }}>
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <label
            htmlFor={confirmId}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <input
              id={confirmId}
              type="checkbox"
              data-vital="confirm"
              checked={confirmed}
              onChange={(e) => onConfirmedChange(e.target.checked)}
            />
            I have checked {warnings.length === 1 ? 'this reading' : 'these readings'} and confirm{' '}
            {warnings.length === 1 ? 'it is' : 'they are'} correct.
          </label>
          {confirmError && !confirmed && (
            <div
              className="rx-field-error"
              role="alert"
              data-rx-invalid="vital-confirm"
              data-rx-focus='[data-vital="confirm"]'
            >
              {confirmError}
            </div>
          )}
        </div>
      )}
    </>
  );
}
