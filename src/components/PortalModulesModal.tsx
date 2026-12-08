import { App, Button, Spin, Switch, Tabs, Tag } from 'antd';
import { Lock, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { usePermission } from '../context/PermissionContext';
import api from '../utils/api';
import { Modal } from './ui/Modal';

type PortalType = 'PATIENT' | 'DOCTOR' | 'ADMIN';

interface RbacModuleItem {
  slug: string;
  name: string;
  description?: string | null;
}

interface PortalModuleEntry {
  module_slug: string;
  is_mandatory: boolean;
  is_enabled: boolean;
}

interface PortalModulesModalProps {
  open: boolean;
  onClose: () => void;
}

const PORTAL_LABELS: Record<PortalType, string> = {
  PATIENT: 'Patient Login',
  DOCTOR: 'Doctor Login',
  ADMIN: 'Admin / Super Admin Login',
};

export default function PortalModulesModal({ open, onClose }: PortalModulesModalProps) {
  const { message } = App.useApp();
  const { refreshPermissions } = usePermission();

  const [activePortal, setActivePortal] = useState<PortalType>('PATIENT');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modules, setModules] = useState<RbacModuleItem[]>([]);
  const [portals, setPortals] = useState<Record<PortalType, PortalModuleEntry[]>>({
    PATIENT: [],
    DOCTOR: [],
    ADMIN: [],
  });

  const loadConfigs = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/rbac/portal-modules');
      const payload = res.data?.data ?? res.data ?? {};
      setModules(Array.isArray(payload.modules) ? payload.modules : []);
      if (payload.portals) {
        setPortals({
          PATIENT: Array.isArray(payload.portals.PATIENT) ? payload.portals.PATIENT : [],
          DOCTOR: Array.isArray(payload.portals.DOCTOR) ? payload.portals.DOCTOR : [],
          ADMIN: Array.isArray(payload.portals.ADMIN) ? payload.portals.ADMIN : [],
        });
      }
    } catch (err: any) {
      void message.error(err?.response?.data?.error || 'Failed to load portal module configurations');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    if (open) {
      void loadConfigs();
    }
  }, [open, loadConfigs]);

  const handleToggleEnabled = (slug: string, checked: boolean) => {
    setPortals((prev) => ({
      ...prev,
      [activePortal]: prev[activePortal].map((item) =>
        item.module_slug === slug
          ? { ...item, is_enabled: item.is_mandatory ? true : checked }
          : item,
      ),
    }));
  };

  const handleToggleMandatory = (slug: string, checked: boolean) => {
    setPortals((prev) => ({
      ...prev,
      [activePortal]: prev[activePortal].map((item) =>
        item.module_slug === slug
          ? { ...item, is_mandatory: checked, is_enabled: checked ? true : item.is_enabled }
          : item,
      ),
    }));
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      await api.put(`/rbac/portal-modules/${activePortal}`, {
        modules: portals[activePortal],
      });
      await refreshPermissions();
      void message.success(`${PORTAL_LABELS[activePortal]} modules updated successfully`);
    } catch (err: any) {
      void message.error(err?.response?.data?.error || 'Failed to save portal module configuration');
    } finally {
      setSaving(false);
    }
  };

  const currentList = portals[activePortal] ?? [];
  const entryMap = new Map(currentList.map((e) => [e.module_slug, e]));

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      variant="drawer"
      size="lg"
      title={
        <div className="flex items-center gap-2">
          <ShieldCheck size={18} className="text-blue-600" />
          <span>Portal Default Modules</span>
        </div>
      }
      description="Configure mandatory and optional modules for Patient, Doctor, and Admin portals."
    >
      <div className="ui-modal-form flex flex-col h-full">
        <div className="ui-modal-body flex-1 overflow-y-auto space-y-3">
          <Tabs
            activeKey={activePortal}
            onChange={(k) => setActivePortal(k as PortalType)}
            items={(['PATIENT', 'DOCTOR', 'ADMIN'] as PortalType[]).map((portal) => ({
              key: portal,
              label: PORTAL_LABELS[portal],
            }))}
          />

          {loading ? (
            <div className="flex justify-center py-12">
              <Spin />
            </div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white">
              {modules.map((mod) => {
                const entry = entryMap.get(mod.slug) ?? {
                  module_slug: mod.slug,
                  is_mandatory: false,
                  is_enabled: false,
                };
                return (
                  <div
                    key={mod.slug}
                    className="flex items-center justify-between gap-4 px-4 py-2.5 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-slate-900">{mod.name}</span>
                        {entry.is_mandatory && (
                          <Tag color="blue" className="m-0 text-[11px] inline-flex items-center gap-1">
                            <Lock size={10} /> Mandatory
                          </Tag>
                        )}
                      </div>
                      <div className="text-xs text-slate-400">{mod.slug}</div>
                    </div>

                    <div className="flex items-center gap-5 shrink-0">
                      <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                        <span>Mandatory</span>
                        <Switch
                          size="small"
                          checked={entry.is_mandatory}
                          onChange={(checked) => handleToggleMandatory(mod.slug, checked)}
                        />
                      </label>

                      <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                        <span>Enabled</span>
                        <Switch
                          size="small"
                          disabled={entry.is_mandatory}
                          checked={entry.is_enabled}
                          onChange={(checked) => handleToggleEnabled(mod.slug, checked)}
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="ui-modal-footer flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            Mandatory modules are always enabled. Additional modules follow RBAC role permissions.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <Button onClick={onClose} disabled={saving}>
              Close
            </Button>
            <Button type="primary" loading={saving} onClick={() => void handleSave()}>
              Save {PORTAL_LABELS[activePortal]}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
