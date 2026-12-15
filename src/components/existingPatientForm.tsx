import type { ReactNode } from 'react';

/** Shared by the Add Existing Patient and Existing Patient drawers. */

/** Makes antd's fields look like the plain inputs of the other form drawers. */
export const FORM_THEME = {
  token: {
    colorPrimary: '#0f766e',
    colorBorder: '#e2e8f0',
    colorTextPlaceholder: '#94a3b8',
    controlHeight: 38,
    fontFamily: 'var(--ui-font)',
    fontSize: 13,
  },
  components: {
    Form: { labelFontSize: 12, verticalLabelPadding: '0 0 5px', itemMarginBottom: 0 },
    Tabs: { horizontalItemPadding: '11px 0', horizontalItemGutter: 24 },
  },
};

export const requiredMark = (label: ReactNode, { required }: { required: boolean }) => (
  <>
    {label}
    {required && <span className="ui-form-required">*</span>}
  </>
);

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export const GENDERS = [
  { label: 'Male', value: 'MALE' },
  { label: 'Female', value: 'FEMALE' },
  { label: 'Other', value: 'OTHER' },
];

export const DEPARTMENTS = [
  'General Medicine',
  'Cardiology',
  'Oncology',
  'Orthopedics',
  'Pediatrics',
  'Gynecology & Obstetrics',
  'Dermatology',
  'Neurology',
  'ENT',
  'Ophthalmology',
  'Urology',
  'General Surgery',
  'Dental',
];

export const DOCUMENT_TYPES = [
  'Previous Prescription',
  'Lab Report',
  'Scan Report',
  'X-Ray Report',
  'Discharge Summary',
  'Other Medical Document',
];
