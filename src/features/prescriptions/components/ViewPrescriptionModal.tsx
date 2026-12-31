import { App, Drawer } from 'antd';
import {
  Calendar,
  Download,
  FileCheck,
  FileText,
  Pencil,
  Printer,
  Stethoscope,
  User,
} from 'lucide-react';
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { StatusPill } from '../../../components/ui/CommonTable';
import { titleCase } from '../../../lib/format';
import api from '../../../utils/api';
import { getErrorMessage } from '../../../utils/errors';
import { resolveImageUrl } from '../../../utils/doctorAvatar';
import { type Prescription, prescriptionsApi } from '../api/prescriptionsApi';
import { DEFAULT_ANNAAMALAI_LOGO_BASE64 } from '../templates/defaultLogo';
import {
  STANDARD_PRESCRIPTION_TEMPLATE_HTML,
} from '../templates/templateData';
import type { LetterPadDataContext } from '../types/template';
import {
  resolvePrescriptionTemplate,
  sanitizePrescriptionHtml,
} from '../utils/resolvePrescriptionTemplate';
import { useMediaToken } from '../../../hooks/useMediaToken';

interface HospitalSettingsData {
  logoUrl?: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  hospitalName?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
}

interface ViewPrescriptionModalProps {
  prescription: Prescription | null;
  open: boolean;
  onClose: () => void;
  onEdit?: (prescription: Prescription) => void;
}

function getHospitalInfo(
  rx?: Prescription | null,
  settings?: HospitalSettingsData | null,
): {
  name: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  logo_url: string;
} {
  const rxAny = rx as any;
  const rawLogo =
    rxAny?.hospital_logo ||
    rxAny?.hospital?.logo_url ||
    rxAny?.doctor?.hospital?.logo_url ||
    settings?.logoUrl ||
    localStorage.getItem('adminLogoUrl') ||
    localStorage.getItem('adminOriginalLogoUrl') ||
    localStorage.getItem('adminCroppedLogoUrl') ||
    '';

  const logo_url = rawLogo
    ? (resolveImageUrl(rawLogo) || rawLogo)
    : DEFAULT_ANNAAMALAI_LOGO_BASE64;

  const name =
    rxAny?.hospital_name ||
    rxAny?.hospital?.name ||
    settings?.fullName ||
    settings?.hospitalName ||
    localStorage.getItem('adminFullName') ||
    [localStorage.getItem('adminFirstName'), localStorage.getItem('adminLastName')].filter(Boolean).join(' ') ||
    'Annaamalai Cancer Center';

  const address =
    rxAny?.hospital_address ||
    rxAny?.hospital?.address ||
    settings?.address ||
    'No. 18, Kottivakkam Kuppam Rd, Thiruvalluvar Nagar, Thiruvanmiyur, Chennai, Tamil Nadu - 600 041.';

  const phone =
    rxAny?.hospital_phone ||
    rxAny?.hospital?.phone ||
    settings?.phone ||
    '+91 84380 56883';

  const email =
    rxAny?.hospital_email ||
    rxAny?.hospital?.email ||
    settings?.email ||
    'narenonco@gmail.com';

  const website =
    rxAny?.hospital_website ||
    rxAny?.hospital?.website ||
    settings?.website ||
    'www.drnarendranoncologist.com';

  return {
    name,
    address,
    phone,
    email,
    website,
    logo_url,
  };
}

