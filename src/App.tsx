import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router';

import Login from './pages/Login';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import ClientLogin from './pages/ClientLogin';
import Dashboard from './pages/Dashboard';
import DashboardOverviewPage from './pages/DashboardOverviewPage';
import ClientDashboard from './pages/ClientDashboard';
import Branches from './pages/Branches';
import Doctors from './pages/Doctors';
import DoctorProfilePage from './pages/DoctorProfilePage';
import DoctorAvailabilityPage from './pages/DoctorAvailabilityPage';
import Users from './pages/Users';
import Patients from './pages/Patients';
import ExistingPatientsPage from './pages/ExistingPatientsPage';
import PatientDetailPage from './pages/PatientDetailPage';
import PatientFormPage from './pages/PatientFormPage';
import PatientTimelinesPage from './pages/PatientTimelinesPage';
import PatientTimelineDetailPage from './pages/PatientTimelineDetailPage';
import MedicalRecordsPage from './features/medical_records/pages/MedicalRecordsPage';
import Appointments from './pages/Appointments';
import DoctorTodayAppointments from './pages/DoctorTodayAppointments';
import Pharmacy from './pages/Pharmacy';
import MedicineInventory from './pages/MedicineInventory';
import ReduceMedicineManagement from './pages/ReduceMedicineManagement';
import MedicinePackages from './pages/MedicinePackages';
import OrdersPage from './features/orders/pages/OrdersPage';
import PrescriptionsPage from './features/prescriptions/pages/PrescriptionsPage';
import Labs from './pages/Labs';
import LabServices from './pages/LabServices';
import LinkedMedicals from './pages/LinkedMedicals';
import Referrals from './pages/Referrals';
import AllianceDoctorsPage from './pages/AllianceDoctorsPage';
import ClientPortals from './pages/ClientPortals';
import Roles from './pages/Roles';
import StaffManagement from './pages/StaffManagement';
import SidebarLayout from './components/SidebarLayout';
import ClientPortalLayout, { ClientPermissionGate } from './components/ClientPortalLayout';
import LabClientLayout from './components/LabClientLayout';

import LabDashboardPage from './pages/client/LabDashboardPage';
import LabProfilePage from './pages/client/LabProfilePage';
import LabServicesPage from './pages/client/LabServicesPage';
import LabAccountPage from './pages/client/LabAccountPage';
import LabChangePasswordPage from './pages/client/LabChangePasswordPage';
import LabReportsPage from './pages/client/LabReportsPage';
import LabUpcomingTestsPage from './pages/client/LabUpcomingTestsPage';

import SupportCenterPage from './features/support/pages/SupportCenterPage';
import ChatPage from './pages/ChatPage';
import { ReviewsManagementPage } from './features/reviews/pages/ReviewsManagementPage';
import SettingsPage from './pages/SettingsPage';
import NotificationsPage from './features/notifications/pages/NotificationsPage';
import AdminAttendancePage from './pages/attendance/AdminAttendancePage';
import DoctorAttendancePage from './pages/attendance/DoctorAttendancePage';
import StaffAttendancePage from './pages/attendance/StaffAttendancePage';
import { isDoctorRole, isPatientRole, ModuleRouteGuard } from './context/PermissionContext';
import BedBookingsPage from './features/wards/pages/BedBookingsPage';
import BedsPage from './features/wards/pages/BedsPage';
import RoomsPage from './features/wards/pages/RoomsPage';
import { LocationManagementPage } from './features/locations/pages/LocationManagementPage';
import PatientPortalLayout from './components/PatientPortalLayout';
import PatientDashboardPage from './pages/patient/PatientDashboardPage';
import PatientProfilePage from './pages/patient/PatientProfilePage';
import PatientDoctorsPage from './pages/patient/PatientDoctorsPage';
import PatientBookAppointmentPage from './pages/patient/PatientBookAppointmentPage';
import PatientAppointmentsPage from './pages/patient/PatientAppointmentsPage';
import PatientPrescriptionsPage from './pages/patient/PatientPrescriptionsPage';
import PatientPrescriptionViewPage from './pages/patient/PatientPrescriptionViewPage';
import PatientMedicalRecordsPage from './pages/patient/PatientMedicalRecordsPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const token = localStorage.getItem('adminToken');
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  const role = localStorage.getItem('adminRole');
  if (isPatientRole(role)) {
    return <Navigate to="/patient/dashboard" replace />;
  }
  return <>{children}</>;
}

