import { App, Spin } from 'antd';
import { RefreshCw, Settings } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import {
  ClientPortalLogoPanel,
  type LabLogo,
  NO_LAB_LOGO,
  toLabLogo,
} from '../../components/client/ClientPortalLogoPanel';
import { HeartbeatLoader } from '../../components/ui/HeartbeatLoader';
import { headerButtonClass, PageHeader } from '../../components/ui/PageHeader';
import { cx } from '../../components/ui/primitives';
import { useMainScrolled } from '../../hooks/useMainScrolled';
import { usePageRefresh } from '../../hooks/usePageRefresh';
import api from '../../utils/api';
import { getErrorMessage } from '../../utils/errors';

/**
 * Client Portal → Administration → Settings: the lab's own portal logo, with the
 * Admin App's logo behaviour (upload, original / cropped versions, the active one,
 * revert to default). Only for this lab's portal; the Admin App logo is set in the
 * Admin App.
 */
export default function LabSettingsPage() {
  const { message } = App.useApp();
  const [loading, setLoading] = useState(true);
  const [logo, setLogo] = useState<LabLogo>(NO_LAB_LOGO);
  // The header stays at the top while the page scrolls under it.
  const [pageRef, scrolled] = useMainScrolled<HTMLDivElement>();

  const fetchLogo = useCallback(async () => {
    try {
      const res = await api.get<unknown>('lab-portal/settings/logo');
      setLogo(toLabLogo(res.data));
    } catch (err: unknown) {
      void message.error(getErrorMessage(err, 'Failed to load the portal settings.'));
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchLogo();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchLogo]);

  const { refreshing, refresh: refreshPage } = usePageRefresh(fetchLogo);

  return (
    <div
      ref={pageRef}
      className={cx(
        'ui-page ui-theme-teal ui-busy-host w-full space-y-3 pb-12',
        refreshing && 'is-busy',
      )}
      aria-busy={refreshing}
    >
      <HeartbeatLoader active={refreshing} label="Refreshing settings…" />
      <PageHeader
        className={cx('ui-page-head-sticky', scrolled && 'is-scrolled')}
        icon={Settings}
        title="Settings"
        subtitle="Configure your Client Portal brand logo, its active version, and crop/zoom adjustments."
        actions={
          <button
            type="button"
            onClick={() => {
              void refreshPage();
            }}
            disabled={loading || refreshing}
            aria-busy={refreshing}
            aria-label="Refresh"
            title="Refresh settings"
            className={headerButtonClass.icon}
          >
            <RefreshCw size={13} className={loading || refreshing ? 'animate-spin' : ''} />
          </button>
        }
      />

      {loading ? (
        <div className="flex min-h-[200px] items-center justify-center rounded-xl border border-slate-200/80 bg-white shadow-2xs">
          <Spin />
        </div>
      ) : (
        <ClientPortalLogoPanel logo={logo} onLogoChange={setLogo} />
      )}
    </div>
  );
}
