import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { Spin } from 'antd';
import PatientModal, { type Patient, type PatientModalStep } from '../components/PatientModal';
import api from '../utils/api';

export default function PatientFormPage() {
  const navigate = useNavigate();
  const { patientId } = useParams<{ patientId?: string }>();
  const [searchParams] = useSearchParams();
  const { hash, state } = useLocation();
  const openedFromProfile = (state as { fromProfile?: boolean } | null)?.fromProfile === true;
  const stepParam = searchParams.get('step') as PatientModalStep | null;
  const linkedUserIdParam = searchParams.get('linkedUserId') || undefined;

  const isEditing = Boolean(patientId && patientId !== 'new');
  const [patient, setPatient] = useState<Patient | null>(null);
  const [loading, setLoading] = useState(isEditing);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isEditing && patientId) {
      let isCancelled = false;
      setLoading(true);
      setError(null);
      api
        .get(`patients/${patientId}`)
        .then((res) => {
          if (!isCancelled) {
            setPatient(res.data);
          }
        })
        .catch((err) => {
          if (!isCancelled) {
            setError(err?.response?.data?.message || err?.message || 'Failed to load patient');
          }
        })
        .finally(() => {
          if (!isCancelled) {
            setLoading(false);
          }
        });

      return () => {
        isCancelled = true;
      };
    } else {
      setPatient(null);
      setLoading(false);
    }
  }, [patientId, isEditing]);

  // Links such as /edit#emergency-name open the form at that field.
  useEffect(() => {
    if (loading || !hash) return;
    const frame = requestAnimationFrame(() => {
      const field = document.getElementById(hash.slice(1));
      // File inputs are hidden behind a styled box, so scroll to that box instead.
      const visible = field?.offsetParent ? field : field?.parentElement;
      visible?.scrollIntoView?.({ block: 'center' });
      field?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [loading, hash]);

  const backToList = () => void navigate('/patients');
  const openProfile = () => void navigate(`/patients/${patientId}`);

  if (loading) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '65vh',
          gap: 16,
        }}
      >
        <Spin size="large" />
        <div style={{ color: '#64748b', fontSize: 14 }}>Loading patient information…</div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        style={{
          padding: '48px 24px',
          textAlign: 'center',
          maxWidth: 480,
          margin: '40px auto',
          background: '#ffffff',
          borderRadius: 12,
          border: '1px solid #fee2e2',
        }}
      >
        <div style={{ color: '#ef4444', fontSize: 16, fontWeight: 700, marginBottom: 8 }}>
          Unable to Load Patient
        </div>
        <div style={{ color: '#64748b', fontSize: 13, marginBottom: 20 }}>{error}</div>
        <button type="button" className="ui-btn ui-btn-primary" onClick={() => navigate('/patients')}>
          Return to Patients
        </button>
      </div>
    );
  }

  return (
    <PatientModal
      isOpen={true}
      isPage={true}
      patient={patient}
      initialStep={stepParam || undefined}
      initialUserAccountId={linkedUserIdParam}
      onClose={backToList}
      onCancel={isEditing && openedFromProfile ? openProfile : backToList}
      onSave={isEditing ? openProfile : backToList}
    />
  );
}
