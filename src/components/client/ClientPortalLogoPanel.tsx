import { App, Spin } from 'antd';
import type { LucideIcon } from 'lucide-react';
import {
  Camera,
  Check,
  CheckCircle2,
  CloudUpload,
  Crop,
  Image as ImageIcon,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

import defaultBrandLogo from '../../assets/brand-logo.png';
import { CLIENT_PORTAL_LOGO_CHANGED } from '../../hooks/useClientPortalLogo';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';
import { getUploadSizeError, MAX_UPLOAD_SIZE_MB } from '../../utils/uploadLimits';
import { ImageCropModal } from '../ui/ImageCropModal';

const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
const LOGO_ENDPOINT = 'lab-portal/settings/logo';

export type LogoVersion = 'original' | 'cropped';

/** The lab's logo, as the lab-portal settings endpoints return it. */
export interface LabLogo {
  /** The active logo ('' = the Client Portal's default logo). */
  logoUrl: string;
  /** A short-lived link to the active logo ('' = the default logo). */
  logoDisplayUrl: string;
  activeVersion: LogoVersion;
  original: { url: string; displayUrl: string };
  cropped: { url: string; displayUrl: string };
}

export const NO_LAB_LOGO: LabLogo = {
  logoUrl: '',
  logoDisplayUrl: '',
  activeVersion: 'original',
  original: { url: '', displayUrl: '' },
  cropped: { url: '', displayUrl: '' },
};

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

function toVersion(value: unknown): { url: string; displayUrl: string } {
  const v = (value ?? {}) as { url?: unknown; displayUrl?: unknown };
  return { url: text(v.url), displayUrl: text(v.displayUrl) };
}

export function toLabLogo(data: unknown): LabLogo {
  const d = (data ?? {}) as Record<string, unknown>;
  return {
    logoUrl: text(d.logoUrl),
    logoDisplayUrl: text(d.logoDisplayUrl),
    activeVersion: d.activeVersion === 'cropped' ? 'cropped' : 'original',
    original: toVersion(d.original),
    cropped: toVersion(d.cropped),
  };
}

/** The signed-in lab's name, as the portal layout keeps it. */
function storedLabName(): string {
  try {
    const lab = JSON.parse(localStorage.getItem('labClientLab') ?? 'null') as {
      name?: unknown;
    } | null;
    return typeof lab?.name === 'string' ? lab.name : '';
  } catch {
    return '';
  }
}

/** Tells the open portal (sidebar, drawer) to load the new logo. */
function announceChange() {
  window.dispatchEvent(new Event(CLIENT_PORTAL_LOGO_CHANGED));
}

const textOr = (value: string | null | undefined, fallback: string) => {
  // The first non-empty text, else the fallback.
  return [value?.trim()].find(Boolean) ?? fallback;
};

/** A titled card holding one group of settings (as on the Admin App Settings page). */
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

function ActiveBadge({ active }: { active: boolean }) {
  return active ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-blue-600 bg-blue-600 px-2 py-0.5 text-[10.5px] font-bold text-white">
      <Check size={11} strokeWidth={2.5} />
      <span>Active</span>
    </span>
  ) : (
    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium text-slate-500">
      Inactive
    </span>
  );
}

/**
 * The lab's own Client Portal logo, with the Admin App's logo behaviour: upload,
 * preview, an original and a cropped version, the active one chosen (Active /
 * Inactive), and Revert to the default logo. Shown in the lab's portal sidebar and
 * on the Client Portal login and password pages. Separate from the Admin App logo
 * and from every other lab's logo.
 */
