import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';

import ClientPortalLayout, { ClientPermissionGate } from './components/ClientPortalLayout';
import LabClientLayout from './components/LabClientLayout';
import { MediaTokenGate } from './components/MediaTokenGate';
import PatientPortalLayout from './components/PatientPortalLayout';
import SidebarLayout from './components/SidebarLayout';
import {
  HomeRoute,
  isDoctorRole,
  isPatientRole,
  ModuleRouteGuard,
  OWN_ATTENDANCE_FALLBACK,
} from './context/PermissionContext';
import { LocationManagementPage } from './features/locations/pages/LocationManagementPage';
import MedicalRecordsPage from './features/medical_records/pages/MedicalRecordsPage';
import NotificationsPage from './features/notifications/pages/NotificationsPage';
import OrdersPage from './features/orders/pages/OrdersPage';
import PrescriptionsPage from './features/prescriptions/pages/PrescriptionsPage';
import { DoctorMyReviewsPage } from './features/reviews/pages/DoctorMyReviewsPage';
import { ReviewsManagementPage } from './features/reviews/pages/ReviewsManagementPage';
import SupportCenterPage from './features/support/pages/SupportCenterPage';
import AllianceDoctorsPage from './pages/AllianceDoctorsPage';
import Appointments from './pages/Appointments';
import AdminAttendancePage from './pages/attendance/AdminAttendancePage';
import DoctorAttendancePage from './pages/attendance/DoctorAttendancePage';
import StaffAttendancePage from './pages/attendance/StaffAttendancePage';
import BedBookingsPage from './features/wards/pages/BedBookingsPage';
import BedsPage from './features/wards/pages/BedsPage';
import RoomsPage from './features/wards/pages/RoomsPage';
import WardsPage from './features/wards/pages/WardsPage';
import AdmissionLayout from './features/wards/admissionLocation';
import Branches from './pages/Branches';
import ChatPage from './pages/ChatPage';
import LabAccountPage from './pages/client/LabAccountPage';
import LabChangePasswordPage from './pages/client/LabChangePasswordPage';
import LabSettingsPage from './pages/client/LabSettingsPage';
import LabDashboardPage from './pages/client/LabDashboardPage';
import LabProfilePage from './pages/client/LabProfilePage';
import LabReportsPage from './pages/client/LabReportsPage';
import LabServicesPage from './pages/client/LabServicesPage';
import LabUpcomingTestsPage from './pages/client/LabUpcomingTestsPage';
import ClientDashboard from './pages/ClientDashboard';
import ClientLogin from './pages/ClientLogin';
import ClientPortals from './pages/ClientPortals';
import Dashboard from './pages/Dashboard';
import DashboardOverviewPage from './pages/DashboardOverviewPage';
import DoctorAvailabilityPage from './pages/DoctorAvailabilityPage';
import DoctorProfilePage from './pages/DoctorProfilePage';
import Doctors from './pages/Doctors';
import DoctorTodayAppointments from './pages/DoctorTodayAppointments';
import ExistingPatientsPage from './pages/ExistingPatientsPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import Labs from './pages/Labs';
import LabServices from './pages/LabServices';
import LinkedMedicals from './pages/LinkedMedicals';
import Login from './pages/Login';
import MedicineInventory from './pages/MedicineInventory';
import MedicinePackages from './pages/MedicinePackages';
import PatientAdmissionPage from './pages/patient/PatientAdmissionPage';
import PatientAppointmentsPage from './pages/patient/PatientAppointmentsPage';
import PatientBookAppointmentPage from './pages/patient/PatientBookAppointmentPage';
import PatientDashboardPage from './pages/patient/PatientDashboardPage';
import PatientProfilePage from './pages/patient/PatientProfilePage';
import PatientReviewsPage from './pages/patient/PatientReviewsPage';
import PatientDoctorsPage from './pages/patient/PatientDoctorsPage';
import PatientMedicalRecordsPage from './pages/patient/PatientMedicalRecordsPage';
import PatientPrescriptionsPage from './pages/patient/PatientPrescriptionsPage';
import PatientPrescriptionViewPage from './pages/patient/PatientPrescriptionViewPage';
import PatientSupportPage from './pages/patient/PatientSupportPage';
import PatientDetailPage from './pages/PatientDetailPage';
import PatientFormPage from './pages/PatientFormPage';
import Patients from './pages/Patients';
import PatientTimelineDetailPage from './pages/PatientTimelineDetailPage';
import PatientTimelinesPage from './pages/PatientTimelinesPage';
import Pharmacy from './pages/Pharmacy';
import ReduceMedicineManagement from './pages/ReduceMedicineManagement';
import Referrals from './pages/Referrals';
import ResetPasswordPage from './pages/ResetPasswordPage';
import Roles from './pages/Roles';
import SettingsPage from './pages/SettingsPage';
import ShiftManagementPage from './pages/shifts/ShiftManagementPage';
import StaffManagement from './pages/StaffManagement';
import Users from './pages/Users';
import { getUsableToken } from './utils/authToken';

