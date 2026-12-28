import { Check, ChevronDown, Compass, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { cx } from '../ui/primitives';
import {
  activeChildOf,
  getProfilePath,
  type NavCategory,
  type NavChildModule,
  type NavModule,
} from './navigationConfig';

interface TopNavbarProps {
  categories: NavCategory[];
  activeCategory: NavCategory | null;
  activeModule?: NavModule | null;
  onSelectCategory: (category: NavCategory) => void;
  onSelectModule?: (module: NavModule) => void;
  currentUsername?: string;
  currentRole?: string;
  userInitials?: string;
  onLogout?: () => void;
  isMobileMenuOpen?: boolean;
  onToggleMobileMenu?: () => void;
  /** The button that collapses the desktop sidebar; left out when it cannot collapse. */
  sidebarToggle?: { collapsed: boolean; onToggle: () => void; controls: string };
  /** Rendered at the start of the right-hand area (the notification bell). */
  trailingActions?: ReactNode;
}

export function TopNavbar({
  categories,
  activeCategory,
  activeModule,
  onSelectCategory,
  onSelectModule,
  currentUsername,
  currentRole,
  userInitials,
  onLogout,
  isMobileMenuOpen,
  onToggleMobileMenu,
  sidebarToggle,
  trailingActions,
}: TopNavbarProps) {
  let navigate: ReturnType<typeof useNavigate> | null = null;
  try {
    navigate = useNavigate();
  } catch {
    navigate = null;
  }
  let pathname = '';
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- same guard as useNavigate above: the navbar also renders outside a router in tests
    pathname = useLocation().pathname;
  } catch {
    pathname = '';
  }
  // Sub-pages (Patients → All Patients / Existing Patients) are listed in the page dropdown too,
  // so they stay reachable below 1024px where the sidebar is hidden.
  const isChildActive = (child: NavChildModule, siblings: readonly NavChildModule[]) =>
    activeChildOf(siblings, pathname) === child;
  const activeChild = activeChildOf(activeModule?.children, pathname);

  const profilePath = getProfilePath(currentRole);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click or Escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsDropdownOpen(false);
      }
    };
    if (isDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDropdownOpen]);

  // Compute active page title and icon
  const currentTitle =
    activeChild?.name ?? (activeModule?.name || activeCategory?.name || 'Dashboard');
  const CurrentIcon = activeModule?.icon || activeCategory?.icon || Compass;

  return (
    <header className="ui-top-navbar" aria-label="Main navigation header">
      {/* Brand accessible element for tests and screen readers */}
      <span className="sr-only">
        <span>HMS Admin</span>
        <span>Dr Narendran</span>
      </span>

      <div className="ui-top-navbar-left">
        {onToggleMobileMenu && (
          <button
            type="button"
            className="ui-mobile-menu-btn"
            onClick={onToggleMobileMenu}
            aria-label="Toggle navigation menu"
            aria-expanded={isMobileMenuOpen}
            title="Toggle navigation"
          >
            <Menu size={18} />
          </button>
        )}

        {sidebarToggle && (
          <button
            type="button"
            className="ui-sidebar-collapse-btn"
            onClick={sidebarToggle.onToggle}
            aria-label={sidebarToggle.collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!sidebarToggle.collapsed}
            aria-controls={sidebarToggle.controls}
            title={sidebarToggle.collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarToggle.collapsed ? (
              <PanelLeftOpen size={18} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={18} aria-hidden="true" />
            )}
          </button>
        )}

        {/* 1. Mobile Dropdown Navigation (Visible on mobile/tablet <= 768px) */}
        <div className="ui-top-navbar-mobile-nav" ref={dropdownRef}>
          <button
            type="button"
            className="ui-top-mobile-dropdown-btn"
            onClick={() => setIsDropdownOpen((prev) => !prev)}
            aria-expanded={isDropdownOpen}
            aria-haspopup="listbox"
            aria-label={`Current page: ${currentTitle}. Select page from dropdown menu`}
            data-testid="mobile-nav-dropdown-trigger"
          >
            <CurrentIcon size={15} className="text-blue-600 shrink-0" />
            <span className="ui-top-mobile-dropdown-label truncate">{currentTitle}</span>
            <ChevronDown
              size={14}
              className={cx(
                'text-slate-400 transition-transform duration-200 shrink-0',
                isDropdownOpen && 'rotate-180',
              )}
            />
          </button>

          {/* Dropdown Menu List */}
          {isDropdownOpen && (
            <div
              className="ui-top-mobile-dropdown-menu"
              role="listbox"
              aria-label="Application navigation pages"
              data-testid="mobile-nav-dropdown-menu"
            >
              {categories.map((category) => {
                const CategoryIcon = category.icon;
                const isCatActive = activeCategory?.key === category.key;

                return (
                  <div key={category.key} className="ui-top-mobile-dropdown-group">
                    {/* Category Label */}
                    <div className="ui-top-mobile-dropdown-group-header">
                      <CategoryIcon size={12} className="text-slate-400 shrink-0" />
                      <span>{category.name}</span>
                    </div>

                    {/* Modules under Category */}
                    {category.modules.length > 0 ? (
                      category.modules.map((mod) => {
                        const ModIcon = mod.icon;
                        const isModActive =
                          activeModule?.path === mod.path ||
                          activeModule?.slug === mod.slug ||
                          Boolean(mod.aliases?.some((a) => a === activeModule?.path));
                        const modChildren = mod.children ?? [];
                        const isParentOnlyActive =
                          isModActive && !modChildren.some((c) => isChildActive(c, modChildren));

                        return (
                          <div key={mod.path}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={isParentOnlyActive}
                            className={cx(
                              'ui-top-mobile-dropdown-item',
                              isParentOnlyActive && 'is-active',
                            )}
                            onClick={() => {
                              onSelectCategory(category);
                              if (onSelectModule) {
                                onSelectModule(mod);
                              } else if (navigate) {
                                void navigate(mod.path);
                              }
                              setIsDropdownOpen(false);
                            }}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <ModIcon
                                size={14}
                                className={isModActive ? 'text-blue-600' : 'text-slate-400'}
                              />
                              <span className="truncate">{mod.name}</span>
                            </div>
                            {isParentOnlyActive && (
                              <Check size={14} className="text-blue-600 shrink-0 ml-2" />
                            )}
                          </button>
                          {modChildren.map((child) => {
                            const isSubActive = isChildActive(child, modChildren);
                            return (
                              <button
                                key={child.path}
                                type="button"
                                role="option"
                                aria-selected={isSubActive}
                                className={cx(
                                  'ui-top-mobile-dropdown-item ui-top-mobile-dropdown-subitem',
                                  isSubActive && 'is-active',
                                )}
                                onClick={() => {
                                  onSelectCategory(category);
                                  if (navigate) {
                                    void navigate(child.path);
                                  }
                                  setIsDropdownOpen(false);
                                }}
                              >
                                <span className="truncate">{child.name}</span>
                                {isSubActive && (
                                  <Check size={14} className="text-blue-600 shrink-0 ml-2" />
                                )}
                              </button>
                            );
                          })}
                          </div>
                        );
                      })
                    ) : (
                      <button
                        type="button"
                        role="option"
                        aria-selected={isCatActive}
                        className={cx(
                          'ui-top-mobile-dropdown-item',
                          isCatActive && 'is-active',
                        )}
                        onClick={() => {
                          onSelectCategory(category);
                          if (navigate) {
                            void navigate(category.defaultPath);
                          }
                          setIsDropdownOpen(false);
                        }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CategoryIcon
                            size={14}
                            className={isCatActive ? 'text-blue-600' : 'text-slate-400'}
                          />
                          <span className="truncate">{category.name}</span>
                        </div>
                        {isCatActive && (
                          <Check size={14} className="text-blue-600 shrink-0 ml-2" />
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. Desktop Horizontal Category Navigation Tabs (Hidden on mobile via CSS) */}
        <nav className="ui-top-navbar-categories" aria-label="Navigation Tabs">
          {categories.map((category) => {
            const isCategoryActive = activeCategory?.key === category.key;
            const CategoryIcon = category.icon;

            return (
              <button
                key={category.key}
                type="button"
                className={cx('ui-top-category-btn', isCategoryActive && 'is-active')}
                onClick={() => onSelectCategory(category)}
                aria-current={isCategoryActive ? 'page' : undefined}
                aria-label={category.name}
                title={category.name}
              >
                <CategoryIcon
                  size={17}
                  strokeWidth={isCategoryActive ? 2.2 : 1.8}
                  aria-hidden="true"
                />
                <span className="ui-top-category-label">{category.name}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Right container: Mail & Avatar at Top Nav */}
      <div className="ui-top-navbar-right">
        {trailingActions}

        {currentUsername && (
          <div
            className="ui-top-user-card"
            title={`${currentUsername}${currentRole ? ` (${currentRole})` : ''}`}
            onClick={() => {
              if (profilePath && navigate) {
                void navigate(profilePath);
              }
            }}
            style={{ cursor: profilePath ? 'pointer' : undefined }}
          >
            <div className="ui-top-user-avatar">{userInitials || 'SA'}</div>
            <div className="ui-top-user-info">
              <span className="ui-top-user-name">{currentUsername}</span>
              {currentRole && <span className="ui-top-user-role">{currentRole}</span>}
            </div>
          </div>
        )}

        {onLogout && (
          <button
            type="button"
            className="sr-only"
            onClick={onLogout}
            aria-label="Sign out"
          >
            Sign out
          </button>
        )}
      </div>
    </header>
  );
}