function buildDataContext(
  rx: Prescription,
  settings?: HospitalSettingsData | null,
): LetterPadDataContext {

  const vitals = rx.vitals || {
    blood_pressure: rx.patient_blood_pressure,
    blood_sugar: rx.patient_blood_sugar,
    body_temperature: rx.patient_body_temperature,
    height_cm: rx.patient_height_cm,
    weight_kg: rx.patient_weight_kg,
    blood_group: rx.patient_blood_group,
    custom_vitals: rx.patient_custom_vitals,
  };

  const hosp = getHospitalInfo(rx, settings);

  return {
    hospital: hosp,
    branch: {
      name: (rx as any)?.branch_name || (rx as any)?.hospital?.branch_name || 'Chennai Center',
      address: 'Thiruvanmiyur, Chennai',
      phone: '+91 84380 56883',
    },
    doctor: {
      name: rx.doctor?.name || 'Dr. S. Narendran',
      qualification: 'M.D (RT)',
      specialization:
        rx.doctor?.specialization || rx.doctor?.specialty || 'Consultant Oncologist.',
      medical_registration_number: '106226',
      phone: '+91 84380 56883',
      email: 'narenonco@gmail.com',
    },
    patient: {
      name: rx.patient_name || 'Patient',
      patient_id: rx.patient_code || (rx.patient_id ? String(rx.patient_id).slice(0, 8).toUpperCase() : ''),
      phone: rx.patient_phone || '',
      gender: rx.patient_gender || '',
      date_of_birth: rx.patient_dob || '',
      blood_group: vitals.blood_group || rx.patient_blood_group || '',
      blood_pressure: vitals.blood_pressure || rx.patient_blood_pressure || '',
      blood_sugar: vitals.blood_sugar || rx.patient_blood_sugar || '',
      body_temperature: vitals.body_temperature || rx.patient_body_temperature || '',
      height_cm: vitals.height_cm ?? rx.patient_height_cm ?? null,
      weight_kg: vitals.weight_kg ?? rx.patient_weight_kg ?? null,
      custom_vitals: vitals.custom_vitals ?? rx.patient_custom_vitals ?? [],
    },
    prescription: {
      prescription_id: rx.prescription_number || (rx.id ? String(rx.id).slice(0, 8).toUpperCase() : ''),
      prescription_date: rx.prescription_date,
      ...(rx.appointment_id ? { appointment_id: rx.appointment_id } : {}),
      diagnosis: rx.diagnosis || rx.additional_notes || '',
      additional_notes: rx.additional_notes || '',
      ...(rx.follow_up_days !== null && rx.follow_up_days !== undefined
        ? { follow_up_days: Number(rx.follow_up_days) }
        : {}),
      ...(rx.follow_up_date ? { follow_up_date: rx.follow_up_date } : {}),
      medicines: (rx.medicines || []).map((m) => ({
        name: m.medicine_name,
        ...(m.dosage ? { dosage: m.dosage } : {}),
        ...(m.strength ? { strength: m.strength } : {}),
        ...(m.frequency ? { frequency: m.frequency } : {}),
        ...(m.duration ? { duration: m.duration } : {}),
        ...(m.food_instruction
          ? { mealTiming: m.food_instruction, food_instruction: m.food_instruction }
          : {}),
        ...(m.instructions ? { instructions: m.instructions } : {}),
      })),
      lab_tests: (rx.lab_tests || []).map((l) => ({
        testName: l.test_name,
        ...(l.instructions ? { instructions: l.instructions } : {}),
      })),
      referrals: (rx.referrals ?? [])
        .filter((r) => r.status !== 'CANCELLED')
        .map((r) => ({
          name: r.target_name,
          specialty: r.specialty,
          place: r.target_place,
          reason: r.reason,
          urgency: r.urgency,
        })),
    },
  };
}

