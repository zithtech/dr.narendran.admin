import { Spin } from 'antd';
import { ArrowLeft, Calendar, Download, FileText, Printer, Stethoscope, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';

import { patientPortalApi } from '../../api/patientPortalApi';
import { StatusPill } from '../../components/ui/CommonTable';
import { Alert } from '../../components/ui/primitives';
import { type Prescription } from '../../features/prescriptions/api/prescriptionsApi';
import {
  PrescriptionLetterheadPreview,
  usePrescriptionDocumentPreview,
} from '../../features/prescriptions/components/ViewPrescriptionModal';
import { titleCase } from '../../lib/format';
import { getErrorMessage } from '../../utils/errors';

export default function PatientPrescriptionViewPage() {
  const { prescriptionId } = useParams<{ prescriptionId: string }>();
  const navigate = useNavigate();

  const [prescription, setPrescription] = useState<Prescription | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!prescriptionId) {
      setError('Prescription ID is missing.');
      setLoading(false);
      return;
    }

    let ignore = false;
    setLoading(true);
    setError('');
    patientPortalApi
      .getMyPrescriptionById(prescriptionId)
      .then((data) => {
        if (!ignore) {
          setPrescription(data);
        }
      })
      .catch((err: unknown) => {
        if (!ignore) {
          setError(getErrorMessage(err, 'Failed to load prescription details.'));
        }
      })
      .finally(() => {
        if (!ignore) {
          setLoading(false);
        }
      });

    return () => {
      ignore = true;
    };
  }, [prescriptionId]);

  const {
    activeRx,
    renderedHtml,
    downloadingPdf,
    iframeHeight,
    iframeRef,
    handleDownloadPdf,
    handlePrint,
    handleIframeLoad,
  } = usePrescriptionDocumentPreview(prescription, Boolean(prescription));

  if (loading) {
    return (
      <div className="ui-page flex items-center justify-center py-20">
        <Spin size="large" />
      </div>
    );
  }

  if (error || !activeRx) {
    return (
      <div className="ui-page space-y-4">
        <button
          type="button"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer"
          onClick={() => {
            void navigate('/patient/prescriptions');
          }}
        >
          <ArrowLeft size={14} /> Back to Prescriptions
        </button>
        <Alert>{error || 'Prescription not found.'}</Alert>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200/90 rounded-lg shadow-2xs overflow-hidden flex flex-col">
      {/* Header matching ViewPrescriptionModal */}
      <div className="px-6 py-4 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer"
            onClick={() => {
              void navigate('/patient/prescriptions');
            }}
          >
            <ArrowLeft size={13} /> Back
          </button>
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shrink-0 shadow-2xs">
            <FileText size={20} />
          </div>
          <div>
            <div className="text-[16px] font-bold text-slate-900 leading-snug">
              Prescription Preview
            </div>
            <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5 font-normal flex-wrap">
              <span className="font-mono font-bold text-blue-600">
                #{activeRx.prescription_number || activeRx.id.slice(0, 8).toUpperCase()}
              </span>
              <span>•</span>
              <span className="inline-flex items-center gap-1">
                <Calendar size={12} className="text-slate-400" />
                {activeRx.prescription_date}
              </span>
              {activeRx.patient_name && (
                <>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                    <User size={12} className="text-slate-400" />
                    {activeRx.patient_name}
                  </span>
                </>
              )}
              {activeRx.doctor?.name && (
                <>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1 text-slate-600">
                    <Stethoscope size={12} className="text-slate-400" />
                    {activeRx.doctor.name}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <StatusPill
            label={titleCase(activeRx.status)}
            tone={
              activeRx.status === 'active'
                ? 'green'
                : activeRx.status === 'completed'
                  ? 'blue'
                  : activeRx.status === 'cancelled'
                    ? 'red'
                    : 'gray'
            }
          />
          <button
            type="button"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer"
            onClick={handlePrint}
          >
            <Printer size={13} /> Print
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 border border-blue-600 rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed"
            onClick={() => {
              void handleDownloadPdf();
            }}
            disabled={downloadingPdf}
          >
            <Download size={13} /> {downloadingPdf ? 'Downloading...' : 'Download PDF'}
          </button>
        </div>
      </div>

      {/* Exact same A4 Letterhead Canvas as Create Prescription module's view */}
      <div className="p-6 bg-[#f1f5f9]">
        <PrescriptionLetterheadPreview
          renderedHtml={renderedHtml}
          downloadingPdf={downloadingPdf}
          iframeHeight={iframeHeight}
          iframeRef={iframeRef}
          onPrint={handlePrint}
          onDownloadPdf={handleDownloadPdf}
          onIframeLoad={handleIframeLoad}
        />
      </div>
    </div>
  );
}
