import { useId } from 'react';

import { PERFORMANCE_SCALE_GUIDELINES } from './performanceScale';

export interface PerformanceStatusFieldsProps {
  score: number | null;
  description: string;
  onScoreChange: (score: number | null) => void;
  onDescriptionChange: (description: string) => void;
}

const SCORES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** The 0 – 10 performance score buttons, the guideline for the chosen score and the description. */
export function PerformanceStatusFields({
  score,
  description,
  onScoreChange,
  onDescriptionChange,
}: PerformanceStatusFieldsProps) {
  const id = useId();
  const guide = score !== null ? PERFORMANCE_SCALE_GUIDELINES[score] : undefined;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 8,
          }}
        >
          <span
            id={`${id}-score`}
            style={{
              fontSize: 12,
              fontWeight: 650,
              color: '#334155',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              margin: 0,
            }}
          >
            Choose Performance Score (0 to 10)
          </span>
          {score !== null && (
            <button
              type="button"
              onClick={() => onScoreChange(null)}
              style={{
                background: 'none',
                border: 'none',
                color: '#64748b',
                fontSize: 11,
                cursor: 'pointer',
                padding: 0,
              }}
              className="hover:underline"
            >
              Clear selection
            </button>
          )}
        </div>

        <div
          role="group"
          aria-labelledby={`${id}-score`}
          style={{ display: 'grid', gridTemplateColumns: 'repeat(11, minmax(0, 1fr))', gap: 8 }}
        >
          {SCORES.map((num) => {
            const isSelected = score === num;
            return (
              <button
                key={num}
                type="button"
                onClick={() => onScoreChange(num)}
                data-testid={`performance-score-btn-${num}`}
                aria-pressed={isSelected}
                style={{
                  height: 38,
                  borderRadius: 8,
                  border: isSelected ? '2px solid var(--color-blue-600)' : '1px solid #cbd5e1',
                  backgroundColor: isSelected ? 'var(--color-blue-600)' : '#f8fafc',
                  color: isSelected ? '#ffffff' : '#0f172a',
                  fontWeight: isSelected ? 750 : 600,
                  fontSize: 14,
                  cursor: 'pointer',
                  display: 'grid',
                  placeItems: 'center',
                  transition: 'all 0.15s ease',
                  boxShadow: isSelected
                    ? '0 2px 6px color-mix(in srgb, var(--color-blue-600) 30%, transparent)'
                    : 'none',
                }}
                title={`Score ${num}`}
              >
                {num}
              </button>
            );
          })}
        </div>

        <div
          style={{
            marginTop: 10,
            padding: '10px 14px',
            borderRadius: 8,
            backgroundColor: guide?.bg ?? '#f8fafc',
            border: `1px solid ${guide?.border ?? '#e2e8f0'}`,
            transition: 'all 0.15s ease',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {guide ? (
            <div>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: guide.color }}>
                {guide.title}:
              </span>{' '}
              <span style={{ fontSize: 12, color: '#334155' }}>{guide.desc}</span>
            </div>
          ) : (
            <span style={{ fontSize: 12, color: '#64748b' }}>
              Click any score from 0 (Normal / Fully Active) to 10 (Completely Bedbound) to log
              performance status.
            </span>
          )}
        </div>
      </div>

      <div>
        <label
          htmlFor={`${id}-description`}
          style={{
            fontSize: 12,
            fontWeight: 650,
            color: '#334155',
            display: 'block',
            marginBottom: 6,
          }}
        >
          Performance Status Description
        </label>
        <textarea
          id={`${id}-description`}
          className="patient-form-input"
          rows={3}
          placeholder="Enter performance status description, functional capacity observations, ambulatory stamina, or daily living activity notes..."
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
          style={{ width: '100%', fontSize: 12.5, minHeight: 76 }}
        />
      </div>
    </div>
  );
}