/** Removed together with an expired/malformed admin token. */
const ADMIN_SESSION_KEYS = ['adminUserId', 'adminRole'] as const;
const LAB_CLIENT_SESSION_KEYS = ['labClientUser'] as const;

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const token = getUsableToken('adminToken', ADMIN_SESSION_KEYS);
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

/** Patients land on their dedicated dashboard rather than the staff overview. */
function HomeDashboardRoute({ children }: { children: React.ReactNode }) {
  if (isPatientRole(localStorage.getItem('adminRole'))) {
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

/** A doctor's own data (My Ratings & Reviews): only doctors, without a module permission. */
function DoctorOnlyRoute({ children }: { children: React.ReactNode }) {
  if (!isDoctorRole(localStorage.getItem('adminRole'))) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

/** Guard for Patient Portal routes (requires valid session with Patient role) */
function PatientProtectedRoute({ children }: { children: React.ReactNode }) {
  const token = getUsableToken('adminToken', ADMIN_SESSION_KEYS);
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
  const token = getUsableToken('labClientToken', LAB_CLIENT_SESSION_KEYS);
  const location = useLocation();

  if (!token) {
    return <Navigate to="/client/login" replace />;
  }

  const userStr = localStorage.getItem('labClientUser');
  if (userStr) {
    try {
      const user = JSON.parse(userStr);
      if (user.must_change_password && location.pathname !== '/client/change-password') {
        return <Navigate to="/client/change-password" replace />;
      }
    } catch {}
  }

  return <>{children}</>;
}

/** Guard for External Client / Partner Portal routes (legacy) */
function ClientProtectedRoute({ children }: { children: React.ReactNode }) {
  const token =
    getUsableToken('clientPortalToken') ??
    getUsableToken('labClientToken', LAB_CLIENT_SESSION_KEYS);
  if (!token) {
    return <Navigate to="/client/login" replace />;
  }
  return <>{children}</>;
}

function App() {
  return (
    <BrowserRouter>
      <MediaTokenGate>
      <Routes>
        {/* Admin Portal Authentication */}
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        {/* Client Portal Authentication (Unique Dedicated URLs) */}
        <Route path="/client/login" element={<ClientLogin />} />
        <Route path="/portal/login" element={<ClientLogin />} />
        <Route path="/client-login" element={<ClientLogin />} />
        {/* Client Portal password reset: its own pages, endpoints and emailed links */}
        <Route path="/client/forgot-password" element={<ForgotPasswordPage portal="client" />} />
        <Route path="/client/reset-password" element={<ResetPasswordPage portal="client" />} />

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
          <Route path="settings" element={<LabSettingsPage />} />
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
              <ModuleRouteGuard module="DASHBOARD" title="Patient Dashboard">
                <PatientDashboardPage />
              </ModuleRouteGuard>
            }
          />
          {/* Personal account data, like a doctor's own profile, so it needs no module. */}
          <Route path="profile" element={<PatientProfilePage />} />
          <Route path="reviews" element={<PatientReviewsPage />} />
          <Route
            path="doctors"
            element={
              <ModuleRouteGuard module="DOCTORS" title="Doctors">
                <PatientDoctorsPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="doctors/:doctorId"
            element={
              <ModuleRouteGuard module="AVAILABILITY" title="Availability & Slots">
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
            path="support"
            element={
              <ModuleRouteGuard module="PATIENT_SUPPORT" title="Patient Support">
                <PatientSupportPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="prescriptions"
            element={
              <ModuleRouteGuard module="PRESCRIPTIONS" title="My Prescriptions">
                <PatientPrescriptionsPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="prescriptions/:prescriptionId"
            element={
              <ModuleRouteGuard module="PRESCRIPTIONS" title="Prescription Preview">
                <PatientPrescriptionViewPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="medical-records"
            element={
              <ModuleRouteGuard module="MEDICAL_RECORDS" title="Medical Records">
                <PatientMedicalRecordsPage />
              </ModuleRouteGuard>
            }
          />
          {/* The patient's own admissions, like the profile, need no module permission. */}
          <Route path="admission" element={<PatientAdmissionPage />} />
          <Route
            path="chat"
            element={
              <ModuleRouteGuard module="CHAT" title="Patient Chat">
                <ChatPage />
              </ModuleRouteGuard>
            }
          />
          {/* Everyone signed in sees their own notifications; no module permission needed. */}
          <Route path="notifications" element={<NotificationsPage />} />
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
          <Route
            path="/"
            element={
              <HomeDashboardRoute>
                <HomeRoute>
                  <DashboardOverviewPage />
                </HomeRoute>
              </HomeDashboardRoute>
            }
          />
          <Route
            path="/dashboard"
            element={
              <HomeDashboardRoute>
                <ModuleRouteGuard module="DASHBOARD" title="Dashboard">
                  <DashboardOverviewPage />
                </ModuleRouteGuard>
              </HomeDashboardRoute>
            }
          />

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
          {/* One hospital and branch for all four Admission pages, chosen once. */}
          <Route element={<AdmissionLayout />}>
          <Route
            path="/wards"
            element={
              <ModuleRouteGuard module="ROOMS" title="Ward Management">
                <WardsPage />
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
          {/* The same page, opened from the Patients menu. */}
          <Route
            path="/patients/bed-booking"
            element={
              <ModuleRouteGuard module="BED_BOOKINGS" title="Bed Booking">
                <BedBookingsPage />
              </ModuleRouteGuard>
            }
          />
          </Route>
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
              <ModuleRouteGuard module="ALLIANCE_DOCTORS" title="Alliances – Doctor Management">
                <AllianceDoctorsPage />
              </ModuleRouteGuard>
            }
          />
          <Route path="/alliance-doctors" element={<Navigate to="/alliances/doctors" replace />} />

          {/* Clinical Modules */}
          <Route
            path="/doctor/reviews"
            element={
              <DoctorOnlyRoute>
                <DoctorMyReviewsPage />
              </DoctorOnlyRoute>
            }
          />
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
              <ModuleRouteGuard module="LOCATIONS" title="Location Management">
                <LocationManagementPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/locations/:doctorId"
            element={
              <ModuleRouteGuard module="LOCATIONS" title="Location Management">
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
              <ModuleRouteGuard module="PATIENT_TIMELINES" title="Patient Timelines">
                <PatientTimelinesPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/patient-timelines/:patientId"
            element={
              <ModuleRouteGuard module="PATIENT_TIMELINES" title="Patient Timelines">
                <PatientTimelineDetailPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/medical-records"
            element={
              <ModuleRouteGuard module="MEDICAL_RECORDS" title="Medical Records">
                <MedicalRecordsPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/medical-records/:patientId"
            element={
              <ModuleRouteGuard module="MEDICAL_RECORDS" title="Medical Records">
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
              <ModuleRouteGuard module="ATTENDANCE" title="Attendance & Shifts">
                <AdminAttendancePage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/shifts"
            element={
              <ModuleRouteGuard module="SHIFT_MANAGEMENT" title="Shift Management">
                <ShiftManagementPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/doctor/attendance"
            element={
              <ModuleRouteGuard
                module="ATTENDANCE"
                title="Doctor Attendance"
                fallbackSlugs={OWN_ATTENDANCE_FALLBACK}
              >
                <DoctorAttendancePage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/my-attendance"
            element={
              <ModuleRouteGuard
                module="ATTENDANCE"
                title="My Attendance"
                fallbackSlugs={OWN_ATTENDANCE_FALLBACK}
              >
                <StaffAttendancePage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/staff/attendance"
            element={
              <ModuleRouteGuard
                module="ATTENDANCE"
                title="My Attendance"
                fallbackSlugs={OWN_ATTENDANCE_FALLBACK}
              >
                <StaffAttendancePage />
              </ModuleRouteGuard>
            }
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
              <ModuleRouteGuard module="SETTINGS" title="Settings">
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
              <ModuleRouteGuard module="PATIENT_SUPPORT" title="Patient Support">
                <SupportCenterPage defaultUserType="PATIENT" />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/doctor-support"
            element={
              <ModuleRouteGuard module="DOCTOR_SUPPORT" title="Doctor Support">
                <SupportCenterPage defaultUserType="DOCTOR" />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/support/chat"
            element={
              <ModuleRouteGuard module="CHAT" title="Chat">
                <ChatPage />
              </ModuleRouteGuard>
            }
          />
          <Route
            path="/chat"
            element={
              <ModuleRouteGuard module="CHAT" title="Chat">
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
                <Labs inClientPortal />
              </ClientPermissionGate>
            }
          />
          <Route
            path="lab-services"
            element={
              <ClientPermissionGate slug="LAB_SERVICES">
                <LabServices inClientPortal />
              </ClientPermissionGate>
            }
          />
          <Route
            path="linked-medicals"
            element={
              <ClientPermissionGate slug="LABS">
                <LinkedMedicals inClientPortal />
              </ClientPermissionGate>
            }
          />
        </Route>
      </Routes>
      </MediaTokenGate>
    </BrowserRouter>
  );
}

export default App;
