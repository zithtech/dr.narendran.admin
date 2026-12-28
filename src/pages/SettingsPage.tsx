import { App, Spin } from 'antd';
import type { LucideIcon } from 'lucide-react';
import {
  Building2,
  Camera,
  Check,
  CheckCircle2,
  CloudUpload,
  Crop,
  Image as ImageIcon,
  RefreshCw,
  Save,
  Settings as SettingsIcon,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

import defaultBrandLogo from '../assets/brand-logo.png';
import { HeartbeatLoader } from '../components/ui/HeartbeatLoader';
import { ImageCropModal } from '../components/ui/ImageCropModal';
import { usePermission } from '../context/PermissionContext';
import api from '../utils/api';
import { getErrorMessage } from '../utils/errors';
import { getMediaProxyUrl } from '../utils/mediaProxy';
import { getUploadSizeError, MAX_UPLOAD_SIZE_MB } from '../utils/uploadLimits';
import { useMediaToken } from '../hooks/useMediaToken';
import { usePageRefresh } from '../hooks/usePageRefresh';

interface SettingsResponse {
  firstName?: string;
  lastName?: string;
  fullName?: string;
  logoUrl?: string | null;
}

interface LogoUploadResponse {
  logoUrl?: string;
}

/** Browser-only previews (not yet stored on the server). */
const isLocalPreview = (url: string) => url.startsWith('data:') || url.startsWith('blob:');

/** A saved logo URL from localStorage, ignoring previews and the bundled default logo. */
const storedLogo = (key: string): string => {
  const value = (localStorage.getItem(key) ?? '').trim();
  return value && !isLocalPreview(value) && !value.includes('brand-logo.png') ? value : '';
};

const setLocal = (key: string, value: string) => {
  if (value) {
    localStorage.setItem(key, value);
  } else {
    localStorage.removeItem(key);
  }
};


/** A titled card holding one group of settings. */
function SettingsSection({
  icon: Icon,
  title,
  description,
  action,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200/80 bg-white shadow-2xs">
      <div className="flex flex-col justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
            <Icon size={15} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm leading-5 font-bold text-slate-900">{title}</h2>
            <p className="text-[11.5px] leading-4 text-slate-500">{description}</p>
          </div>
        </div>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

export default function SettingsPage() {
  const { message } = App.useApp();
  // Re-render with each new media token, so the image URLs built here carry it.
  useMediaToken();
  const { canUpdate, canDelete, canManage } = usePermission();
  const isSettingsEditable =
    canUpdate('SETTINGS', ['USERS', 'ROLES']) || canManage('SETTINGS', ['USERS', 'ROLES']);
  const isSettingsDeletable =
    canDelete('SETTINGS', ['USERS', 'ROLES']) || canManage('SETTINGS', ['USERS', 'ROLES']);

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);

  // Name State
  const [firstName, setFirstName] = useState<string>('');
  const [lastName, setLastName] = useState<string>('');

  // Logo Versions State
  const [originalLogoUrl, setOriginalLogoUrl] = useState<string>('');
  const [croppedLogoUrl, setCroppedLogoUrl] = useState<string>('');
  const [activeVersion, setActiveVersion] = useState<'original' | 'cropped'>('original');

  // File currently being uploaded (logos are stored on the server as soon as they are chosen)
  const [uploadingFile, setUploadingFile] = useState<File | null>(null);

  // Crop Modal state
  const [isCropModalOpen, setIsCropModalOpen] = useState<boolean>(false);
  const [imageToCrop, setImageToCrop] = useState<string>('');

  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [livePreviewError, setLivePreviewError] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Active logo to display
  const activeLogo =
    activeVersion === 'cropped' && croppedLogoUrl
      ? croppedLogoUrl
      : originalLogoUrl || '';

  const activeDisplayLogo = activeLogo
    ? isLocalPreview(activeLogo)
      ? activeLogo
      : getMediaProxyUrl(activeLogo)
    : defaultBrandLogo;

  useEffect(() => {
    setLivePreviewError(false);
  }, [activeDisplayLogo]);

  /** Stores the logo versions and tells the layout (sidebar, navbar) to refresh. */
  const persistLogoState = (original: string, cropped: string, version: 'original' | 'cropped') => {
    const active = version === 'cropped' && cropped ? cropped : original;
    setLocal('adminOriginalLogoUrl', original);
    setLocal('adminCroppedLogoUrl', cropped);
    setLocal('adminLogoUrl', active);
    if (active) {
      localStorage.setItem('adminLogoActiveVersion', version);
    } else {
      localStorage.removeItem('adminLogoActiveVersion');
    }
    window.dispatchEvent(new Event('admin-logo-changed'));
    window.dispatchEvent(new Event('admin-settings-changed'));
  };

  // Fetch current settings on mount
  const fetchSettings = async () => {
    setLoading(true);
    try {
      const res = await api.get<SettingsResponse>('settings');
      if (res.data) {
        setFirstName(res.data.firstName || '');
        setLastName(res.data.lastName || '');

        // The server is the source of truth for the active logo. Local copies only
        // remember which stored version (original / cropped) the server URL is.
        const backendLogo = res.data.logoUrl?.trim() ?? '';
        let original = storedLogo('adminOriginalLogoUrl');
        let cropped = storedLogo('adminCroppedLogoUrl');
        let version: 'original' | 'cropped' = 'original';

        if (!backendLogo) {
          original = '';
          cropped = '';
        } else if (cropped && cropped === backendLogo) {
          version = 'cropped';
          if (!original) original = backendLogo;
        } else if (original !== backendLogo) {
          original = backendLogo;
          cropped = '';
        }

        setOriginalLogoUrl(original);
        setCroppedLogoUrl(cropped);
        setActiveVersion(version);
        persistLogoState(original, cropped, version);

        if (res.data.firstName) {
          localStorage.setItem('adminFirstName', res.data.firstName);
        }
        if (res.data.lastName) {
          localStorage.setItem('adminLastName', res.data.lastName);
        }
        if (res.data.fullName) {
          localStorage.setItem('adminFullName', res.data.fullName);
        }
        window.dispatchEvent(new Event('admin-settings-changed'));
      }
    } catch {
      // Fallback to the last values saved from the server
      const storedFirst = localStorage.getItem('adminFirstName') || '';
      const storedLast = localStorage.getItem('adminLastName') || '';
      const storedActive = storedLogo('adminLogoUrl');
      const storedOriginal = storedLogo('adminOriginalLogoUrl') || storedActive;
      const storedCropped = storedLogo('adminCroppedLogoUrl');
      const storedVersion: 'original' | 'cropped' =
        storedCropped && storedActive === storedCropped ? 'cropped' : 'original';
      const storedUser = localStorage.getItem('adminUsername') || 'adminweb123@gmail.com';

      if (storedFirst || storedLast) {
        setFirstName(storedFirst);
        setLastName(storedLast);
      } else {
        const parts = storedUser.split(/[\s@._]+/);
        setFirstName(parts[0] ? parts[0].charAt(0).toUpperCase() + parts[0].slice(1) : 'System');
        setLastName(parts[1] ? parts[1].charAt(0).toUpperCase() + parts[1].slice(1) : 'Admin');
      }

      setOriginalLogoUrl(storedOriginal);
      setCroppedLogoUrl(storedCropped);
      setActiveVersion(storedVersion);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchSettings();
  }, []);

  // A Refresh keeps the page on screen as its skeleton instead of the full-page spinner.
  const { refreshing, refresh: refreshPage } = usePageRefresh(fetchSettings);

  /** Uploads a logo file; the server stores it and makes it the active logo. */
  const uploadLogoFile = async (file: File): Promise<string> => {
    const formData = new FormData();
    formData.append('logo', file);
    const res = await api.post<LogoUploadResponse>('settings/logo', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    const url = res.data.logoUrl?.trim() ?? '';
    if (!url) throw new Error('The server did not return the uploaded logo.');
    return url;
  };

  // Handle Logo File Selection: upload straight away so the logo survives a reload
  const handleFileChange = async (file: File) => {
    if (!isSettingsEditable) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type.toLowerCase())) {
      message.error('Please upload a valid image file (PNG, JPG, JPEG or WebP).');
      return;
    }
    const sizeError = getUploadSizeError(file);
    if (sizeError) {
      message.error(sizeError);
      return;
    }
    if (uploadingFile) return;

    const previous = { original: originalLogoUrl, cropped: croppedLogoUrl, version: activeVersion };
    const preview = URL.createObjectURL(file);
    setUploadingFile(file);
    setOriginalLogoUrl(preview);
    setActiveVersion('original');

    try {
      const url = await uploadLogoFile(file);
      // A new original replaces any crop made from the previous image
      setOriginalLogoUrl(url);
      setCroppedLogoUrl('');
      setActiveVersion('original');
      persistLogoState(url, '', 'original');
      message.success('Logo uploaded. It is now used across the application.');
    } catch (err) {
      setOriginalLogoUrl(previous.original);
      setCroppedLogoUrl(previous.cropped);
      setActiveVersion(previous.version);
      message.error(getErrorMessage(err, 'Failed to upload the logo.'));
    } finally {
      URL.revokeObjectURL(preview);
      setUploadingFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  /** Cropping replaces the saved logo, so it needs the same permission as uploading one. */
  const canCropActiveLogo = Boolean(activeLogo) && isSettingsEditable;

  // Open Crop Modal
  const handleOpenCropModal = (imageSource?: string) => {
    if (!isSettingsEditable) return;
    const target = imageSource || originalLogoUrl || activeDisplayLogo || defaultBrandLogo;
    setImageToCrop(target);
    setIsCropModalOpen(true);
  };

  // Apply Crop Callback from ImageCropModal: upload the cropped version and make it active
  const handleApplyCrop = async (croppedDataUrl: string, croppedFile: File) => {
    if (!isSettingsEditable || uploadingFile) return;
    const previous = { cropped: croppedLogoUrl, version: activeVersion };
    setUploadingFile(croppedFile);
    setCroppedLogoUrl(croppedDataUrl);
    setActiveVersion('cropped');

    try {
      const url = await uploadLogoFile(croppedFile);
      setCroppedLogoUrl(url);
      setActiveVersion('cropped');
      persistLogoState(originalLogoUrl, url, 'cropped');
      message.success('Cropped logo saved and set as active!');
    } catch (err) {
      setCroppedLogoUrl(previous.cropped);
      setActiveVersion(previous.version);
      message.error(getErrorMessage(err, 'Failed to save the cropped logo.'));
    } finally {
      setUploadingFile(null);
    }
  };

  /** Makes an already uploaded logo URL the active one on the server. */
  const saveActiveLogoUrl = async (url: string) => {
    await api.put('settings/profile', {
      firstName,
      lastName,
      logoUrl: url,
    });
  };

  // Set Active Logo Version (Original vs Cropped)
  const handleSetActiveVersion = async (version: 'original' | 'cropped') => {
    const targetUrl = version === 'cropped' ? croppedLogoUrl : originalLogoUrl;
    if (!targetUrl || isLocalPreview(targetUrl)) return;

    try {
      await saveActiveLogoUrl(targetUrl);
    } catch (err) {
      message.error(getErrorMessage(err, 'Failed to change the active logo.'));
      return;
    }

    setActiveVersion(version);
    persistLogoState(originalLogoUrl, croppedLogoUrl, version);
    message.success(
      version === 'cropped'
        ? 'Cropped version is now active in the sidebar layout!'
        : 'Original logo is now active in the sidebar layout!',
    );
  };

  // Delete/Discard Cropped Version
  const handleRemoveCroppedVersion = async () => {
    if (activeVersion === 'cropped' && originalLogoUrl && !isLocalPreview(originalLogoUrl)) {
      try {
        await saveActiveLogoUrl(originalLogoUrl);
      } catch (err) {
        message.error(getErrorMessage(err, 'Failed to remove the cropped version.'));
        return;
      }
    }

    setCroppedLogoUrl('');
    setActiveVersion('original');
    persistLogoState(originalLogoUrl, '', 'original');
    message.info('Cropped version removed. Reverted to original logo.');
  };

  // Handle Remove/Revert to Default
  const handleRemoveAllLogos = async () => {
    try {
      await api.delete('settings/logo');
    } catch (err) {
      message.error(getErrorMessage(err, 'Failed to reset the logo.'));
      return;
    }

    setOriginalLogoUrl('');
    setCroppedLogoUrl('');
    setActiveVersion('original');
    persistLogoState('', '', 'original');
    message.info('Reverted to default system logo.');
  };

  // Handle Save
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() && !lastName.trim()) {
      message.error('Please provide at least a First Name or Last Name.');
      return;
    }

    setSaving(true);
    try {
      const cleanFirst = firstName.trim();
      const cleanLast = lastName.trim();

      // Logos are uploaded when chosen; only send the active one if it is a stored URL
      await api.put('settings/profile', {
        firstName: cleanFirst,
        lastName: cleanLast,
        ...(activeLogo && !isLocalPreview(activeLogo) ? { logoUrl: activeLogo } : {}),
      });

      // Update localStorage & notify layout
      localStorage.setItem('adminFirstName', cleanFirst);
      localStorage.setItem('adminLastName', cleanLast);
      const fullName = [cleanFirst, cleanLast].filter(Boolean).join(' ');
      localStorage.setItem('adminFullName', fullName);
      window.dispatchEvent(new Event('admin-settings-changed'));

      message.success('Settings saved successfully!');
    } catch (err: any) {
      const msg = err?.response?.data?.error || err?.message || 'Failed to save settings.';
      message.error(msg);
    } finally {
      setSaving(false);
    }
  };

  if (loading && !refreshing) {
    return (
      <div className="ui-page flex items-center justify-center min-h-[400px]">
        <div className="text-center space-y-3">
          <Spin size="large" />
          <p className="text-sm text-slate-500 font-medium">Loading settings...</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`ui-page ui-theme-teal w-full space-y-3 pb-12 ui-busy-host${refreshing ? ' is-busy' : ''}`}
      aria-busy={refreshing}
    >
      <HeartbeatLoader active={refreshing} label="Refreshing settings…" />
      {/* Page Header */}
      <header className="ui-busy-keep flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white shadow-2xs">
            <SettingsIcon size={17} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900 tracking-tight leading-tight">Settings</h1>
            <p className="text-xs text-slate-500 mt-0.5 font-normal leading-normal max-w-2xl break-words">
              Configure hospital identity, brand logo, and crop/zoom adjustments.
            </p>
          </div>
        </div>

        {/* Header Actions: Save and Refresh buttons */}
        <div className="flex items-center gap-2 flex-wrap shrink-0 w-full sm:w-auto justify-start sm:justify-end sm:pt-0.5">
          <button
            type="button"
            className="inline-flex items-center justify-center w-8 h-8 shrink-0 rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700 hover:bg-blue-50 transition-colors shadow-2xs cursor-pointer"
            onClick={() => {
              void refreshPage();
            }}
            disabled={refreshing}
            aria-busy={refreshing}
            aria-label="Refresh settings"
            title="Refresh"
          >
            <RefreshCw size={13} className={loading || refreshing ? 'animate-spin' : ''} />
          </button>

          {isSettingsEditable && (
            <button
              type="submit"
              form="settings-form"
              disabled={saving || Boolean(uploadingFile)}
              className="inline-flex items-center justify-center gap-1.5 h-8 px-3.5 shrink-0 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
              title="Save Changes"
            >
              {saving ? (
                <>
                  <Spin size="small" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save size={13} strokeWidth={2.2} />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          )}
        </div>
      </header>

      {/* Single Card Containing Everything */}
      <form id="settings-form" onSubmit={handleSave} className="space-y-3">
        <SettingsSection
          icon={Building2}
          title="Hospital identity"
          description="The name shown beside the logo in the sidebar."
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="firstName" className="block text-xs font-semibold text-slate-700 mb-1.5">
                First Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="firstName"
                type="text"
                required
                disabled={!isSettingsEditable}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Enter first name"
                className="w-full h-9.5 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all shadow-2xs disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>

            <div>
              <label htmlFor="lastName" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Last Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="lastName"
                type="text"
                required
                disabled={!isSettingsEditable}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Enter last name"
                className="w-full h-9.5 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-all shadow-2xs disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>
          </div>
        </SettingsSection>

        <SettingsSection
          icon={ImageIcon}
          title="Brand logo"
          description="Upload the hospital logo and check how it will look."
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
            {/* Left: Logo Upload */}
            <div className="flex flex-col space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Logo Upload
              </label>

              {/* Dropzone Container */}
              {isSettingsEditable && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragOver(false);
                    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                      void handleFileChange(e.dataTransfer.files[0]);
                    }
                  }}
                  onClick={() => {
                    if (!uploadingFile) fileInputRef.current?.click();
                  }}
                  aria-busy={uploadingFile ? true : undefined}
                  className={`flex-1 min-h-[160px] flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-5 text-center transition-all cursor-pointer ${
                    isDragOver
                      ? 'border-blue-500 bg-blue-50/50'
                      : 'border-slate-200 hover:border-blue-400 bg-slate-50/40 hover:bg-white'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/jpg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        void handleFileChange(e.target.files[0]);
                      }
                    }}
                  />

                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shadow-2xs mb-2">
                    <CloudUpload size={20} />
                  </div>
                  <span className="text-xs font-semibold text-slate-700">
                    Click to choose logo or drag &amp; drop
                  </span>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Supports PNG, JPG, JPEG or WebP (Max {MAX_UPLOAD_SIZE_MB} MB)
                  </p>
                </div>
              )}

              {/* Upload in progress */}
              {uploadingFile && (
                <div
                  role="status"
                  className="flex items-center gap-2 p-2.5 bg-blue-50/70 border border-blue-200/80 rounded-xl mt-2 min-w-0"
                >
                  <Spin size="small" />
                  <ImageIcon size={14} className="text-blue-600 shrink-0" />
                  <span className="text-xs font-medium text-slate-800 truncate">
                    Uploading {uploadingFile.name}
                  </span>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    ({(uploadingFile.size / 1024).toFixed(1)} KB)
                  </span>
                </div>
              )}

              {/* Status Info */}
              {originalLogoUrl && !uploadingFile && (
                <div className="flex items-center justify-between p-2.5 bg-emerald-50/70 border border-emerald-200/80 rounded-xl mt-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                    <span className="text-xs font-medium text-emerald-800 truncate">
                      Active logo configured
                    </span>
                  </div>
                  {isSettingsDeletable && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveAllLogos()}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:underline cursor-pointer shrink-0"
                    >
                      <Trash2 size={11} />
                      <span>Revert</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Right: Active Logo Preview (Hospital Emblem & Flat Display) */}
            <div className="flex flex-col space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-700">
                  Logo Preview
                </label>
                {activeLogo ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <Check size={11} strokeWidth={2.5} />
                    <span>Custom Logo Active</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                    <Check size={11} strokeWidth={2.5} />
                    <span>Default Brand Logo</span>
                  </span>
                )}
              </div>

              <div className="flex-1 min-h-[160px] rounded-xl border border-slate-200 bg-slate-50/60 p-4 flex flex-col items-center justify-center">
                {activeDisplayLogo && !livePreviewError ? (
                  <div className="w-full flex flex-col sm:flex-row items-center justify-center gap-4 p-4 rounded-xl bg-white border border-slate-200/80 shadow-2xs">
                    {/* Hospital Emblem Avatar */}
                    <div
                      className={`relative group shrink-0 ${canCropActiveLogo ? 'cursor-pointer' : ''}`}
                      onClick={canCropActiveLogo ? () => handleOpenCropModal(activeDisplayLogo) : undefined}
                      title={
                        canCropActiveLogo
                          ? 'Click to crop and adjust emblem'
                          : activeLogo
                            ? 'Hospital logo'
                            : 'Default Brand Logo (Eclat Medi)'
                      }
                    >
                      <div className="w-20 h-20 rounded-xl overflow-hidden border-2 border-slate-200 bg-white p-1 flex items-center justify-center transition-transform group-hover:scale-105 shadow-2xs">
                        <img
                          src={activeDisplayLogo}
                          alt="Hospital Logo Preview"
                          className="w-full h-full object-contain"
                          onError={() => setLivePreviewError(true)}
                        />
                      </div>
                      {canCropActiveLogo && (
                        <>
                          <div className="absolute inset-0 rounded-xl bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[9px] font-semibold pointer-events-none">
                            <Camera size={16} className="text-white mb-0.5" />
                            <span>Edit Logo</span>
                          </div>
                          <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-md border-2 border-white">
                            <Camera size={11} />
                          </div>
                        </>
                      )}
                    </div>

                    {/* Hospital Emblem Details */}
                    <div className="flex flex-col items-center sm:items-start text-center sm:text-left space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-800">
                          {activeLogo ? 'Custom Hospital Logo' : 'Default Brand Logo'}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            activeLogo
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-blue-50 text-blue-700 border border-blue-200'
                          }`}
                        >
                          {activeLogo ? 'Custom Active' : 'Default Active'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 max-w-[220px]">
                        {activeLogo
                          ? 'Custom uploaded logo active across navigation, sidebar, and headers.'
                          : 'Official ECLAT MEDI default logo active. Upload a custom logo above to replace it.'}
                      </p>
                      {canCropActiveLogo && (
                        <button
                          type="button"
                          onClick={() => handleOpenCropModal(activeDisplayLogo)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer pt-0.5"
                        >
                          <Crop size={12} />
                          <span>Crop &amp; Adjust Logo</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-400 gap-2 p-6 text-center">
                    <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400">
                      <ImageIcon size={22} />
                    </div>
                    <span className="text-xs font-medium text-slate-500">
                      No logo uploaded yet
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Upload an image to preview it here
                    </span>
                  </div>
                )}
                <div className="mt-3 w-full">
                  <div className="mb-1.5 text-[10.5px] font-semibold tracking-wider text-slate-400 uppercase">
                    In the sidebar
                  </div>
                  <div
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2.5"
                    style={{ background: 'var(--nav-bg, #1f3444)' }}
                  >
                    <img
                      src={livePreviewError ? defaultBrandLogo : activeDisplayLogo}
                      alt=""
                      className="h-9 w-9 shrink-0 rounded-lg bg-white object-contain p-[3px]"
                    />
                    <div className="min-w-0 leading-tight">
                      <div
                        className="truncate text-sm font-bold"
                        style={{ color: 'var(--nav-strong, #ffffff)' }}
                      >
                        {firstName.trim() || 'Hospital name'}
                      </div>
                      <div
                        className="truncate text-xs"
                        style={{ color: 'var(--nav-muted, #94a3b8)' }}
                      >
                        {lastName.trim()}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </SettingsSection>

          {/* Section: Logo Versions (Original vs Cropped & Zoomed) */}
          {(originalLogoUrl || croppedLogoUrl) && (
            <SettingsSection
              icon={Crop}
              title="Logo versions & crop options"
              description="Keep the original or a cropped version, and choose which one the sidebar shows."
              action={
                isSettingsEditable && (
                  <button
                    type="button"
                    onClick={() => handleOpenCropModal()}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100/80 text-blue-700 text-xs font-semibold transition-colors shadow-2xs cursor-pointer self-start sm:self-auto shrink-0"
                  >
                    <Crop size={13} />
                    <span>Crop &amp; Edit Logo</span>
                  </button>
                )
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* 1. Original Logo Version Card */}
                <div
                  className={`p-4 rounded-xl border transition-all ${
                    activeVersion === 'original'
                      ? 'border-blue-500 bg-blue-50/20 shadow-2xs ring-2 ring-blue-500/20'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-slate-800">Original Logo</span>
                    {activeVersion === 'original' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-blue-600 text-white border border-blue-600">
                        <Check size={11} strokeWidth={2.5} />
                        <span>Active</span>
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-slate-100 text-slate-500">
                        Inactive
                      </span>
                    )}
                  </div>

                  <div className="h-28 rounded-lg bg-slate-50 border border-slate-200/70 p-2 flex items-center justify-center overflow-hidden mb-3">
                    {originalLogoUrl ? (
                      <img
                        src={
                          originalLogoUrl.startsWith('data:') || originalLogoUrl.startsWith('blob:')
                            ? originalLogoUrl
                            : getMediaProxyUrl(originalLogoUrl)
                        }
                        alt="Original Logo Version"
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-400">No original logo</span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    {activeVersion !== 'original' && isSettingsEditable ? (
                      <button
                        type="button"
                        onClick={() => void handleSetActiveVersion('original')}
                        className="inline-flex items-center gap-1 h-7.5 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-2xs transition-colors cursor-pointer"
                      >
                        <Check size={12} />
                        <span>Set as Active</span>
                      </button>
                    ) : activeVersion === 'original' ? (
                      <span className="text-[11px] font-semibold text-blue-700">
                        Currently displayed
                      </span>
                    ) : (
                      <span />
                    )}

                    {isSettingsEditable && (
                      <button
                        type="button"
                        onClick={() => handleOpenCropModal(originalLogoUrl)}
                        className="inline-flex items-center gap-1 h-7.5 px-2.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100/70 text-xs font-semibold text-blue-700 transition-colors cursor-pointer shadow-2xs ml-auto"
                        title="Open crop and adjust tool"
                      >
                        <Crop size={12} />
                        <span>Crop / Edit</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* 2. Cropped Emblem Version Card */}
                {croppedLogoUrl ? (
                  <div
                    className={`p-4 rounded-xl border transition-all ${
                      activeVersion === 'cropped'
                        ? 'border-blue-500 bg-blue-50/20 shadow-2xs ring-2 ring-blue-500/20'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-800">Cropped Emblem</span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                          Custom Version
                        </span>
                      </div>
                      {activeVersion === 'cropped' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-blue-600 text-white border border-blue-600">
                          <Check size={11} strokeWidth={2.5} />
                          <span>Active</span>
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-slate-100 text-slate-500">
                          Inactive
                        </span>
                      )}
                    </div>

                    <div className="h-28 rounded-lg bg-slate-50 border border-slate-200/70 p-2 flex items-center justify-center overflow-hidden mb-3">
                      <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-blue-400 shadow-sm bg-white flex items-center justify-center">
                        <img
                          src={
                            croppedLogoUrl.startsWith('data:') || croppedLogoUrl.startsWith('blob:')
                              ? croppedLogoUrl
                              : getMediaProxyUrl(croppedLogoUrl)
                          }
                          alt="Cropped Hospital Emblem"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      {activeVersion !== 'cropped' && isSettingsEditable ? (
                        <button
                          type="button"
                          onClick={() => void handleSetActiveVersion('cropped')}
                          className="inline-flex items-center gap-1 h-7.5 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-2xs transition-colors cursor-pointer"
                        >
                          <Check size={12} />
                          <span>Set as Active</span>
                        </button>
                      ) : activeVersion === 'cropped' ? (
                        <span className="text-[11px] font-semibold text-blue-700">
                          Currently displayed
                        </span>
                      ) : (
                        <span />
                      )}

                      <div className="flex items-center gap-1.5 ml-auto">
                        {isSettingsEditable && (
                          <button
                            type="button"
                            onClick={() => handleOpenCropModal(originalLogoUrl)}
                            className="inline-flex items-center gap-1 h-7.5 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer shadow-2xs"
                            title="Tweak crop"
                          >
                            <Crop size={11} />
                            <span>Adjust</span>
                          </button>
                        )}

                        {/* While the crop is active, removing it also changes the active logo (an update). */}
                        {isSettingsDeletable && (activeVersion !== 'cropped' || isSettingsEditable) && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveCroppedVersion()}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Delete cropped version"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ) : isSettingsEditable ? (
                  <div
                    onClick={() => handleOpenCropModal(originalLogoUrl)}
                    className="p-4 rounded-xl border-2 border-dashed border-slate-200 hover:border-blue-400 bg-slate-50/40 hover:bg-blue-50/10 flex flex-col items-center justify-center text-center transition-all cursor-pointer min-h-[170px]"
                  >
                    <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mb-2 shadow-2xs">
                      <Crop size={18} />
                    </div>
                    <span className="text-xs font-bold text-slate-700">No Cropped Version Yet</span>
                    <p className="text-[11px] text-slate-400 mt-1 max-w-[220px]">
                      Click here to zoom in, pan, and adjust your hospital logo.
                    </p>
                    <span className="inline-flex items-center gap-1 mt-3 px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold shadow-2xs transition-colors">
                      <Crop size={12} />
                      <span>Crop / Edit Logo</span>
                    </span>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/40 flex items-center justify-center text-center min-h-[170px]">
                    <span className="text-xs font-medium text-slate-500">No cropped version</span>
                  </div>
                )}
              </div>
            </SettingsSection>
          )}
      </form>

      {/* Interactive Crop & Zoom Modal */}
      <ImageCropModal
        isOpen={isCropModalOpen && isSettingsEditable}
        imageSrc={imageToCrop}
        onClose={() => setIsCropModalOpen(false)}
        onApplyCrop={(url, file) => {
          void handleApplyCrop(url, file);
        }}
      />
    </div>
  );
}