/**
 * A doctor's own profile ("My Profile") is personal account data served by /doctors/me,
 * not the Doctors module, so it stays reachable whatever modules the Doctor role has.
 * Other roles still need the Doctors module to open it.
 */
function DoctorSelfProfileRoute({ children }: { children: React.ReactNode }) {
  if (isDoctorRole(localStorage.getItem('adminRole'))) {
    return <>{children}</>;
  }
  return (
    <ModuleRouteGuard module="DOCTORS" title="Doctor Profile">
      {children}
    </ModuleRouteGuard>
  );
}

/** Guard for Patient Portal routes (requires valid session with Patient role) */
function PatientProtectedRoute({ children }: { children: React.ReactNode }) {
  const token = localStorage.getItem('adminToken');
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  const role = localStorage.getItem('adminRole');
  if (!isPatientRole(role)) {
    return <Navigate to={isDoctorRole(role) ? '/doctor/profile' : '/'} replace />;
  }
  return <>{children}</>;
}

/** Guard for Lab Client Portal routes with first-time password enforcement */
function LabClientProtectedRoute({ children }: { children: React.ReactNode }) {
  const rawToken = localStorage.getItem('labClientToken');
  const token = rawToken && rawToken !== 'null' && rawToken !== 'undefined' ? rawToken : null;
  const location = useLocation();

  if (!token) {
    if (rawToken) localStorage.removeItem('labClientToken');
    return <Navigate to="/client/login" replace />;
  }

  const userStr = localStorage.getItem('labClientUser');
  if (userStr) {
    try {
      const user = JSON.parse(userStr);
      if (user.must_change_password && location.pathname !== '/client/change-password') {
        return <Navigate to="/client/change-password" replace />;
      }
    } catch { }
  }

  return <>{children}</>;
}