export function usePrescriptionDocumentPreview(
  prescription: Prescription | null,
  open: boolean,
) {
  const { message } = App.useApp();
  const [rxData, setRxData] = useState<Prescription | null>(prescription);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [iframeHeight, setIframeHeight] = useState<number>(1150);
  const [activeTemplateHtml, setActiveTemplateHtml] = useState<string>(
    STANDARD_PRESCRIPTION_TEMPLATE_HTML,
  );
  const [backendHtml, setBackendHtml] = useState<string | null>(null);
  const [hospitalSettings, setHospitalSettings] = useState<HospitalSettingsData | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  // Sync hospital settings on modal open to ensure accurate branding & logo
  useEffect(() => {
    if (open) {
      let active = true;
      try {
        const promise = api?.get?.('settings');
        if (promise && typeof promise.then === 'function') {
          promise
            .then((res) => {
              if (active && res?.data) {
                setHospitalSettings(res.data);
                if (res.data.logoUrl) {
                  localStorage.setItem('adminLogoUrl', res.data.logoUrl);
                }
              }
            })
            .catch(() => {});
        }
      } catch {
        // Fallback to localStorage and defaults
      }
      return () => {
        active = false;
      };
    }
  }, [open]);

  // Fetch full details if only brief item was provided
  useEffect(() => {
    setRxData(prescription);
    if (open && prescription?.id) {
      let active = true;
      prescriptionsApi
        .getById(prescription.id)
        .then((fullRx) => {
          if (active && fullRx) {
            setRxData(fullRx);
            const patId = fullRx.patient_id || prescription.patient_id;
            if (
              patId &&
              !fullRx.patient_blood_pressure &&
              !fullRx.patient_blood_sugar &&
              !fullRx.vitals?.blood_pressure
            ) {
              api.get<any>(`patients/${patId}`)
                .then((patRes) => {
                  const p = patRes?.data?.data || patRes?.data;
                  if (active && p) {
                    setRxData((prev) =>
                      prev
                        ? {
                            ...prev,
                            patient_blood_pressure: p.blood_pressure,
                            patient_blood_sugar: p.blood_sugar,
                            patient_body_temperature: p.body_temperature,
                            patient_height_cm: p.height_cm,
                            patient_weight_kg: p.weight_kg,
                            patient_blood_group: p.blood_group,
                            patient_custom_vitals: p.custom_vitals,
                            vitals: {
                              blood_pressure: p.blood_pressure,
                              blood_sugar: p.blood_sugar,
                              body_temperature: p.body_temperature,
                              height_cm: p.height_cm,
                              weight_kg: p.weight_kg,
                              blood_group: p.blood_group,
                              custom_vitals: p.custom_vitals,
                            },
                          }
                        : prev
                    );
                  }
                })
                .catch(() => {});
            }
          }
        })
        .catch(() => {
          // Keep current fallback data
        });
      return () => {
        active = false;
      };
    }
  }, [open, prescription]);

  // Fetch active prescription template from server (if configured/customized)
  useEffect(() => {
    if (open) {
      let active = true;
      try {
        const hospId = (prescription as any)?.hospital_id || (prescription as any)?.doctor?.hospital_id;
        const endpoint = hospId ? `prescription-templates/active?hospital_id=${hospId}` : 'prescription-templates/active';
        const promise = api?.get?.(endpoint);
        if (promise && typeof promise.then === 'function') {
          promise
            .then((res) => {
              if (active && res?.data?.html_content) {
                setActiveTemplateHtml(res.data.html_content);
              }
            })
            .catch(() => {
              // Fall back to built-in template
            });
        }
      } catch {
        // Fall back to built-in template
      }
      return () => {
        active = false;
      };
    }
  }, [open]);

  // Attempt to fetch exact HTML generated by backend for 1:1 parity with server Puppeteer
  useEffect(() => {
    setBackendHtml(null);
    if (open && prescription?.id) {
      let active = true;
      try {
        const promise = api?.get?.<string>(
          `/prescriptions/${prescription.id}/html`,
          { responseType: 'text' },
        );
        if (promise && typeof promise.then === 'function') {
          promise
            .then((res) => {
              if (
                active &&
                typeof res?.data === 'string' &&
                res.data.includes('<html')
              ) {
                setBackendHtml(res.data);
              }
            })
            .catch(() => {
              // Client template resolver will be used as primary fallback
            });
        }
      } catch {
        // Client template resolver will be used as primary fallback
      }
      return () => {
        active = false;
      };
    }
  }, [open, prescription?.id]);

  const activeRx = rxData || prescription;

  const mediaToken = useMediaToken();

  // Resolve template HTML with full logo sanitization, proxying, and error fallbacks
  const renderedHtml = useMemo(() => {
    const hosp = getHospitalInfo(activeRx, hospitalSettings);
    const effectiveLogo = hosp.logo_url || DEFAULT_ANNAAMALAI_LOGO_BASE64;
    const effectiveHospName = hosp.name || 'Annaamalai Cancer Center';

    if (backendHtml) {
      return sanitizePrescriptionHtml(backendHtml, effectiveLogo, effectiveHospName);
    }
    if (!activeRx) return '';
    const context = buildDataContext(activeRx, hospitalSettings);
    const resolved = resolvePrescriptionTemplate(
      activeTemplateHtml || STANDARD_PRESCRIPTION_TEMPLATE_HTML,
      context,
    );
    return sanitizePrescriptionHtml(resolved.renderedHtml, effectiveLogo, effectiveHospName);
  }, [backendHtml, activeRx, activeTemplateHtml, hospitalSettings, mediaToken]);

  const handleDownloadPdf = useCallback(async () => {
    if (!activeRx) return;
    setDownloadingPdf(true);
    const hideLoading = message.loading('Downloading prescription PDF...', 0);
    try {
      await prescriptionsApi.downloadPdf(activeRx.id);
    } catch (err: unknown) {
      message.error(getErrorMessage(err, 'Failed to download prescription PDF.'));
    } finally {
      hideLoading();
      setDownloadingPdf(false);
    }
  }, [activeRx, message]);

  const handlePrint = useCallback(() => {
    if (!activeRx) return;
    if (iframeRef.current?.contentWindow) {
      try {
        iframeRef.current.contentWindow.focus();
        iframeRef.current.contentWindow.print();
        return;
      } catch {
        // Fallback below
      }
    }
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(renderedHtml);
      printWindow.document.close();
      printWindow.onload = () => {
        printWindow.focus();
        printWindow.print();
      };
    }
  }, [activeRx, renderedHtml]);

  const handleIframeLoad = () => {
    try {
      if (iframeRef.current?.contentWindow?.document?.body) {
        const body = iframeRef.current.contentWindow.document.body;
        const html = iframeRef.current.contentWindow.document.documentElement;
        const docHeight = Math.max(
          body.scrollHeight,
          body.offsetHeight,
          html.clientHeight,
          html.scrollHeight,
          html.offsetHeight,
        );
        if (docHeight > 300) {
          setIframeHeight(docHeight + 30);
        }
      }
    } catch {
      // Fallback
    }
  };

  return {
    activeRx,
    renderedHtml,
    downloadingPdf,
    iframeHeight,
    iframeRef,
    handleDownloadPdf,
    handlePrint,
    handleIframeLoad,
  };
}

