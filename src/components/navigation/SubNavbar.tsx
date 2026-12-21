import { HeartPulse, LogOut, User } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import brandLogoImg from '../../assets/brand-logo.png';
import { getMediaProxyUrl } from '../../utils/mediaProxy';
import { cx } from '../ui/primitives';
import { getProfilePath, type NavCategory, type NavModule } from './navigationConfig';
import { SidebarNavList } from './SidebarNavList';
import { useMediaToken } from '../../hooks/useMediaToken';

interface SubNavbarProps {
  activeCategory: NavCategory | null;
  activeModule: NavModule | null;
  onSelectModule: (module: NavModule) => void;
  currentUsername?: string;
  currentRole?: string;
  userInitials?: string;
  onLogout?: () => void;
  brandFirstName?: string;
  brandLastName?: string;
  brandLogoUrl?: string;
  /** Reduces the sidebar to a narrow column of icons. */
  collapsed?: boolean;
  /** Element id, for the button that collapses it. */
  id?: string;
}

export function SubNavbar({
  activeCategory,
  activeModule,
  onSelectModule,
  currentRole,
  onLogout,
  brandFirstName,
  brandLastName,
  brandLogoUrl,
  collapsed = false,
  id,
}: SubNavbarProps) {
  const navigate = useNavigate();
  const profilePath = getProfilePath(currentRole);
  const profileTitle = `${currentRole?.toUpperCase() === 'DOCTOR' ? 'Doctor' : 'Patient'} Profile`;

  const [logoError, setLogoError] = useState<boolean>(false);

  const firstName =
    brandFirstName && brandFirstName.trim()
      ? brandFirstName.trim()
      : localStorage.getItem('adminFirstName') || 'Annaamalai';

  const lastName =
    brandLastName && brandLastName.trim()
      ? brandLastName.trim()
      : localStorage.getItem('adminLastName') || 'Cancer Center';

  const logoUrl =
    brandLogoUrl !== undefined
      ? brandLogoUrl
      : localStorage.getItem('adminLogoUrl') || '';

  useEffect(() => {
    setLogoError(false);
  }, [logoUrl]);

  const mediaToken = useMediaToken();
  const proxiedLogo = useMemo(() => getMediaProxyUrl(logoUrl), [logoUrl, mediaToken]);

  const activeDisplayLogo = proxiedLogo && !logoError ? proxiedLogo : brandLogoImg;

  const handleBrandClick = () => {
    if (navigate) {
      void navigate('/');
    }
  };

  return (
    <aside
      id={id}
      className={cx('ui-sidebar', collapsed && 'is-collapsed')}
      aria-label="Main sidebar navigation"
    >
      {/* 1. Top Sidebar Brand Area */}
      <div
        className="ui-sidebar-brand"
        onClick={handleBrandClick}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            handleBrandClick();
          }
        }}
        title={`${firstName} - ${lastName}`}
      >
        {activeDisplayLogo ? (
          <img
            src={activeDisplayLogo}
            alt="Hospital Logo"
            className="w-12 h-12 object-contain shrink-0"
            onError={() => setLogoError(true)}
          />
        ) : (
          <div className="ui-sidebar-brand-icon">
            <HeartPulse size={20} strokeWidth={2.4} />
          </div>
        )}
        <div className="ui-sidebar-brand-text">
          <span className="ui-sidebar-brand-name" title={firstName}>
            {firstName}
          </span>
          <span className="ui-sidebar-brand-sub" title={lastName}>
            {lastName}
          </span>
        </div>
      </div>

      {/* 2. Section Label */}
      <div className="ui-sidebar-section-title">
        <span>{activeCategory?.name || 'MODULES'}</span>
      </div>

      {/* 3. Submodules Navigation List */}
      <SidebarNavList
        modules={activeCategory?.modules ?? []}
        activeModule={activeModule}
        onSelectModule={onSelectModule}
        iconsOnly={collapsed}
      />

      {/* 4. Footer at the end of sidenav */}
      <div className="ui-sidebar-footer">
        {profilePath && (
          <button
            type="button"
            className="ui-sidebar-logout-btn"
            style={{ marginBottom: 6, color: '#2563eb' }}
            onClick={() => {
              if (navigate) {
                void navigate(profilePath);
              }
            }}
            title={`View ${profileTitle}`}
            aria-label={profileTitle}
          >
            <User size={15} />
            <span>My Profile</span>
          </button>
        )}

        {onLogout && (
          <button
            type="button"
            className="ui-sidebar-logout-btn"
            onClick={onLogout}
            title="Sign out of Admin Portal"
            aria-label="Sign out"
          >
            <LogOut size={15} />
            <span>Sign Out</span>
          </button>
        )}
      </div>
    </aside>
  );
}
