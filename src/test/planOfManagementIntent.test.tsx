import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  PlanOfManagementStep,
  type PlanOfManagementStepRef,
} from '../features/patient_journey/components/PlanOfManagementStep';

describe('Plan of Management: Intent to Treatment', () => {
  it('shows the field with the other three care plan fields and saves what is typed', () => {
    const onSave = vi.fn();
    const ref = createRef<PlanOfManagementStepRef>();
    render(
      <PlanOfManagementStep
        ref={ref}
        initialData={{
          provisionalDiagnosis: 'Hypertension',
          investigationsOrdered: [],
          treatmentStrategy: 'Start therapy',
          intentToTreatment: 'Palliative',
        }}
        onSave={onSave}
        onPrevious={vi.fn()}
        hideFooter
      />,
    );

    for (const name of [
      /Doctor's Treatment Protocol/,
      /Target Health Goals/,
      /Dietary & Lifestyle Instructions/,
    ]) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    const intent = screen.getByLabelText('Intent to Treatment');
    expect(intent.tagName).toBe('TEXTAREA');
    expect(intent).toHaveValue('Palliative');

    fireEvent.change(intent, { target: { value: '  Curative intent  ' } });
    ref.current?.submit();
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ intentToTreatment: 'Curative intent' }),
    );
  });
});