export function PrescriptionLetterheadPreview({
  renderedHtml,
  downloadingPdf,
  iframeHeight,
  iframeRef,
  onPrint,
  onDownloadPdf,
  onIframeLoad,
  showRibbon = true,
}: {
  renderedHtml: string;
  downloadingPdf: boolean;
  iframeHeight: number;
  iframeRef: RefObject<HTMLIFrameElement | null>;
  onPrint: () => void;
  onDownloadPdf: () => Promise<void> | void;
  onIframeLoad: () => void;
  /** The label and the Print and PDF buttons above the page; off where they are elsewhere. */
  showRibbon?: boolean;
}) {
  return (
    <div className="flex flex-col items-center justify-start w-full">
      {/* Paper Container Header Ribbon */}
      {showRibbon && (
        <div className="w-full max-w-[820px] mb-3 flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 shadow-2xs">
              <FileCheck size={13} className="text-blue-600" />
              Official A4 Letterhead Preview
            </span>
            <span className="text-[11px] text-slate-500 font-medium hidden sm:inline">
              Exact replica of downloaded PDF
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onPrint}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 shadow-2xs transition-colors cursor-pointer"
              title="Print letterhead"
            >
              <Printer size={12} />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void onDownloadPdf();
              }}
              disabled={downloadingPdf}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
              title="Download PDF"
            >
              <Download size={12} />
              <span>{downloadingPdf ? 'Downloading...' : 'PDF'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Realistic A4 Document Paper Canvas */}
      <div className="w-full flex justify-center items-start">
        <div className="w-full max-w-[820px] bg-white rounded-lg shadow-xl border border-slate-300/80 overflow-hidden transition-all duration-200">
          <iframe
            ref={iframeRef}
            title="Prescription PDF Preview"
            srcDoc={renderedHtml}
            // No scripts. Same-origin so the modal can size and print the frame; modals so print() works.
            sandbox="allow-same-origin allow-modals"
            className="w-full border-none block"
            style={{
              width: '100%',
              height: `${iframeHeight}px`,
              minHeight: '1150px',
            }}
            onLoad={onIframeLoad}
          />
        </div>
      </div>
    </div>
  );
}

export default function ViewPrescriptionModal({
  prescription,
  open,
  onClose,
  onEdit,
}: ViewPrescriptionModalProps) {
  const {
    activeRx,
    renderedHtml,
    downloadingPdf,
    iframeHeight,
    iframeRef,
    handleDownloadPdf,
    handlePrint,
    handleIframeLoad,
  } = usePrescriptionDocumentPreview(prescription, open);

  if (!activeRx) return null;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="min(1000px, 96vw)"
      destroyOnHidden
      styles={{
        header: {
          padding: '16px 24px',
          borderBottom: '1px solid #e2e8f0',
          background: '#ffffff',
        },
        body: {
          padding: '18px 24px 32px 24px',
          background: '#f1f5f9',
          overflowY: 'auto',
        },
        footer: {
          padding: '14px 24px',
          borderTop: '1px solid #e2e8f0',
          background: '#ffffff',
        },
      }}
      title={
        <div className="flex items-center justify-between pr-4 w-full">
          <div className="flex items-center gap-3">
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
        </div>
      }
      footer={
        <div className="flex items-center justify-between w-full">
          <div>
            {activeRx.status === 'active' && onEdit && (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer"
                onClick={() => {
                  onClose();
                  onEdit(activeRx);
                }}
              >
                <Pencil size={13} /> Edit Prescription
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer"
              onClick={onClose}
            >
              Close
            </button>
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
      }
    >
      <PrescriptionLetterheadPreview
        renderedHtml={renderedHtml}
        downloadingPdf={downloadingPdf}
        iframeHeight={iframeHeight}
        iframeRef={iframeRef}
        onPrint={handlePrint}
        onDownloadPdf={handleDownloadPdf}
        onIframeLoad={handleIframeLoad}
      />
    </Drawer>
  );
}

export { ViewPrescriptionModal as ViewPrescriptionDrawer };