export function ClientPortalLogoPanel({
  logo,
  onLogoChange,
}: {
  logo: LabLogo;
  onLogoChange: (logo: LabLogo) => void;
}) {
  const { message } = App.useApp();
  const [uploadingFile, setUploadingFile] = useState<File | null>(null);
  // A local image shown while it uploads (a new original or a cropped version).
  const [preview, setPreview] = useState<{ version: LogoVersion; url: string } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  // The preview image that could not be loaded (then the default logo is shown).
  const [failedPreview, setFailedPreview] = useState('');
  // The original, read through the session for the crop tool (a local copy: the
  // crop tool cannot read the signed storage link).
  const [cropSource, setCropSource] = useState('');
  const [loadingCrop, setLoadingCrop] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const originalShown = preview?.version === 'original' ? preview.url : logo.original.displayUrl;
  const croppedShown =
    preview?.version === 'cropped'
      ? preview.url
      : preview?.version === 'original'
        ? ''
        : logo.cropped.displayUrl;
  const activeVersion: LogoVersion = preview ? preview.version : logo.activeVersion;
  const hasOriginal = Boolean(preview?.version === 'original' || logo.original.url);
  const hasCropped = Boolean(croppedShown);
  const hasLogo = hasOriginal || hasCropped;
  const activeShown = activeVersion === 'cropped' && croppedShown ? croppedShown : originalShown;
  const activeDisplayLogo = activeShown || defaultBrandLogo;
  const shownPreview = failedPreview === activeDisplayLogo ? defaultBrandLogo : activeDisplayLogo;
  const busy = uploadingFile !== null;
  const canCrop = Boolean(logo.original.url) && !busy;

  // As the portal sidebar shows it: the signed-in lab's name over 'Client Portal'.
  const firstName = textOr(storedLabName(), 'Lab');
  const lastName = 'Client Portal';

  useEffect(
    () => () => {
      if (cropSource) URL.revokeObjectURL(cropSource);
    },
    [cropSource],
  );

  /** Saves a server answer and tells the open portal. */
  const apply = (data: unknown) => {
    onLogoChange(toLabLogo(data));
    announceChange();
  };

  const upload = async (file: File, version: LogoVersion, previewUrl?: string) => {
    if (busy) return;
    if (!ACCEPTED_TYPES.includes(file.type.toLowerCase())) {
      message.error('Please upload a valid image file (PNG, JPG, JPEG or WebP).');
      return;
    }
    const sizeError = getUploadSizeError(file);
    if (sizeError) {
      message.error(sizeError);
      return;
    }

    const localUrl = previewUrl ?? URL.createObjectURL(file);
    setPreview({ version, url: localUrl });
    setUploadingFile(file);
    try {
      const formData = new FormData();
      formData.append('version', version);
      formData.append('logo', file);
      const res = await api.post(LOGO_ENDPOINT, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const saved = toLabLogo(res.data);
      if (!saved.logoUrl) throw new Error('The server did not return the uploaded logo.');
      apply(res.data);
      message.success(
        version === 'cropped'
          ? 'Cropped logo saved and set as active!'
          : 'Logo uploaded. It is now used across your Client Portal.',
      );
    } catch (err) {
      message.error(
        getErrorMessage(
          err,
          version === 'cropped' ? 'Failed to save the cropped logo.' : 'Failed to upload the logo.',
        ),
      );
    } finally {
      setPreview(null);
      if (!previewUrl) URL.revokeObjectURL(localUrl);
      setUploadingFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const setActive = async (version: LogoVersion) => {
    try {
      const res = await api.put(`${LOGO_ENDPOINT}/active`, { version });
      apply(res.data);
      message.success(
        version === 'cropped'
          ? 'Cropped version is now active in the sidebar layout!'
          : 'Original logo is now active in the sidebar layout!',
      );
    } catch (err) {
      message.error(getErrorMessage(err, 'Failed to change the active logo.'));
    }
  };

  const removeCropped = async () => {
    try {
      const res = await api.delete(`${LOGO_ENDPOINT}/cropped`);
      apply(res.data);
      message.info('Cropped version removed. Reverted to original logo.');
    } catch (err) {
      message.error(getErrorMessage(err, 'Failed to remove the cropped version.'));
    }
  };

  const revertToDefault = async () => {
    try {
      const res = await api.delete(LOGO_ENDPOINT);
      apply(res.data);
      message.info('Reverted to default system logo.');
    } catch (err) {
      message.error(getErrorMessage(err, 'Failed to reset the logo.'));
    }
  };

  /** Opens the crop tool on the original, as the Admin App does. */
  const openCrop = async () => {
    if (!canCrop || loadingCrop) return;
    setLoadingCrop(true);
    try {
      const res = await api.get<Blob>(`${LOGO_ENDPOINT}/file`, {
        params: { version: 'original' },
        responseType: 'blob',
      });
      setCropSource(URL.createObjectURL(res.data));
    } catch (err) {
      message.error(getErrorMessage(err, 'Could not open the logo for cropping.'));
    } finally {
      setLoadingCrop(false);
    }
  };

  const chooseFile = () => {
    if (!busy) fileInputRef.current?.click();
  };

  return (
    <div className="space-y-3">
      <SettingsSection
        icon={ImageIcon}
        title="Brand logo"
        description="Upload your Client Portal logo and check how it will look."
      >
        <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
          {/* Left: Logo Upload */}
          <div className="flex flex-col space-y-2">
            <span className="block text-xs font-semibold text-slate-700">Logo Upload</span>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                const file = e.dataTransfer.files[0];
                if (file) void upload(file, 'original');
              }}
              onClick={chooseFile}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  chooseFile();
                }
              }}
              role="button"
              tabIndex={0}
              aria-label="Choose a logo for your Client Portal"
              aria-busy={busy ? true : undefined}
              className={`flex min-h-[160px] flex-1 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center transition-all ${
                isDragOver
                  ? 'border-blue-500 bg-blue-50/50'
                  : 'border-slate-200 bg-slate-50/40 hover:border-blue-400 hover:bg-white'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp"
                className="hidden"
                data-testid="client-portal-logo-input"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void upload(file, 'original');
                }}
              />
              <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 shadow-2xs">
                <CloudUpload size={20} />
              </div>
              <span className="text-xs font-semibold text-slate-700">
                Click to choose logo or drag &amp; drop
              </span>
              <p className="mt-1 text-[11px] text-slate-400">
                Supports PNG, JPG, JPEG or WebP (Max {MAX_UPLOAD_SIZE_MB} MB)
              </p>
            </div>

            {uploadingFile && (
              <div
                role="status"
                className="mt-2 flex min-w-0 items-center gap-2 rounded-xl border border-blue-200/80 bg-blue-50/70 p-2.5"
              >
                <Spin size="small" />
                <ImageIcon size={14} className="shrink-0 text-blue-600" />
                <span className="truncate text-xs font-medium text-slate-800">
                  Uploading {uploadingFile.name}
                </span>
                <span className="shrink-0 text-[11px] text-slate-400">
                  ({(uploadingFile.size / 1024).toFixed(1)} KB)
                </span>
              </div>
            )}

            {hasLogo && !busy && (
              <div className="mt-2 flex items-center justify-between rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <CheckCircle2 size={14} className="shrink-0 text-emerald-600" />
                  <span className="truncate text-xs font-medium text-emerald-800">
                    Active logo configured
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void revertToDefault();
                  }}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:underline"
                >
                  <Trash2 size={11} />
                  <span>Revert</span>
                </button>
              </div>
            )}
          </div>

          {/* Right: Active Logo Preview */}
          <div className="flex flex-col space-y-2">
            <div className="flex items-center justify-between">
              <span className="block text-xs font-semibold text-slate-700">Logo Preview</span>
              {hasLogo ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700">
                  <Check size={11} strokeWidth={2.5} />
                  <span>Custom Logo Active</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10.5px] font-bold text-blue-700">
                  <Check size={11} strokeWidth={2.5} />
                  <span>Default Brand Logo</span>
                </span>
              )}
            </div>

            <div className="flex min-h-[160px] flex-1 flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex w-full flex-col items-center justify-center gap-4 rounded-xl border border-slate-200/80 bg-white p-4 shadow-2xs sm:flex-row">
                <button
                  type="button"
                  disabled={!canCrop}
                  className={`group relative shrink-0 ${canCrop ? 'cursor-pointer' : 'cursor-default'}`}
                  onClick={() => {
                    void openCrop();
                  }}
                  title={
                    canCrop
                      ? 'Click to crop and adjust emblem'
                      : hasLogo
                        ? 'Client Portal logo'
                        : 'Default Brand Logo'
                  }
                >
                  <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border-2 border-slate-200 bg-white p-1 shadow-2xs transition-transform group-hover:scale-105">
                    <img
                      src={shownPreview}
                      alt="Client Portal Logo Preview"
                      className="h-full w-full object-contain"
                      onError={() => setFailedPreview(activeDisplayLogo)}
                    />
                  </div>
                  {canCrop && (
                    <>
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-black/40 text-[9px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                        <Camera size={16} className="mb-0.5 text-white" />
                        <span>Edit Logo</span>
                      </div>
                      <div className="absolute -right-1 -bottom-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-blue-600 text-white shadow-md">
                        <Camera size={11} />
                      </div>
                    </>
                  )}
                </button>

                <div className="flex flex-col items-center space-y-1 text-center sm:items-start sm:text-left">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-800">
                      {hasLogo ? 'Custom Client Portal Logo' : 'Default Brand Logo'}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        hasLogo
                          ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border border-blue-200 bg-blue-50 text-blue-700'
                      }`}
                    >
                      {hasLogo ? 'Custom Active' : 'Default Active'}
                    </span>
                  </div>
                  <p className="max-w-[220px] text-[11px] text-slate-500">
                    {hasLogo
                      ? 'Custom logo active in your portal sidebar and on the Client Portal sign-in pages.'
                      : 'The default logo is active. Upload a custom logo to replace it.'}
                  </p>
                  {canCrop && (
                    <button
                      type="button"
                      onClick={() => {
                        void openCrop();
                      }}
                      disabled={loadingCrop}
                      className="inline-flex cursor-pointer items-center gap-1 pt-0.5 text-[11px] font-semibold text-blue-600 hover:text-blue-700 disabled:cursor-wait disabled:opacity-60"
                    >
                      <Crop size={12} />
                      <span>{loadingCrop ? 'Opening…' : 'Crop & Adjust Logo'}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-3 w-full">
                <div className="mb-1.5 text-[10.5px] font-semibold tracking-wider text-slate-400 uppercase">
                  In the sidebar
                </div>
                <div
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2.5"
                  style={{ background: 'var(--nav-bg, #1f3444)' }}
                >
                  <img
                    src={shownPreview}
                    alt=""
                    className="h-9 w-9 shrink-0 rounded-lg bg-white object-contain p-[3px]"
                  />
                  <div className="min-w-0 leading-tight">
                    <div
                      className="truncate text-sm font-bold"
                      style={{ color: 'var(--nav-strong, #ffffff)' }}
                    >
                      {firstName}
                    </div>
                    <div
                      className="truncate text-xs"
                      style={{ color: 'var(--nav-muted, #94a3b8)' }}
                    >
                      {lastName}
                    </div>
                  </div>
                </div>
              </div>
              <p className="mt-2 w-full text-[11px] text-slate-400">
                Only for your Client Portal: it does not change the hospital&apos;s Admin App logo
                or any other lab&apos;s portal.
              </p>
            </div>
          </div>
        </div>
      </SettingsSection>

      {/* Logo Versions (Original vs Cropped), with the active one chosen */}
      {hasLogo && (
        <SettingsSection
          icon={Crop}
          title="Logo versions & crop options"
          description="Keep the original or a cropped version, and choose which one the sidebar shows."
          action={
            canCrop && (
              <button
                type="button"
                onClick={() => {
                  void openCrop();
                }}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 self-start rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 shadow-2xs transition-colors hover:bg-blue-100/80 sm:self-auto"
              >
                <Crop size={13} />
                <span>Crop &amp; Edit Logo</span>
              </button>
            )
          }
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* 1. Original Logo Version Card */}
            <div
              data-testid="logo-version-original"
              className={`rounded-xl border p-4 transition-all ${
                activeVersion === 'original'
                  ? 'border-blue-500 bg-blue-50/20 shadow-2xs ring-2 ring-blue-500/20'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">Original Logo</span>
                <ActiveBadge active={activeVersion === 'original'} />
              </div>

              <div className="mb-3 flex h-28 items-center justify-center overflow-hidden rounded-lg border border-slate-200/70 bg-slate-50 p-2">
                {originalShown ? (
                  <img
                    src={originalShown}
                    alt="Original Logo Version"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[11px] text-slate-400">No original logo</span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                {activeVersion !== 'original' && logo.original.url && !busy ? (
                  <button
                    type="button"
                    onClick={() => {
                      void setActive('original');
                    }}
                    className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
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

                {canCrop && (
                  <button
                    type="button"
                    onClick={() => {
                      void openCrop();
                    }}
                    className="ml-auto inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 shadow-2xs transition-colors hover:bg-blue-100/70"
                    title="Open crop and adjust tool"
                  >
                    <Crop size={12} />
                    <span>Crop / Edit</span>
                  </button>
                )}
              </div>
            </div>

            {/* 2. Cropped Emblem Version Card */}
            {hasCropped ? (
              <div
                data-testid="logo-version-cropped"
                className={`rounded-xl border p-4 transition-all ${
                  activeVersion === 'cropped'
                    ? 'border-blue-500 bg-blue-50/20 shadow-2xs ring-2 ring-blue-500/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-800">Cropped Emblem</span>
                    <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                      Custom Version
                    </span>
                  </div>
                  <ActiveBadge active={activeVersion === 'cropped'} />
                </div>

                <div className="mb-3 flex h-28 items-center justify-center overflow-hidden rounded-lg border border-slate-200/70 bg-slate-50 p-2">
                  <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-blue-400 bg-white shadow-sm">
                    <img
                      src={croppedShown}
                      alt="Cropped Client Portal Emblem"
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  {activeVersion !== 'cropped' && !busy ? (
                    <button
                      type="button"
                      onClick={() => {
                        void setActive('cropped');
                      }}
                      className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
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

                  <div className="ml-auto flex items-center gap-1.5">
                    {canCrop && (
                      <button
                        type="button"
                        onClick={() => {
                          void openCrop();
                        }}
                        className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 shadow-2xs transition-colors hover:bg-slate-50"
                        title="Tweak crop"
                      >
                        <Crop size={11} />
                        <span>Adjust</span>
                      </button>
                    )}
                    {!busy && (
                      <button
                        type="button"
                        onClick={() => {
                          void removeCropped();
                        }}
                        className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                        title="Delete cropped version"
                        aria-label="Delete cropped version"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : canCrop ? (
              <div
                onClick={() => {
                  void openCrop();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void openCrop();
                  }
                }}
                role="button"
                tabIndex={0}
                className="flex min-h-[170px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/40 p-4 text-center transition-all hover:border-blue-400 hover:bg-blue-50/10"
              >
                <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-blue-50 text-blue-600 shadow-2xs">
                  <Crop size={18} />
                </div>
                <span className="text-xs font-bold text-slate-700">No Cropped Version Yet</span>
                <p className="mt-1 max-w-[220px] text-[11px] text-slate-400">
                  Click here to zoom in, pan, and adjust your Client Portal logo.
                </p>
                <span className="mt-3 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1 text-[11px] font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700">
                  <Crop size={12} />
                  <span>Crop / Edit Logo</span>
                </span>
              </div>
            ) : (
              <div className="flex min-h-[170px] items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/40 p-4 text-center">
                <span className="text-xs font-medium text-slate-500">No cropped version</span>
              </div>
            )}
          </div>
        </SettingsSection>
      )}

      {/* Interactive Crop & Zoom Modal */}
      <ImageCropModal
        isOpen={cropSource !== ''}
        imageSrc={cropSource}
        onClose={() => setCropSource('')}
        onApplyCrop={(dataUrl, file) => {
          setCropSource('');
          void upload(file, 'cropped', dataUrl);
        }}
      />
    </div>
  );
}
