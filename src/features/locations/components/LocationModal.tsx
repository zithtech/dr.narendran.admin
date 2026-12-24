import { App } from 'antd';
import { ExternalLink, Link2, Loader2, MapPin } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';

import { Field, Modal, Section, SwitchRow } from '../../../components/ui/Modal';
import { Alert } from '../../../components/ui/primitives';
import { locationsApi } from '../services/locationsApi';
import type { DoctorLocation } from '../types/locations';

interface LocationModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (loc: DoctorLocation) => void;
  editingLocation?: DoctorLocation | null | undefined;
  doctorId?: string | undefined; // provided in Admin mode
  doctorName?: string | undefined;
  /** The doctor's other locations: their map links can be reused for this one. */
  existingLocations?: DoctorLocation[] | undefined;
}

type MapLinkMode = 'existing' | 'new';

interface ReusableLink {
  link: string;
  names: string[];
}

/** One entry per distinct map link among the doctor's other locations. */
function reusableLinks(locations: DoctorLocation[], editingId: string | undefined): ReusableLink[] {
  const byLink = new Map<string, ReusableLink>();
  for (const loc of locations) {
    const link = loc.map_link?.trim();
    if (!link || loc.id === editingId) continue;
    const entry = byLink.get(link);
    if (entry) entry.names.push(loc.location_name);
    else byLink.set(link, { link, names: [loc.location_name] });
  }
  return [...byLink.values()];
}

