import { Spin } from 'antd';
import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router';

import { fetchPagedRow } from '../../../hooks/usePagedResource';
import { DoctorLocationCardsView } from '../components/DoctorLocationCardsView';
import { DoctorLocationsTable } from '../components/DoctorLocationsTable';
import { locationsApi } from '../services/locationsApi';
import type { DoctorSummaryWithLocations } from '../types/locations';

export function LocationManagementPage() {
  const { doctorId } = useParams<{ doctorId?: string }>();
  // The doctor's row, when the doctors table opened this page.
  const passed = (useLocation().state as { doctor?: DoctorSummaryWithLocations } | null)?.doctor;
  const passedDoctor = passed && passed.id === doctorId ? passed : null;
  const [role, setRole] = useState<string>('');
  const [currentDoctorProfile, setCurrentDoctorProfile] = useState<DoctorSummaryWithLocations | null>(null);
  const [selectedDoctorProfile, setSelectedDoctorProfile] = useState<DoctorSummaryWithLocations | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const storedRole = (localStorage.getItem('adminRole') || '').toUpperCase();
    setRole(storedRole);

    const init = async () => {
      try {
        setLoading(true);
        if (storedRole === 'DOCTOR') {
          // Doctor login: fetch current doctor profile
          const profile = await locationsApi.getCurrentDoctorProfile();
          setCurrentDoctorProfile(profile);
        } else if (passedDoctor) {
          setSelectedDoctorProfile(passedDoctor);
        } else if (doctorId) {
          // Admin login looking at a specific doctor's locations: that doctor alone.
          setSelectedDoctorProfile(
            await fetchPagedRow<DoctorSummaryWithLocations>('doctors', doctorId),
          );
        }
      } catch {
        // Handled silently
      } finally {
        setLoading(false);
      }
    };

    void init();
  }, [doctorId, passedDoctor]);

  if (loading) {
    return (
      <div className="flex justify-center items-center py-32">
        <Spin size="large" tip="Loading locations..." />
      </div>
    );
  }

  const isDoctorRole = role === 'DOCTOR';

  // Doctor role always lands directly on their own practice locations view
  if (isDoctorRole) {
    return (
      <DoctorLocationCardsView
        isDoctorRole={true}
        doctorProfile={currentDoctorProfile}
      />
    );
  }

  // Admin role with specific doctor selected
  if (doctorId) {
    return (
      <DoctorLocationCardsView
        doctorId={doctorId}
        doctorProfile={selectedDoctorProfile}
        isDoctorRole={false}
      />
    );
  }

  // Admin role listing all doctors
  return <DoctorLocationsTable />;
}

export default LocationManagementPage;

