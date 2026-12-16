import { DatePicker, Form, type FormInstance, Input, InputNumber, Select } from 'antd';
import dayjs from 'dayjs';
import { Mail, MapPin, Phone, User } from 'lucide-react';

import { BLOOD_GROUPS, GENDERS } from './existingPatientForm';
import { FormDrawerSection } from './ui/FormDrawerParts';

/** The patient's personal, contact and address fields, in both Existing Patient drawers. */
export function ExistingPatientFields({ form }: { form: FormInstance }) {
  // Date of birth and age fill each other in; an age gives only an approximate date.
  const handleDobChange = (date: dayjs.Dayjs | null) => {
    if (date) form.setFieldsValue({ age: dayjs().diff(date, 'year') });
  };
  const handleAgeChange = (age: number | null) => {
    if (age && age > 0) {
      form.setFieldsValue({ date_of_birth: dayjs().subtract(age, 'year').startOf('year') });
    }
  };

  return (
    <>
      <FormDrawerSection icon={<User size={13} />} title="Personal Details">
        <div className="ui-form-grid">
          <Form.Item
            name="name"
            label="Patient Name"
            className="is-wide"
            rules={[{ required: true, message: 'Please enter patient full name' }]}
          >
            <Input prefix={<User size={15} />} placeholder="e.g. John Doe" />
          </Form.Item>
          <Form.Item name="gender" label="Gender">
            <Select options={GENDERS} placeholder="Select gender" />
          </Form.Item>
          <Form.Item name="blood_group" label="Blood Group">
            <Select
              options={BLOOD_GROUPS.map((bg) => ({ label: bg, value: bg }))}
              placeholder="Select blood group"
              allowClear
            />
          </Form.Item>
          <Form.Item name="date_of_birth" label="Date of Birth">
            <DatePicker
              style={{ width: '100%' }}
              placeholder="Select DOB"
              format="YYYY-MM-DD"
              onChange={handleDobChange}
            />
          </Form.Item>
          <Form.Item name="age" label="Age (Years)">
            <InputNumber
              style={{ width: '100%' }}
              min={0}
              max={130}
              placeholder="Auto-calculated or enter age"
              onChange={handleAgeChange}
            />
          </Form.Item>
        </div>
      </FormDrawerSection>

      <FormDrawerSection icon={<Phone size={13} />} title="Contact Information">
        <div className="ui-form-grid">
          <Form.Item name="phone" label="Phone Number">
            <Input prefix={<Phone size={15} />} placeholder="e.g. 9876543210" />
          </Form.Item>
          <Form.Item name="email" label="Email Address">
            <Input prefix={<Mail size={15} />} placeholder="e.g. patient@example.com" />
          </Form.Item>
        </div>
      </FormDrawerSection>

      <FormDrawerSection icon={<MapPin size={13} />} title="Residential Address">
        <div className="ui-form-grid">
          <Form.Item name="address_line_1" label="Address Line 1">
            <Input placeholder="Street, Door No." />
          </Form.Item>
          <Form.Item name="address_line_2" label="Address Line 2">
            <Input placeholder="Area, Landmark" />
          </Form.Item>
        </div>
        <div className="ui-form-grid is-3">
          <Form.Item name="city" label="City">
            <Input placeholder="e.g. Chennai" />
          </Form.Item>
          <Form.Item name="state" label="State">
            <Input placeholder="e.g. Tamil Nadu" />
          </Form.Item>
          <Form.Item name="pincode" label="Pincode">
            <Input placeholder="e.g. 600001" />
          </Form.Item>
        </div>
      </FormDrawerSection>
    </>
  );
}