export const LocationModal: React.FC<LocationModalProps> = ({
  open,
  onClose,
  onSuccess,
  editingLocation = null,
  doctorId,
  doctorName,
  existingLocations = [],
}) => {
  const { message } = App.useApp();
  const [locationName, setLocationName] = useState('');
  const [address, setAddress] = useState('');
  const [mapLink, setMapLink] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [mapLinkMode, setMapLinkMode] = useState<MapLinkMode>('new');
  const linkChoices = useMemo(
    () => reusableLinks(existingLocations, editingLocation?.id),
    [existingLocations, editingLocation?.id],
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      if (editingLocation) {
        setLocationName(editingLocation.location_name || '');
        setAddress(editingLocation.address || '');
        setMapLink(editingLocation.map_link || '');
        setIsPrimary(Boolean(editingLocation.is_primary));
        setIsActive(editingLocation.status === 'Active');
        const current = editingLocation.map_link?.trim();
        setMapLinkMode(current && linkChoices.some((c) => c.link === current) ? 'existing' : 'new');
      } else {
        setLocationName('');
        setAddress('');
        setMapLink('');
        setIsPrimary(false);
        setIsActive(true);
        setMapLinkMode('new');
      }
      setError(null);
    }
    // linkChoices is read only when the drawer opens: a refresh must not reset the choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingLocation]);

  const chooseMode = (mode: MapLinkMode) => {
    setMapLinkMode(mode);
    // A new link starts empty. When only one link can be reused, it is picked straight away.
    setMapLink(mode === 'existing' && linkChoices.length === 1 ? linkChoices[0]!.link : '');
  };

  const LOCATION_NAME_REGEX = /^[A-Za-z0-9\s.,'\-()/]+$/;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = locationName.trim();
    if (!trimmedName) {
      setError('Location / Clinic name is required.');
      return;
    }
    if (!LOCATION_NAME_REGEX.test(trimmedName)) {
      setError('Location / Clinic name cannot contain special characters such as @, #, $, %, &, or *. Allowed: letters, numbers, spaces, and . , - \' ( ) /');
      return;
    }
    if (mapLinkMode === 'existing' && linkChoices.length > 0 && !mapLink.trim()) {
      setError('Select one of the existing map links, or choose "Add New Map Link".');
      return;
    }

    try {
      setSaving(true);
      setError(null);

      const payload = {
        location_name: locationName.trim(),
        address: address.trim() || null,
        map_link: mapLink.trim() || null,
        is_primary: Boolean(isPrimary),
        status: isActive ? 'Active' : 'Inactive',
      };

      let result: DoctorLocation;
      if (editingLocation) {
        result = await locationsApi.updateLocation(editingLocation.id, payload, doctorId);
        void message.success(`Location "${result.location_name}" updated successfully`);
      } else {
        result = await locationsApi.createLocation(payload, doctorId);
        void message.success(`Location "${result.location_name}" added successfully`);
      }

      onSuccess(result);
      onClose();
    } catch (err: any) {
      const msg = err?.response?.data?.error || err?.message || 'Failed to save location';
      setError(msg);
      void message.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      variant="drawer"
      size="md"
      className="location-form-drawer"
      title={
        <div className="flex items-center gap-2">
          <MapPin size={18} className="text-blue-600" />
          <span>{editingLocation ? 'Edit Practice Location' : 'Add New Practice Location'}</span>
        </div>
      }
      description={
        doctorName
          ? `Practicing doctor: ${doctorName}`
          : 'Configure consultation chamber and clinical address.'
      }
    >
      <form onSubmit={handleSubmit} className="ui-modal-form">
        <div className="ui-modal-body space-y-4">
          {error && <Alert>{error}</Alert>}

          <Section title="Location Identification">
            <div className="space-y-3">
              <Field
                label="Location / Clinic Name"
                required
                hint="e.g. City Care Hospital, Apollo Consultation Chamber, Main Clinic"
              >
                <input
                  type="text"
                  className="ui-input"
                  placeholder="Enter location or chamber name..."
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  maxLength={255}
                  required
                />
              </Field>

              <Field
                label="Complete Practice Address"
                hint="Street address, landmark, floor/chamber number, city, postal code"
              >
                <textarea
                  rows={3}
                  className="ui-textarea"
                  placeholder="Enter full address details..."
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </Field>

              {linkChoices.length > 0 ? (
                // Not a <label>: it holds several controls, and a label would name only the first.
                <div className="ui-field" role="group" aria-labelledby="loc-map-label">
                  <span className="ui-field-label" id="loc-map-label">
                    Google Maps URL
                  </span>
                  <div className="ui-segment loc-map-mode" role="radiogroup" aria-label="Map link">
                    {(
                      [
                        ['existing', 'Use Existing Map Link'],
                        ['new', 'Add New Map Link'],
                      ] as const
                    ).map(([mode, text]) => (
                      <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={mapLinkMode === mode}
                        className={mapLinkMode === mode ? 'is-on' : ''}
                        onClick={() => chooseMode(mode)}
                      >
                        {text}
                      </button>
                    ))}
                  </div>
                  {mapLinkMode === 'existing' ? (
                    <div className="loc-map-choices" role="radiogroup" aria-label="Existing map links">
                      <div className="loc-map-choices-title">Select existing location link</div>
                      {linkChoices.map((c) => {
                        const on = mapLink.trim() === c.link;
                        return (
                          <div key={c.link} className={`loc-map-choice${on ? ' is-on' : ''}`}>
                            <button
                              type="button"
                              role="radio"
                              aria-checked={on}
                              className="loc-map-choice-pick"
                              onClick={() => setMapLink(c.link)}
                            >
                              <span className="loc-map-choice-dot" aria-hidden="true" />
                              <Link2 size={14} aria-hidden="true" />
                              <span className="loc-map-choice-text">
                                <strong>{c.names.join(', ')}</strong>
                                <small title={c.link}>{c.link}</small>
                              </span>
                            </button>
                            <a
                              href={c.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="loc-map-choice-open"
                              aria-label={`Open the map link of ${c.names.join(', ')}`}
                              title="Open in Google Maps"
                            >
                              <ExternalLink size={13} />
                            </a>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <input
                      type="url"
                      className="ui-input"
                      aria-label="New Google Maps URL"
                      placeholder="https://maps.google.com/..."
                      value={mapLink}
                      onChange={(e) => setMapLink(e.target.value)}
                    />
                  )}
                  <span className="ui-field-hint">
                    Reuse the map link of another of this doctor&apos;s locations, or paste a new one
                  </span>
                </div>
              ) : (
                <Field
                  label="Google Maps URL"
                  hint="Direct map link for patient route navigation"
                >
                  <input
                    type="url"
                    className="ui-input"
                    placeholder="https://maps.google.com/..."
                    value={mapLink}
                    onChange={(e) => setMapLink(e.target.value)}
                  />
                </Field>
              )}
            </div>
          </Section>

          <Section title="Settings & Availability">
            <div className="space-y-3">
              <SwitchRow
                checked={isPrimary}
                onChange={setIsPrimary}
                title="Primary Practice Location"
                description="Designate this clinic or chamber as the doctor's primary practice base."
              />

              <SwitchRow
                checked={isActive}
                onChange={setIsActive}
                title="Active Status"
                description="Make this location visible and available for patient consultations."
              />
            </div>
          </Section>
        </div>

        <div className="ui-modal-foot">
          <button
            type="button"
            className="ui-btn"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="ui-btn ui-btn-primary"
            disabled={saving}
          >
            {saving ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <span>{editingLocation ? 'Save Changes' : 'Add Location'}</span>
            )}
          </button>
        </div>
      </form>

      <style>{`
        .loc-map-mode { margin-bottom: 8px; }
        .loc-map-choices { display: grid; gap: 6px; }
        .loc-map-choices-title {
          font-size: 11px; font-weight: 700; letter-spacing: .04em;
          text-transform: uppercase; color: #64748b;
        }
        .loc-map-choice {
          display: flex; align-items: center; gap: 4px;
          border: 1px solid #e2e8f0; border-radius: 10px; background: #fff;
        }
        .loc-map-choice.is-on { border-color: #2563eb; background: #eff6ff; }
        .loc-map-choice-pick {
          flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 10px;
          padding: 9px 4px 9px 12px; border: 0; background: transparent;
          font: inherit; text-align: left; cursor: pointer; color: #334155;
        }
        .loc-map-choice-dot {
          flex: none; box-sizing: border-box; width: 14px; height: 14px; border-radius: 50%;
          border: 2px solid #cbd5e1; background: #fff;
        }
        .loc-map-choice.is-on .loc-map-choice-dot { border: 4px solid #2563eb; }
        .loc-map-choice-text { min-width: 0; display: grid; }
        .loc-map-choice-text strong { font-size: 13px; color: #0f172a; }
        .loc-map-choice-text small {
          font-size: 11.5px; color: #64748b;
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }
        .loc-map-choice-open {
          flex: none; display: grid; place-items: center; width: 30px; height: 30px;
          margin-right: 6px; border-radius: 8px; color: #64748b;
        }
        .loc-map-choice-open:hover { background: #f1f5f9; color: #2563eb; }
        .location-form-drawer {
          width: min(560px, 100vw) !important;
          max-width: 560px !important;
        }
        @media (max-width: 640px) {
          .location-form-drawer {
            width: 100vw !important;
            max-width: 100vw !important;
            border-radius: 0 !important;
          }
          .location-form-drawer .ui-modal-head,
          .location-form-drawer .ui-modal-body,
          .location-form-drawer .ui-modal-foot {
            padding: 14px 16px !important;
          }
        }
        @media (max-width: 480px) {
          .location-form-drawer .ui-modal-foot {
            flex-direction: column-reverse !important;
            gap: 8px !important;
          }
          .location-form-drawer .ui-modal-foot button {
            width: 100% !important;
            justify-content: center !important;
          }
        }
      `}</style>
    </Modal>
  );
};
