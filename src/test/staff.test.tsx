import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import StaffDrawer from '../components/StaffDrawer';
import StaffModal from '../components/StaffModal';
import StaffManagement from '../pages/StaffManagement';
import type { StaffMember } from '../types/staff';
import api from '../utils/api';
import { withPaging } from './paged';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const mockStaffMembers: StaffMember[] = [
  {
    id: 'staff-1',
    staffCode: 'STF-001',
    name: 'Sister Mary Joseph',
    phone: '+91 9876543210',
    email: 'mary.joseph@hospital.com',
    address: '12 Health Colony, Chennai',
    role: 'Senior Nurse',
    hospitalId: 'hosp-1',
    hospitalName: 'Apollo Hospital',
    branchId: 'branch-1',
    branchName: 'Main Campus',
    workDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    joiningDate: '2025-01-15',
    status: 'ACTIVE',
    notes: 'Head of Pediatric ICU',
    documents: [
      {
        id: 'doc-1',
        name: 'Nursing Council Registration',
        documentType: 'CERTIFICATION',
        fileName: 'nursing_license.pdf',
        fileUrl: 'https://r2.storage/staff_documents/staff-1/nursing_license.pdf',
        storageKey: 'staff_documents/staff-1/nursing_license.pdf',
        fileSize: 1024 * 500, // 500 KB
        mimeType: 'application/pdf',
        uploadedAt: '2025-01-15T10:00:00.000Z',
      },
    ],
    createdAt: '2025-01-15T09:00:00.000Z',
    created_at: '2025-01-15T09:00:00.000Z',
    updatedAt: '2025-01-15T09:00:00.000Z',
  },
  {
    id: 'staff-2',
    staffCode: 'STF-002',
    name: 'Rajesh Kumar',
    phone: '+91 9845123456',
    role: 'Lab Technician',
    hospitalId: 'hosp-1',
    hospitalName: 'Apollo Hospital',
    branchId: 'branch-2',
    branchName: 'North Wing',
    workDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    joiningDate: '2025-03-01',
    status: 'INACTIVE',
    documents: [],
    createdAt: '2025-03-01T09:00:00.000Z',
    created_at: '2025-03-01T09:00:00.000Z',
    updatedAt: '2025-03-01T09:00:00.000Z',
  },
];

const mockHospitals = [
  { id: 'hosp-1', name: 'Apollo Hospital', status: 'ACTIVE' },
];

const mockBranches = [
  { id: 'branch-1', hospital_id: 'hosp-1', name: 'Main Campus', status: 'ACTIVE' },
  { id: 'branch-2', hospital_id: 'hosp-1', name: 'North Wing', status: 'ACTIVE' },
];