/** Guard for External Client / Partner Portal routes (legacy) */
function ClientProtectedRoute({ children }: { children: React.ReactNode }) {
  const rawPartner = localStorage.getItem('clientPortalToken');
  const rawLab = localStorage.getItem('labClientToken');
  const partner = rawPartner && rawPartner !== 'null' && rawPartner !== 'undefined' ? rawPartner : null;
  const lab = rawLab && rawLab !== 'null' && rawLab !== 'undefined' ? rawLab : null;
  if (!partner && !lab) {
    return <Navigate to="/client/login" replace />;
  }
  return <>{children}</>;
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Admin Portal Authentication */}
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        {/* Client Portal Authentication (Unique Dedicated URLs) */}
        <Route path="/client/login" element={<ClientLogin />} />
        <Route path="/portal/login" element={<ClientLogin />} />
        <Route path="/client-login" element={<ClientLogin />} />

        {/* Dedicated Lab Client Portal Routes */}
        <Route
          path="/client"
          element={
            <LabClientProtectedRoute>
              <LabClientLayout />
            </LabClientProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/client/dashboard" replace />} />
          <Route path="dashboard" element={<LabDashboardPage />} />
          <Route path="upcoming-tests" element={<LabUpcomingTestsPage />} />
          <Route path="upcoming" element={<Navigate to="/client/upcoming-tests" replace />} />
          <Route path="reports" element={<LabReportsPage />} />
          <Route path="profile" element={<LabProfilePage />} />
          <Route path="services" element={<LabServicesPage />} />
          <Route path="account" element={<LabAccountPage />} />
          <Route path="change-password" element={<LabChangePasswordPage />} />
        </Route>

        {/* Dedicated Patient Portal Routes */}
        <Route
          path="/patient"
          element={
            <PatientProtectedRoute>
              <PatientPortalLayout />
            </PatientProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/patient/dashboard" replace />} />
          <Route
            path="dashboard"
            element={
              <ModuleRouteGuard module="DASHBOARD" title="Patient Dashboard" fallbackSlugs={['APPOINTMENTS', 'DOCTORS']}>
                <PatientDashboardPage />
              </ModuleRouteGuard>
            }
          />
          {/* Personal account data, like a doctor's own profile, so it needs no module. */}
          <Route path="profile" element={<PatientProfilePage />} />
          <Route
            path="doctors"
            element={
              <ModuleRouteGuard module="DOCTORS" title="Doctors" fallbackSlugs={['APPOINTMENTS']}>
                <PatientDoctorsPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="doctors/:doctorId"
            element={
              <ModuleRouteGuard module="AVAILABILITY" title="Availability & Slots" fallbackSlugs={['DOCTORS', 'APPOINTMENTS']}>
                <PatientBookAppointmentPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="appointments"
            element={
              <ModuleRouteGuard module="APPOINTMENTS" title="My Appointments">
                <PatientAppointmentsPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="prescriptions"
            element={
              <ModuleRouteGuard module="PRESCRIPTIONS" title="My Prescriptions" fallbackSlugs={['APPOINTMENTS']}>
                <PatientPrescriptionsPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="prescriptions/:prescriptionId"
            element={
              <ModuleRouteGuard module="PRESCRIPTIONS" title="Prescription Preview" fallbackSlugs={['APPOINTMENTS']}>
                <PatientPrescriptionViewPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="medical-records"
            element={
              <ModuleRouteGuard module="MEDICAL_RECORDS" title="Medical Records" fallbackSlugs={['PRESCRIPTIONS', 'APPOINTMENTS']}>
                <PatientMedicalRecordsPage />
              </ModuleRouteGuard>
            }
          />
        </Route>

        {/* Protected Admin Portal routes wrapped in Top Navigation Layout */}
        <Route
          element={
            <ProtectedRoute>
              <SidebarLayout />
            </ProtectedRoute>
          }
        >
          {/* Dashboard Module */}
          <Route path="/" element={<DashboardOverviewPage />} />
          <Route path="/dashboard" element={<DashboardOverviewPage />} />

          {/* Network Modules */}
          <Route
            path="/hospitals"
            element={
              <ModuleRouteGuard module="HOSPITALS" title="Hospitals">
                <Dashboard />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/branches"
            element={
              <ModuleRouteGuard module="BRANCHES" title="Hospital Branches">
                <Branches />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/rooms"
            element={
              <ModuleRouteGuard module="ROOMS" title="Room Management">
                <RoomsPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/beds"
            element={
              <ModuleRouteGuard module="BEDS" title="Bed Management">
                <BedsPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/bed-bookings"
            element={
              <ModuleRouteGuard module="BED_BOOKINGS" title="Bed Booking">
                <BedBookingsPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/labs"
            element={
              <ModuleRouteGuard module="LABS" title="Linked Labs">
                <Labs />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/linked-medicals"
            element={
              <ModuleRouteGuard module="LINKED_MEDICALS" title="Linked Medicals">
                <LinkedMedicals />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/referrals"
            element={
              <ModuleRouteGuard module="REFERRALS" title="Referrals">
                <Referrals />
              </ModuleRouteGuard>
            }
          />
          <Route path="/referral" element={<Navigate to="/referrals" replace />} />
          <Route
            path="/alliances/doctors"
            element={
              <ModuleRouteGuard
                module="ALLIANCE_DOCTORS"
                fallbackSlugs={['DOCTORS', 'HOSPITALS']}
                title="Alliances – Doctor Management"
              >
                <AllianceDoctorsPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/alliance-doctors"
            element={<Navigate to="/alliances/doctors" replace />}
          />

          {/* Clinical Modules */}
          <Route
            path="/doctor/profile"
            element={
              <DoctorSelfProfileRoute>
                <DoctorProfilePage />
              </DoctorSelfProfileRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <DoctorSelfProfileRoute>
                <DoctorProfilePage />
              </DoctorSelfProfileRoute>
            }
          />
          <Route
            path="/doctors"
            element={
              <ModuleRouteGuard module="DOCTORS" title="Doctors">
                <Doctors />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/availability"
            element={
              <ModuleRouteGuard module="AVAILABILITY" title="Availability & Slots">
                <DoctorAvailabilityPage />
              </ModuleRouteGuard>
            }
          />
          <Route path="/doctor-availability" element={<Navigate to="/availability" replace />} />
          <Route
            path="/locations"
            element={
              <ModuleRouteGuard module="LOCATIONS" title="Location Management" fallbackSlugs={['DOCTORS']}>
                <LocationManagementPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/locations/:doctorId"
            element={
              <ModuleRouteGuard module="LOCATIONS" title="Location Management" fallbackSlugs={['DOCTORS']}>
                <LocationManagementPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/patients"
            element={
              <ModuleRouteGuard module="PATIENTS" title="Patients">
                <Patients />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/existing-patients"
            element={
              <ModuleRouteGuard module="PATIENTS" title="Existing Patients">
                <ExistingPatientsPage />
              </ModuleRouteGuard>
            }
          />
          <Route path="/patients/existing" element={<Navigate to="/existing-patients" replace />} />
          <Route
            path="/patients/new"
            element={
              <ModuleRouteGuard module="PATIENTS" title="New Patient">
                <PatientFormPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/patients/:patientId/edit"
            element={
              <ModuleRouteGuard module="PATIENTS" title="Edit Patient">
                <PatientFormPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/patients/:patientId"
            element={
              <ModuleRouteGuard module="PATIENTS" title="Patient Details">
                <PatientDetailPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/patient-timelines"
            element={
              <ModuleRouteGuard module="PATIENT_TIMELINES" title="Patient Timelines" fallbackSlugs={['PATIENTS']}>
                <PatientTimelinesPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/patient-timelines/:patientId"
            element={
              <ModuleRouteGuard module="PATIENT_TIMELINES" title="Patient Timelines" fallbackSlugs={['PATIENTS']}>
                <PatientTimelineDetailPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/medical-records"
            element={
              <ModuleRouteGuard module="MEDICAL_RECORDS" title="Medical Records" fallbackSlugs={['PATIENTS']}>
                <MedicalRecordsPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/medical-records/:patientId"
            element={
              <ModuleRouteGuard module="MEDICAL_RECORDS" title="Medical Records" fallbackSlugs={['PATIENTS']}>
                <MedicalRecordsPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/appointments"
            element={
              <ModuleRouteGuard module="APPOINTMENTS" title="Appointments">
                <Appointments />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/appointments/today"
            element={
              <ModuleRouteGuard module="TODAYS_SCHEDULE" title="Today's Schedule">
                <DoctorTodayAppointments />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/reviews"
            element={
              <ModuleRouteGuard module="REVIEWS" title="Ratings & Reviews">
                <ReviewsManagementPage />
              </ModuleRouteGuard>
            }
          />

          {/* Operations Modules */}
          <Route
            path="/pharmacy"
            element={
              <ModuleRouteGuard module="PHARMACY" title="Pharmacy">
                <Pharmacy />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/inventory"
            element={
              <ModuleRouteGuard module="INVENTORY" title="Medicine Inventory">
                <MedicineInventory />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/reduce-medicine"
            element={
              <ModuleRouteGuard module="INVENTORY" title="Reduce Medicine Management">
                <ReduceMedicineManagement />
              </ModuleRouteGuard>
            }
          />
          <Route path="/inventory/reduce" element={<Navigate to="/reduce-medicine" replace />} />
          <Route
            path="/prescriptions"
            element={
              <ModuleRouteGuard module="PRESCRIPTIONS" title="Prescriptions">
                <PrescriptionsPage />
              </ModuleRouteGuard>
            }
          />
          <Route path="/medicine-package" element={<Navigate to="/medicine-packages" replace />} />
          <Route
            path="/medicine-packages"
            element={
              <ModuleRouteGuard module="MEDICINE_PACKAGES" title="Medicine Packages">
                <MedicinePackages />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/packages"
            element={
              <ModuleRouteGuard module="MEDICINE_PACKAGES" title="Medicine Packages">
                <MedicinePackages />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/orders"
            element={
              <ModuleRouteGuard module="ORDERS" title="Pharmacy Orders">
                <OrdersPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/lab-services"
            element={
              <ModuleRouteGuard module="LAB_SERVICES" title="Lab Services">
                <LabServices />
              </ModuleRouteGuard>
            }
          />

          {/* Administration Modules */}
          <Route
            path="/users"
            element={
              <ModuleRouteGuard module="USERS" title="User Accounts">
                <Users />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/staff"
            element={
              <ModuleRouteGuard module="STAFF" title="Staff Management">
                <StaffManagement />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/attendance"
            element={
              <ModuleRouteGuard module="ATTENDANCE" title="Attendance & Shifts" fallbackSlugs={['STAFF', 'USERS']}>
                <AdminAttendancePage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/doctor/attendance"
            element={
              <ModuleRouteGuard module="DOCTOR_ATTENDANCE" title="Doctor Attendance" fallbackSlugs={['ATTENDANCE']}>
                <DoctorAttendancePage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/my-attendance"
            element={<StaffAttendancePage />}
          />
          <Route
            path="/staff/attendance"
            element={<StaffAttendancePage />}
          />
          <Route
            path="/roles"
            element={
              <ModuleRouteGuard module="ROLES" title="Roles & Permissions">
                <Roles />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/client-portals"
            element={
              <ModuleRouteGuard module="CLIENT_PORTALS" title="Client Portals">
                <ClientPortals />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/settings"
            element={
              <ModuleRouteGuard module="SETTINGS" title="Settings" fallbackSlugs={['USERS', 'ROLES']}>
                <SettingsPage />
              </ModuleRouteGuard>
            }
          />

          {/* Everyone signed in sees their own notifications; no module permission needed. */}
          <Route path="/notifications" element={<NotificationsPage />} />

          {/* Support Modules */}
          <Route
            path="/support"
            element={
              <ModuleRouteGuard module="PATIENT_SUPPORT" title="Patient Support" fallbackSlugs={['SUPPORT']}>
                <SupportCenterPage defaultUserType="PATIENT" />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/doctor-support"
            element={
              <ModuleRouteGuard module="DOCTOR_SUPPORT" title="Doctor Support" fallbackSlugs={['SUPPORT']}>
                <SupportCenterPage defaultUserType="DOCTOR" />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/support/chat"
            element={
              <ModuleRouteGuard module="CHAT" title="Chat" fallbackSlugs={['SUPPORT', 'PATIENT_SUPPORT', 'DOCTOR_SUPPORT']}>
                <ChatPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/chat"
            element={
              <ModuleRouteGuard module="CHAT" title="Chat" fallbackSlugs={['SUPPORT', 'PATIENT_SUPPORT', 'DOCTOR_SUPPORT']}>
                <ChatPage />
              </ModuleRouteGuard>
            }
          />
        </Route>

        {/* Legacy /portal fallback */}
        <Route
          path="/portal"
          element={
            <ClientProtectedRoute>
              <ClientPortalLayout />
            </ClientProtectedRoute>
          }
        >
          <Route index element={<ClientDashboard />} />
          <Route
            path="labs"
            element={
              <ClientPermissionGate slug="LABS">
                <Labs />
              </ClientPermissionGate>
            }
          />
          <Route
            path="lab-services"
            element={
              <ClientPermissionGate slug="LAB_SERVICES">
                <LabServices />
              </ClientPermissionGate>
            }
          />
          <Route
            path="linked-medicals"
            element={
              <ClientPermissionGate slug="LABS">
                <LinkedMedicals />
              </ClientPermissionGate>
            }
          />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;

