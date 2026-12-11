import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { cx } from '../ui/primitives';
import type { NavModule } from './navigationConfig';

export interface SidebarNavListProps {
  modules: NavModule[];
  activeModule: NavModule | null;
  onSelectModule: (module: NavModule) => void;
  /** Called after a sub page was opened, e.g. to close the mobile drawer. */
  onNavigate?: () => void;
  'aria-label'?: string;
}

/** The category's pages, shared by the desktop sidebar and the mobile drawer. */
export function SidebarNavList({
  modules,
  activeModule,
  onSelectModule,
  onNavigate,
  'aria-label': ariaLabel,
}: SidebarNavListProps) {
  const navigate = useNavigate();
  const location = useLocation();
  // Submenus start open, so every page stays one click away until the user folds one.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const isChildActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(`${path}/`);

  return (
    <nav className="ui-sidebar-nav-list" aria-label={ariaLabel}>
      {modules.map((mod) => {
        const children = mod.children ?? [];
        const hasChildren = children.length > 0;
        const isActive =
          activeModule?.path === mod.path ||
          Boolean(mod.aliases?.some((a) => a === activeModule?.path)) ||
          children.some((c) => isChildActive(c.path));
        const isOpen = hasChildren && !collapsed[mod.path];
        const ModIcon = mod.icon;

        return (
          <div key={mod.path} className="ui-sidebar-nav-group">
            <div className="ui-sidebar-nav-row">
              <button
                type="button"
                className={cx(
                  'ui-sidebar-nav-item',
                  isActive && 'is-active',
                  hasChildren && 'has-children',
                )}
                onClick={() => onSelectModule(mod)}
                aria-current={isActive ? 'page' : undefined}
                title={mod.name}
              >
                <span className="ui-sidebar-nav-icon">
                  <ModIcon size={17} strokeWidth={isActive ? 2.2 : 1.8} />
                </span>
                <span className="ui-sidebar-nav-label">{mod.name}</span>
                {isActive && !hasChildren && <span className="ui-sidebar-active-indicator" />}
              </button>
              {hasChildren && (
                <button
                  type="button"
                  className="ui-sidebar-nav-toggle"
                  onClick={() => setCollapsed((prev) => ({ ...prev, [mod.path]: isOpen }))}
                  aria-expanded={isOpen}
                  aria-label={`${mod.name} submenu`}
                >
                  <ChevronDown size={14} aria-hidden="true" />
                </button>
              )}
            </div>

            {isOpen && (
              <div className="ui-sidebar-nav-child-list">
                {children.map((child) => {
                  const isCurrent = isChildActive(child.path);
                  return (
                    <button
                      key={child.path}
                      type="button"
                      className={cx('ui-sidebar-nav-child-item', isCurrent && 'is-active')}
                      onClick={() => {
                        void navigate(child.path);
                        onNavigate?.();
                      }}
                      aria-current={isCurrent ? 'page' : undefined}
                    >
                      <span className="ui-sidebar-nav-child-dot" />
                      <span className="ui-sidebar-nav-child-label">{child.name}</span>
                      {isCurrent && <span className="ui-sidebar-active-indicator" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