describe('Staff Management Feature', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders staff list with staff members, roles, branch, and documents', async () => {
    vi.mocked(api.get).mockImplementation(withPaging((url: string) => {
      if (url.includes('staff')) {
        return Promise.resolve({ data: mockStaffMembers });
      }
      return Promise.resolve({ data: [] });
    }));

    renderWithProviders(<StaffManagement />);

    await waitFor(() => {
      expect(screen.getByText('Sister Mary Joseph')).toBeInTheDocument();
      expect(screen.getByText('Rajesh Kumar')).toBeInTheDocument();
    });

    // Check staff codes and roles
    expect(screen.getByText('STF-001')).toBeInTheDocument();
    expect(screen.getAllByText('Senior Nurse').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Lab Technician').length).toBeGreaterThan(0);

    // Check document indicators
    expect(screen.getByText('1 doc')).toBeInTheDocument();
    expect(screen.getByText('No docs')).toBeInTheDocument();

    // Check status badges
    expect(screen.getAllByText('Active').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Inactive').length).toBeGreaterThan(0);
  });

  it("shows today's shift from Shift Management instead of a shift stored on the profile", async () => {
    const shift = { id: 'sh-1', name: 'ICU Day', code: 'ICU', start_time: '07:00:00', end_time: '15:00:00', color_code: '#2563eb' };
    vi.mocked(api.get).mockImplementation(withPaging((url: string) => {
      if (url.startsWith('shifts/users')) {
        return Promise.resolve({
          data: {
            data: {
              users: [
                { user_id: 'u-1', staff_id: 'staff-1', today: { status: 'ASSIGNED', source: 'WEEKLY', conflict: false, assignment_id: 'a-1', shift } },
                { user_id: 'u-2', staff_id: 'staff-2', today: { status: 'UNASSIGNED', source: null, conflict: false, assignment_id: null, shift: null } },
              ],
            },
          },
        });
      }
      // An older API may still send the removed profile field; it must not be shown.
      if (url.includes('staff')) return Promise.resolve({ data: mockStaffMembers.map((s) => ({ ...s, shiftTiming: 'Evening' })) });
      return Promise.resolve({ data: [] });
    }));

    renderWithProviders(<StaffManagement />);

    expect((await screen.findAllByText('ICU Day')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Unassigned').length).toBeGreaterThan(0);
    expect(screen.queryByText('Evening')).not.toBeInTheDocument();
  });

  it('opens staff details drawer with profile, documents list, and download button', async () => {
    const handleClose = vi.fn();
    const handleEdit = vi.fn();
    const handleStatusChange = vi.fn();
    const handleRefresh = vi.fn();

    renderWithProviders(
      <StaffDrawer
        todayShift={{
          status: 'ASSIGNED',
          source: 'WEEKLY',
          conflict: false,
          assignment_id: 'a-1',
          shift: { id: 'sh-1', name: 'ICU Day', code: 'ICU', start_time: '07:00:00', end_time: '15:00:00', color_code: '#2563eb' },
        }}
        staff={mockStaffMembers[0]!}
        onClose={handleClose}
        onEdit={handleEdit}
        onStatusChange={handleStatusChange}
        onRefresh={handleRefresh}
      />
    );

    expect(screen.getByText('Staff member')).toBeInTheDocument();
    expect(screen.getByText('Sister Mary Joseph', { selector: '.sd-name' })).toBeInTheDocument();
    expect(screen.getByText('STF-001')).toBeInTheDocument();
    expect(screen.getByText('Head of Pediatric ICU')).toBeInTheDocument();
    expect(screen.getByText('ICU Day')).toBeInTheDocument();

    // Check document title and download button
    expect(screen.getByText('Nursing Council Registration')).toBeInTheDocument();
    const downloadLink = screen.getByTitle('Download Document');
    expect(downloadLink).toBeInTheDocument();
    expect(downloadLink.getAttribute('href')).toContain('documents/doc-1/download');
  });

  it('lays the staff drawer out with a section menu and flags missing details', () => {
    const onEdit = vi.fn();
    renderWithProviders(
      <StaffDrawer
        staff={{ ...mockStaffMembers[0]!, phone: '', documents: [] }}
        onClose={vi.fn()}
        onEdit={onEdit}
        onStatusChange={vi.fn()}
        onRefresh={vi.fn()}
      />,
    );

    const drawer = within(screen.getByRole('dialog', { name: 'Sister Mary Joseph' }));
    expect(drawer.getByText('Apollo Hospital · Main Campus', { selector: '.sd-fact' })).toBeInTheDocument();
    const menu = within(drawer.getByRole('navigation', { name: 'Staff member sections' }));
    expect(menu.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Overview',
      'Work',
      'Documents0',
      'Record',
    ]);
    const attention = within(drawer.getByRole('region', { name: 'Needs attention' }));
    expect(attention.getByText('2 items need attention')).toBeInTheDocument();
    expect(attention.getByText('No documents uploaded')).toBeInTheDocument();
    // The documents entry gets marked when the attention link scrolls to the upload form.
    fireEvent.click(attention.getByRole('button', { name: 'Upload' }));
    expect(menu.getByRole('button', { name: /Documents/ })).toHaveAttribute('aria-current', 'true');
    fireEvent.click(attention.getByRole('button', { name: 'Add phone' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(drawer.getByRole('link', { name: /Send an email/ })).toHaveAttribute('href', expect.stringMatching(/^mailto:/));
  });

  it('allows activating and deactivating staff profiles from drawer', async () => {
    vi.mocked(api.patch).mockResolvedValue({ data: { status: 'success' } });

    const handleClose = vi.fn();
    const handleEdit = vi.fn();
    const handleStatusChange = vi.fn();
    const handleRefresh = vi.fn();

    renderWithProviders(
      <StaffDrawer
        staff={mockStaffMembers[0]!} // ACTIVE
        onClose={handleClose}
        onEdit={handleEdit}
        onStatusChange={handleStatusChange}
        onRefresh={handleRefresh}
      />
    );

    const deactivateBtn = screen.getByText('Deactivate');
    fireEvent.click(deactivateBtn);

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('staff/staff-1/status', { status: 'INACTIVE' });
      expect(handleStatusChange).toHaveBeenCalledWith(mockStaffMembers[0], 'INACTIVE');
    });
  });

  it('allows uploading a new document in staff drawer to R2 storage', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { status: 'success' } });

    const handleClose = vi.fn();
    const handleEdit = vi.fn();
    const handleStatusChange = vi.fn();
    const handleRefresh = vi.fn();

    renderWithProviders(
      <StaffDrawer
        staff={mockStaffMembers[0]!}
        onClose={handleClose}
        onEdit={handleEdit}
        onStatusChange={handleStatusChange}
        onRefresh={handleRefresh}
      />
    );

    const docTitleInput = screen.getByPlaceholderText(/e\.g\. Nursing Council License/i);
    fireEvent.change(docTitleInput, { target: { value: 'BLS CPR Certification' } });

    const fileInput = screen.getByLabelText(/File \(PDF, PNG, JPG, DOCX\)/i);
    const mockFile = new File(['dummy-content'], 'bls_cert.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [mockFile] } });

    const uploadBtn = screen.getByText('Upload Document');
    fireEvent.click(uploadBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        'staff/staff-1/documents',
        expect.any(FormData),
        expect.objectContaining({
          headers: { 'Content-Type': 'multipart/form-data' },
        })
      );
      expect(handleRefresh).toHaveBeenCalled();
    });
  });

  it('creates a new staff member through StaffModal with role and branch, without a shift choice', async () => {
    vi.mocked(api.get).mockImplementation(withPaging((url: string) => {
      if (url.includes('hospitals')) return Promise.resolve({ data: mockHospitals });
      if (url.includes('branches')) return Promise.resolve({ data: mockBranches });
      return Promise.resolve({ data: [] });
    }));
    vi.mocked(api.post).mockResolvedValue({ data: { data: { id: 'new-staff-1' } } });

    const handleClose = vi.fn();
    const handleSave = vi.fn();

    renderWithProviders(
      <StaffModal
        isOpen={true}
        staff={null}
        onClose={handleClose}
        onSave={handleSave}
      />
    );

    expect(screen.getByText('Add New Hospital Staff')).toBeInTheDocument();

    // Fill form
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Sister Mary Joseph/i), {
      target: { value: 'Anand Kumar' },
    });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. \+91 98765 43210/i), {
      target: { value: '+91 9123456780' },
    });

    // Select role
    const roleSelect = screen.getByLabelText(/Staff Role/i);
    fireEvent.change(roleSelect, { target: { value: 'Receptionist' } });

    // Shifts are assigned in Shift Management, not here
    expect(screen.queryByLabelText(/Shift Timing/i)).not.toBeInTheDocument();

    // Submit form
    const submitBtn = screen.getByText('Register Staff');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('staff', expect.objectContaining({
        name: 'Anand Kumar',
        phone: '+91 9123456780',
        role: 'Receptionist',
      }));
      expect(vi.mocked(api.post).mock.calls[0]?.[1]).not.toHaveProperty('shiftTiming');
      expect(handleSave).toHaveBeenCalled();
      expect(handleClose).toHaveBeenCalled();
    });
  });

  it('allows staging multiple documents with Add Document button and uploads them on staff creation', async () => {
    vi.mocked(api.get).mockImplementation(withPaging((url: string) => {
      if (url.includes('hospitals')) return Promise.resolve({ data: mockHospitals });
      if (url.includes('branches')) return Promise.resolve({ data: mockBranches });
      return Promise.resolve({ data: [] });
    }));
    vi.mocked(api.post).mockImplementation((url: string) => {
      if (url === 'staff') {
        return Promise.resolve({ data: { data: { id: 'new-staff-2' } } });
      }
      return Promise.resolve({ data: { status: 'success' } });
    });

    const handleClose = vi.fn();
    const handleSave = vi.fn();

    renderWithProviders(
      <StaffModal
        isOpen={true}
        staff={null}
        onClose={handleClose}
        onSave={handleSave}
      />
    );

    // Fill basic details
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Sister Mary Joseph/i), {
      target: { value: 'Priya Sharma' },
    });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. \+91 98765 43210/i), {
      target: { value: '+91 9876500000' },
    });

    const docTitleInput = screen.getByPlaceholderText(/e\.g\. Nursing Registration Certificate/i) as HTMLInputElement;
    const fileInput = document.getElementById('staff-document-file-input') as HTMLInputElement;

    // 1. Stage First Document
    fireEvent.change(docTitleInput, { target: { value: 'Aadhaar Card Copy' } });
    const mockFile1 = new File(['dummy-id'], 'aadhaar.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [mockFile1] } });

    const addDocBtn = screen.getByText('Add Document');
    fireEvent.click(addDocBtn);

    expect(screen.getByText('Documents to Upload (1)')).toBeInTheDocument();
    expect(screen.getByText('Aadhaar Card Copy')).toBeInTheDocument();

    // 2. Stage Second Document
    fireEvent.change(docTitleInput, { target: { value: 'Nursing Degree Certificate' } });
    const mockFile2 = new File(['dummy-cert'], 'degree.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [mockFile2] } });
    fireEvent.click(addDocBtn);

    expect(screen.getByText('Documents to Upload (2)')).toBeInTheDocument();
    expect(screen.getByText('Nursing Degree Certificate')).toBeInTheDocument();

    // 3. Register Staff
    const submitBtn = screen.getByText('Register Staff');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('staff', expect.objectContaining({
        name: 'Priya Sharma',
        phone: '+91 9876500000',
      }));
      expect(api.post).toHaveBeenCalledWith(
        'staff/new-staff-2/documents',
        expect.any(FormData),
        expect.objectContaining({
          headers: { 'Content-Type': 'multipart/form-data' },
        })
      );
      // Both documents uploaded
      const documentCalls = vi.mocked(api.post).mock.calls.filter(call => call[0] === 'staff/new-staff-2/documents');
      expect(documentCalls.length).toBe(2);
      expect(handleSave).toHaveBeenCalled();
      expect(handleClose).toHaveBeenCalled();
    });
  });

  it('validates fields by type and prevents typing numbers and special characters in name', async () => {
    vi.mocked(api.get).mockImplementation(withPaging((url: string) => {
      if (url.includes('hospitals')) return Promise.resolve({ data: mockHospitals });
      if (url.includes('branches')) return Promise.resolve({ data: mockBranches });
      return Promise.resolve({ data: [] });
    }));

    const handleClose = vi.fn();
    const handleSave = vi.fn();

    renderWithProviders(
      <StaffModal
        isOpen={true}
        staff={null}
        onClose={handleClose}
        onSave={handleSave}
      />
    );

    const nameInput = screen.getByPlaceholderText(/e\.g\. Sister Mary Joseph/i) as HTMLInputElement;
    const phoneInput = screen.getByPlaceholderText(/e\.g\. \+91 98765 43210/i) as HTMLInputElement;
    const emailInput = screen.getByPlaceholderText(/e\.g\. staff@hospital\.com/i) as HTMLInputElement;

    // 1. Verify name field strips numbers and special characters
    fireEvent.change(nameInput, { target: { value: 'Sister123!@# Mary456$%^' } });
    expect(nameInput.value).toBe('Sister Mary');

    // 2. Verify phone field strips letters and disallowed symbols
    fireEvent.change(phoneInput, { target: { value: 'abc98765xyz!@#43210' } });
    expect(phoneInput.value).toBe('9876543210');

    // 3. Test empty name validation
    fireEvent.change(nameInput, { target: { value: '' } });
    fireEvent.blur(nameInput);
    expect(screen.getByText('Staff full name is required.')).toBeInTheDocument();

    // 4. Test phone length validation (less than 10 digits)
    fireEvent.change(phoneInput, { target: { value: '12345' } });
    fireEvent.blur(phoneInput);
    expect(screen.getByText('Phone number must contain at least 10 digits.')).toBeInTheDocument();

    // 5. Test email format validation
    fireEvent.change(emailInput, { target: { value: 'invalid-email-format' } });
    fireEvent.blur(emailInput);
    expect(screen.getByText(/Please enter a valid email address/i)).toBeInTheDocument();

    // 6. Attempt form submission with invalid fields
    const submitBtn = screen.getByText('Register Staff');
    fireEvent.click(submitBtn);

    // Should NOT call api.post and NOT save
    expect(api.post).not.toHaveBeenCalledWith('staff', expect.anything());
    expect(handleSave).not.toHaveBeenCalled();
  });

  it('validates Document Title', async () => {
    vi.mocked(api.get).mockImplementation(withPaging((url: string) => {
      if (url.includes('hospitals')) return Promise.resolve({ data: mockHospitals });
      if (url.includes('branches')) return Promise.resolve({ data: mockBranches });
      return Promise.resolve({ data: [] });
    }));

    const handleClose = vi.fn();
    const handleSave = vi.fn();

    renderWithProviders(
      <StaffModal
        isOpen={true}
        staff={null}
        onClose={handleClose}
        onSave={handleSave}
      />
    );

    const docTitleInput = screen.getByPlaceholderText(/e\.g\. Nursing Registration Certificate/i) as HTMLInputElement;

    // Type disallowed symbols into document title
    fireEvent.change(docTitleInput, { target: { value: 'Medical<Licence>*?:' } });
    expect(docTitleInput.value).toBe('MedicalLicence');

    // Test document title without letters (e.g. only numbers)
    fireEvent.change(docTitleInput, { target: { value: '12345' } });
    fireEvent.blur(docTitleInput);
    expect(screen.getByText(/Document title must contain at least one letter/i)).toBeInTheDocument();
  });

  it('allows selecting work days and presets in StaffModal and submits workDays in payload', async () => {
    vi.mocked(api.get).mockImplementation(withPaging((url: string) => {
      if (url.includes('hospitals')) return Promise.resolve({ data: mockHospitals });
      if (url.includes('branches')) return Promise.resolve({ data: mockBranches });
      return Promise.resolve({ data: [] });
    }));
    vi.mocked(api.post).mockResolvedValue({ data: { data: { id: 'new-staff-3' } } });

    const handleClose = vi.fn();
    const handleSave = vi.fn();

    renderWithProviders(
      <StaffModal
        isOpen={true}
        staff={null}
        onClose={handleClose}
        onSave={handleSave}
      />
    );

    // Verify Work Days header and default presets exist
    expect(screen.getByText('Work Days')).toBeInTheDocument();
    expect(screen.getByText('Mon - Fri')).toBeInTheDocument();
    expect(screen.getByText('Mon - Sat')).toBeInTheDocument();
    expect(screen.getByText('All 7 Days')).toBeInTheDocument();
    expect(screen.getByText('Weekend')).toBeInTheDocument();

    // Fill minimum required fields
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Sister Mary Joseph/i), {
      target: { value: 'Karthik Raja' },
    });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. \+91 98765 43210/i), {
      target: { value: '+91 9876543211' },
    });

    // Click "Mon - Sat" preset
    fireEvent.click(screen.getByText('Mon - Sat'));

    // Submit form
    const submitBtn = screen.getByText('Register Staff');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('staff', expect.objectContaining({
        name: 'Karthik Raja',
        phone: '+91 9876543211',
        workDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      }));
      expect(handleSave).toHaveBeenCalled();
      expect(handleClose).toHaveBeenCalled();
    });
  });

  it('renders work days in StaffDrawer details view', async () => {
    const handleClose = vi.fn();
    const handleEdit = vi.fn();
    const handleStatusChange = vi.fn();
    const handleRefresh = vi.fn();

    renderWithProviders(
      <StaffDrawer
        staff={mockStaffMembers[0]!}
        onClose={handleClose}
        onEdit={handleEdit}
        onStatusChange={handleStatusChange}
        onRefresh={handleRefresh}
      />
    );

    expect(screen.getByText('Work days')).toBeInTheDocument();
    expect(screen.getByText('Mon - Fri (Weekdays)')).toBeInTheDocument();
  });

  it('opens delete confirmation modal instead of alert when deleting staff and deletes on confirm', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm');
    vi.mocked(api.get).mockImplementation(withPaging((url: string) => {
      if (url.includes('staff')) {
        return Promise.resolve({ data: mockStaffMembers });
      }
      return Promise.resolve({ data: [] });
    }));
    vi.mocked(api.delete).mockResolvedValue({ data: { success: true } });

    renderWithProviders(<StaffManagement />);

    await waitFor(() => {
      expect(screen.getByText('Sister Mary Joseph')).toBeInTheDocument();
    });

    // Open row action menu for first staff member
    const actionBtns = screen.getAllByRole('button', { name: /Actions for/i });
    expect(actionBtns.length).toBeGreaterThan(0);
    fireEvent.click(actionBtns[0]!);

    // Click "Delete Staff Member"
    const deleteMenuItem = await screen.findByText('Delete Staff Member');
    fireEvent.click(deleteMenuItem);

    // Verify window.confirm was NOT called (we use a modal instead of alert)
    expect(confirmSpy).not.toHaveBeenCalled();

    // Verify modal is displayed with confirmation details
    expect(screen.getByText('Permanently remove staff record and permissions')).toBeInTheDocument();
    expect(screen.getByText(/Are you sure you want to delete/i)).toBeInTheDocument();

    // Confirm deletion inside the modal
    const confirmDeleteBtn = screen.getByRole('button', { name: 'Delete Staff Member' });
    fireEvent.click(confirmDeleteBtn);

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith('staff/staff-1', {
        params: expect.objectContaining({ paged: 'true', page: 1 }),
      });
    });

    confirmSpy.mockRestore();
  });

  it('opens delete document modal instead of alert in StaffDrawer and deletes on confirm', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm');
    vi.mocked(api.delete).mockResolvedValue({ data: { success: true } });

    const handleClose = vi.fn();
    const handleEdit = vi.fn();
    const handleStatusChange = vi.fn();
    const handleRefresh = vi.fn();

    renderWithProviders(
      <StaffDrawer
        staff={mockStaffMembers[0]!}
        onClose={handleClose}
        onEdit={handleEdit}
        onStatusChange={handleStatusChange}
        onRefresh={handleRefresh}
      />
    );

    // Click delete document icon
    const deleteDocBtn = screen.getByTitle('Delete Document');
    fireEvent.click(deleteDocBtn);

    // Verify window.confirm was NOT called
    expect(confirmSpy).not.toHaveBeenCalled();

    // Verify document delete modal is displayed
    expect(screen.getAllByText('Delete Document').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Are you sure you want to permanently delete/i)).toBeInTheDocument();

    // Click Delete Permanently in modal
    const confirmDeleteBtn = screen.getByRole('button', { name: 'Delete Permanently' });
    fireEvent.click(confirmDeleteBtn);

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith('staff/staff-1/documents/doc-1');
      expect(handleRefresh).toHaveBeenCalled();
    });

    confirmSpy.mockRestore();
  });

  it('renders all 5 structured address fields in StaffModal', async () => {
    vi.mocked(api.get).mockImplementation(withPaging(() => Promise.resolve({ data: [] })));

    renderWithProviders(
      <StaffModal
        isOpen={true}
        onClose={vi.fn()}
        staff={null}
        onSave={vi.fn()}
      />
    );

    expect(screen.getByText('Residential / Postal Address')).toBeInTheDocument();
    expect(screen.getByLabelText(/Address Line 1/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Address Line 2 \(Optional\)/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/City \/ Town/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/State \/ Province/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Pincode \/ Postal Code/i)).toBeInTheDocument();
  });

  it('submits multiple address fields when creating staff', async () => {
    vi.mocked(api.get).mockImplementation(withPaging(() => Promise.resolve({ data: [] })));
    vi.mocked(api.post).mockResolvedValue({ data: { status: 'success', data: { id: 'staff-999' } } });

    const handleSave = vi.fn();

    renderWithProviders(
      <StaffModal
        isOpen={true}
        onClose={vi.fn()}
        staff={null}
        onSave={handleSave}
      />
    );

    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Sister Mary Joseph/i), {
      target: { value: 'Kavitha Raman' },
    });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. \+91 98765 43210/i), {
      target: { value: '+91 9876543210' },
    });

    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 12\/B Health Colony/i), {
      target: { value: '12 Health Colony' },
    });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Opp\. Apollo Hospital/i), {
      target: { value: 'Block A, Flat 4' },
    });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Chennai/i), {
      target: { value: 'Chennai' },
    });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. Tamil Nadu/i), {
      target: { value: 'Tamil Nadu' },
    });
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 600006/i), {
      target: { value: '600028' },
    });

    const submitBtn = screen.getByRole('button', { name: /Register Staff/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('staff', expect.objectContaining({
        name: 'Kavitha Raman',
        phone: '+91 9876543210',
        address_line_1: '12 Health Colony',
        address_line_2: 'Block A, Flat 4',
        city: 'Chennai',
        state: 'Tamil Nadu',
        pincode: '600028',
        address: '12 Health Colony, Block A, Flat 4, Chennai, Tamil Nadu, 600028',
      }));
      expect(handleSave).toHaveBeenCalled();
    });
  });
});
