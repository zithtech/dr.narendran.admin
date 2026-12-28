import {
  Check,
  ChevronDown,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import React, {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

export interface SearchableSelectOption {
  value: string;
  label: string;
  sublabel?: string | undefined;
  badge?: string | undefined;
  badgeTone?: 'neutral' | 'green' | 'blue' | 'red' | 'amber' | 'violet' | undefined;
  icon?: ReactNode | undefined;
  disabled?: boolean | undefined;
  extraSearchTerms?: string[] | undefined;
}

export interface SearchableSelectProps {
  options: SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string | undefined;
  searchPlaceholder?: string | undefined;
  disabled?: boolean | undefined;
  loading?: boolean | undefined;
  required?: boolean | undefined;
  id?: string | undefined;
  name?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  size?: 'sm' | 'md' | 'lg' | undefined;
  variant?: 'default' | 'pill' | undefined;
  accentTone?: 'blue' | 'violet' | undefined;
  searchable?: boolean | undefined;
  clearable?: boolean | undefined;
  onClear?: (() => void) | undefined;
  /** Called with what is typed, e.g. to load more options from the server. */
  onSearchChange?: ((text: string) => void) | undefined;
  emptyText?: string | undefined;
  width?: string | number | undefined;
  menuWidth?: 'trigger' | 'auto' | string | number | undefined;
  menuAlign?: 'left' | 'right' | undefined;
  isSet?: boolean | undefined;
  portal?: boolean | undefined;
  'aria-label'?: string | undefined;
  renderOption?: ((option: SearchableSelectOption) => ReactNode) | undefined;
  renderSelected?: ((option: SearchableSelectOption | undefined) => ReactNode) | undefined;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = 'Select an option...',
  searchPlaceholder = 'Search options...',
  disabled = false,
  loading = false,
  required = false,
  id,
  name,
  className = '',
  style,
  size = 'md',
  variant = 'default',
  accentTone = 'blue',
  searchable,
  clearable = false,
  onClear,
  onSearchChange,
  emptyText = 'No options found',
  width,
  menuWidth,
  menuAlign = 'left',
  isSet,
  portal = true,
  'aria-label': ariaLabel,
  renderOption,
  renderSelected,
}: SearchableSelectProps) {
  const generatedId = useId();
  const selectId = id || generatedId;

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [resolvedAlign, setResolvedAlign] = useState<'left' | 'right'>(menuAlign);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const canUsePortal = portal !== false && typeof document !== 'undefined' && Boolean(document.body);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  // The menu is rendered in <body>, outside the page that carries the accent class.
  const [isTeal, setIsTeal] = useState(false);

  const updateMenuPosition = useCallback(() => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    // Check if scrolled completely out of view (e.g. inside scrollable table or modal)
    if (rect.bottom < -40 || rect.top > viewportHeight + 40) {
      setIsOpen(false);
      return;
    }

    const spaceBelow = viewportHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;

    let targetWidth: string | number;
    let targetMinWidth: string | number;
    if (menuWidth === 'trigger') {
      targetWidth = rect.width || '100%';
      targetMinWidth = rect.width || 200;
    } else if (typeof menuWidth === 'number') {
      targetWidth = menuWidth;
      targetMinWidth = menuWidth;
    } else if (typeof menuWidth === 'string') {
      targetWidth = menuWidth;
      targetMinWidth = menuWidth;
    } else {
      targetWidth = 'max-content';
      targetMinWidth = Math.max(rect.width || 0, 220);
    }

    const shouldAlignRight = menuAlign === 'right' || (rect.left + 240 > viewportWidth);

    let left: number | undefined;
    let right: number | undefined;

    if (shouldAlignRight) {
      right = Math.max(8, viewportWidth - rect.right);
      left = undefined;
    } else {
      left = Math.max(8, rect.left);
      right = undefined;
    }

    setIsTeal(triggerRef.current.closest('.ui-theme-teal, .ui-drawer, .ui-overlay.is-drawer, .ant-drawer') !== null);
    setMenuStyle({
      position: 'fixed',
      top: openUpward ? 'auto' : `${Math.max(0, rect.bottom + 4)}px`,
      bottom: openUpward ? `${Math.max(0, viewportHeight - rect.top + 4)}px` : 'auto',
      left: left !== undefined ? `${left}px` : 'auto',
      right: right !== undefined ? `${right}px` : 'auto',
      width: typeof targetWidth === 'number' ? `${targetWidth}px` : targetWidth,
      minWidth: typeof targetMinWidth === 'number' ? `${targetMinWidth}px` : targetMinWidth,
      maxWidth: 'min(480px, calc(100vw - 16px))',
      zIndex: 99999,
    });
  }, [menuAlign, menuWidth]);

  // Update positioning when opening or on scroll/resize
  useEffect(() => {
    if (!isOpen) return;

    updateMenuPosition();

    const handleScrollOrResize = () => {
      updateMenuPosition();
    };

    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);

    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [isOpen, updateMenuPosition]);

  // Whether search input should be visible in dropdown
  const showSearch = searchable !== undefined ? searchable : options.length > 3;

  // Find currently selected option
  const selectedOption =
    options.find((opt) => opt.value === value) ||
    options.find((opt) => String(opt.value).toLowerCase() === String(value).toLowerCase()) ||
    options.find((opt) => opt.label.toLowerCase() === String(value).toLowerCase()) ||
    (value !== undefined && value !== null && String(value).trim() !== ''
      ? { value: String(value), label: String(value) }
      : undefined);

  // Filter options based on search query
  const filteredOptions = options.filter((opt) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    const matchLabel = opt.label.toLowerCase().includes(q);
    const matchSublabel = opt.sublabel?.toLowerCase().includes(q);
    const matchValue = opt.value.toLowerCase().includes(q);
    const matchBadge = opt.badge?.toLowerCase().includes(q);
    const matchExtra = opt.extraSearchTerms?.some((t) => t.toLowerCase().includes(q));
    return matchLabel || matchSublabel || matchValue || matchBadge || Boolean(matchExtra);
  });

  // Close dropdown on outside click
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      const insideContainer = containerRef.current?.contains(target);
      const insideMenu = menuRef.current?.contains(target);
      if (!insideContainer && !insideMenu) {
        setIsOpen(false);
        setSearchQuery('');
        setHighlightedIndex(-1);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isOpen]);

  // Focus search input when dropdown opens
  useEffect(() => {
    if (isOpen) {
      if (showSearch) {
        const timer = setTimeout(() => {
          searchInputRef.current?.focus();
        }, 30);
        return () => clearTimeout(timer);
      }
    } else {
      setSearchQuery('');
      setHighlightedIndex(-1);
    }
  }, [isOpen, showSearch]);

  // Ensure options list never scrolls horizontally and handle alignment
  useEffect(() => {
    if (isOpen) {
      if (listRef.current) {
        listRef.current.scrollLeft = 0;
      }
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        // If aligning left would cause menu to overflow screen right edge, align right
        if (rect.left + 230 > window.innerWidth) {
          setResolvedAlign('right');
        } else {
          setResolvedAlign('left');
        }
      }
    }
  }, [isOpen]);

  // Scroll highlighted item into view - strictly vertical to prevent horizontal offset
  const scrollItemIntoView = (index: number) => {
    const list = listRef.current;
    if (!list || !list.children[index]) return;
    const child = list.children[index] as HTMLElement;
    const itemTop = child.offsetTop;
    const itemHeight = child.offsetHeight;
    const listScrollTop = list.scrollTop;
    const listHeight = list.clientHeight;

    if (itemTop < listScrollTop) {
      list.scrollTop = itemTop;
    } else if (itemTop + itemHeight > listScrollTop + listHeight) {
      list.scrollTop = itemTop + itemHeight - listHeight;
    }
    list.scrollLeft = 0;
  };

  // Handle keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;

    if (!isOpen) {
      if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === ' ') {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      setSearchQuery('');
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        const next = prev + 1 >= filteredOptions.length ? 0 : prev + 1;
        scrollItemIntoView(next);
        return next;
      });
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        const next = prev - 1 < 0 ? Math.max(0, filteredOptions.length - 1) : prev - 1;
        scrollItemIntoView(next);
        return next;
      });
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < filteredOptions.length) {
        const opt = filteredOptions[highlightedIndex];
        if (opt && !opt.disabled) {
          onChange(opt.value);
          setIsOpen(false);
          setSearchQuery('');
        }
      } else if (filteredOptions.length === 1 && !filteredOptions[0]?.disabled) {
        onChange(filteredOptions[0]!.value);
        setIsOpen(false);
        setSearchQuery('');
      } else if (selectedOption && !searchQuery) {
        setIsOpen(false);
      }
    }
  };

  const handleSelectOption = (opt: SearchableSelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setIsOpen(false);
    setSearchQuery('');
    setHighlightedIndex(-1);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onClear) {
      onClear();
    } else {
      onChange('');
    }
    setIsOpen(false);
  };

  // Dimensions by size
  const heightPx = size === 'sm' ? 32 : size === 'lg' ? 44 : 38;
  const fontSizePx = size === 'sm' ? 12.5 : size === 'lg' ? 14 : 13;
  const isPill = variant === 'pill';
  const pillIsActive = isSet !== undefined ? isSet : Boolean(value && value !== '' && value !== 'all');

  // Pages with their own accent set these variables (see .ui-theme-teal in ui.css); blue otherwise.
  const isViolet = accentTone === 'violet';
  const brandPrimary = isViolet ? '#7c3aed' : 'var(--ui-select-accent, #2563eb)';
  const brandLight = isViolet ? '#f5f3ff' : 'var(--ui-select-accent-soft, #eff6ff)';
  const brandBorder = isViolet ? '#ddd6fe' : 'var(--ui-select-accent-border, #bfdbfe)';
  const brandDark = isViolet ? '#6d28d9' : 'var(--ui-select-accent-dark, #1d4ed8)';
  const brandShadow = isViolet ? 'rgba(124, 58, 237, 0.12)' : 'var(--ui-select-accent-ring, rgba(37, 99, 235, 0.12))';

  // Compute menu style
  const computedMenuWidth = (() => {
    if (menuWidth === 'trigger') return '100%';
    if (typeof menuWidth === 'number') return `${menuWidth}px`;
    if (typeof menuWidth === 'string') return menuWidth;
    return 'max-content';
  })();

  const computedMinWidth = (() => {
    if (menuWidth === 'trigger') return '100%';
    if (typeof menuWidth === 'number') return `${menuWidth}px`;
    if (typeof menuWidth === 'string') return menuWidth;
    return 'max(100%, 220px)';
  })();

  const computedMaxWidth = 'min(380px, calc(100vw - 24px))';

  return (
    <div
      ref={containerRef}
      className={`ui-searchable-select-wrap ${className}`}
      style={{
        position: 'relative',
        display: isPill ? 'inline-block' : 'block',
        width: width || (isPill ? 'auto' : '100%'),
        minWidth: 0,
        maxWidth: '100%',
        fontFamily: 'inherit',
        ...style,
      }}
      onKeyDown={handleKeyDown}
    >
      <style>{`
        .ui-searchable-select-wrap {
          user-select: none;
        }
        .ui-searchable-trigger {
          display: flex;
          align-items: center;
          justify-content: space-between;
          border-radius: 8px;
          cursor: pointer;
          transition: all 0.15s ease;
          text-align: left;
          outline: none;
          box-sizing: border-box;
        }
        .ui-searchable-trigger.variant-default {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          color: #334155;
          font-weight: 500;
        }
        .ui-searchable-trigger.variant-default:hover:not(:disabled) {
          border-color: #cbd5e1;
          background: #f8fafc;
        }
        .ui-searchable-select-wrap.has-error .ui-searchable-trigger,
        .ui-searchable-trigger.has-error {
          border-color: #ef4444 !important;
          box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.15) !important;
        }
        .ui-searchable-trigger.variant-default.is-open {
          border-color: ${brandPrimary} !important;
          box-shadow: 0 0 0 3px ${brandShadow} !important;
          background: #ffffff;
        }
        .ui-searchable-trigger.variant-default:focus-visible {
          border-color: ${brandPrimary};
          box-shadow: 0 0 0 3px ${brandShadow};
        }
        .ui-searchable-trigger.variant-pill {
          border-radius: 9999px;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
          color: #475569;
        }
        .ui-searchable-trigger.variant-pill:hover:not(:disabled) {
          background: #f1f5f9;
          border-color: #cbd5e1;
        }
        .ui-searchable-trigger.variant-pill.is-active {
          background: ${brandLight};
          border-color: ${brandBorder};
          color: ${brandDark};
          font-weight: 600;
        }
        .ui-searchable-trigger.variant-pill.is-active:hover:not(:disabled) {
          background: ${brandLight};
          border-color: ${brandBorder};
        }
        .ui-searchable-trigger.variant-pill.is-open {
          border-color: ${brandPrimary} !important;
          box-shadow: 0 0 0 3px ${brandShadow} !important;
        }
        .ui-searchable-trigger:disabled {
          opacity: 0.6;
          cursor: not-allowed;
          background: #f8fafc;
        }
        .ui-searchable-menu {
          position: absolute;
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          box-shadow: 0 10px 25px -5px rgba(15, 23, 42, 0.12), 0 4px 6px -2px rgba(15, 23, 42, 0.05);
          z-index: 99999;
          overflow: hidden;
          box-sizing: border-box;
          animation: uiSearchableMenuFade 0.14s ease-out;
        }
        @keyframes uiSearchableMenuFade {
          from {
            opacity: 0;
            transform: translateY(-4px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .ui-searchable-search-box {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 10px;
          border-bottom: 1px solid #f1f5f9;
          background: #f8fafc;
        }
        .ui-searchable-search-input {
          flex: 1;
          border: none;
          background: transparent;
          font-size: 12px;
          color: #0f172a;
          outline: none;
          padding: 0;
        }
        .ui-searchable-search-input::placeholder {
          color: #94a3b8;
        }
        .ui-searchable-options-list {
          max-height: 240px;
          overflow-y: auto;
          overflow-x: hidden;
          padding: 4px;
          overscroll-behavior: contain;
          scroll-behavior: auto !important;
        }
        .ui-searchable-option {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 7px 10px;
          border-radius: 6px;
          font-size: 12.5px;
          color: #334155;
          cursor: pointer;
          transition: background-color 0.12s ease, color 0.12s ease;
          gap: 8px;
          width: 100%;
          box-sizing: border-box;
          user-select: none;
        }
        .ui-searchable-option:hover:not(.is-disabled) {
          background: #f1f5f9;
          color: #0f172a;
        }
        .ui-searchable-option.is-selected {
          background: ${brandLight};
          color: ${brandDark};
          font-weight: 600;
        }
        .ui-searchable-option.is-highlighted:not(.is-selected) {
          background: #f1f5f9;
          color: #0f172a;
        }
        .ui-searchable-option.is-disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        @media (max-width: 639.98px) {
          /* The menu is rendered in <body>, outside any drawer: 16px stops iOS Safari
             zooming the page when the search box takes focus, which pushed the menu
             past the right edge of the screen. */
          .ui-searchable-search-input {
            font-size: 16px;
          }
          .ui-searchable-search-box {
            padding: 10px 12px;
          }
          .ui-searchable-options-list {
            max-height: min(320px, 45vh);
          }
          .ui-searchable-option {
            padding: 9px 10px;
          }
          /* Phone-width menus are narrow: names wrap to two lines instead of being
             cut to a few characters. */
          .ui-searchable-option-label,
          .ui-searchable-option-sublabel {
            white-space: normal !important;
            overflow-wrap: anywhere;
            display: -webkit-box;
            -webkit-box-orient: vertical;
            -webkit-line-clamp: 2;
            line-clamp: 2;
          }
        }
      `}</style>

      {/* Hidden Native Select for standard accessibility and automated test compatibility */}
      <select
        id={selectId}
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        tabIndex={-1}
        aria-label={ariaLabel}
        required={required}
        disabled={disabled}
        style={{
          position: 'absolute',
          opacity: 0,
          pointerEvents: 'none',
          height: 0,
          width: 0,
          margin: 0,
          padding: 0,
          border: 0,
          overflow: 'hidden',
        }}
      >
        {!options.some((opt) => opt.value === '') && (
          <option value="">{placeholder}</option>
        )}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.sublabel ? `${opt.label} (${opt.sublabel})` : opt.label}
          </option>
        ))}
      </select>

      {/* Visible Interactive Trigger */}
      <button
        ref={triggerRef}
        type="button"
        className={`ui-searchable-trigger ${isPill ? 'variant-pill' : 'variant-default'} ${isOpen ? 'is-open' : ''} ${pillIsActive ? 'is-active' : ''}`}
        onClick={() => {
          if (!disabled) setIsOpen((prev) => !prev);
        }}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        style={{
          width: '100%',
          height: heightPx,
          padding: isPill
            ? size === 'sm' ? '0 12px' : '0 14px'
            : size === 'sm' ? '0 8px' : '0 12px',
          fontSize: fontSizePx,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, overflow: 'hidden', minWidth: 0, flex: 1 }}>
          {renderSelected ? (
            renderSelected(selectedOption)
          ) : selectedOption ? (
            <>
              {selectedOption.icon && (
                <span style={{ display: 'inline-flex', flexShrink: 0, color: pillIsActive ? brandPrimary : '#64748b' }}>
                  {selectedOption.icon}
                </span>
              )}
              <span
                style={{
                  fontWeight: pillIsActive ? 600 : 500,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  color: isPill ? (pillIsActive ? brandDark : '#475569') : '#0f172a',
                }}
              >
                {selectedOption.label}
              </span>
              {selectedOption.sublabel && (
                <span
                  className="ui-searchable-selected-sublabel"
                  style={{
                    fontSize: 11,
                    color: '#64748b',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    minWidth: 0,
                    flexShrink: 1,
                  }}
                >
                  · {selectedOption.sublabel}
                </span>
              )}
              {selectedOption.badge && (
                <span
                  className="ui-searchable-selected-badge"
                  style={{
                    fontSize: 10,
                    fontWeight: 600,
                    padding: '1px 6px',
                    borderRadius: 9999,
                    background: brandLight,
                    color: brandDark,
                    border: `1px solid ${brandBorder}`,
                    flexShrink: 0,
                  }}
                >
                  {selectedOption.badge}
                </span>
              )}
            </>
          ) : (
            <span style={{ color: '#94a3b8', fontStyle: 'normal' }}>{placeholder}</span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0, marginLeft: 6 }}>
          {clearable && selectedOption && (
            <span
              role="button"
              tabIndex={0}
              onClick={handleClear}
              title="Clear selection"
              style={{
                display: 'grid',
                placeItems: 'center',
                width: 18,
                height: 18,
                borderRadius: '50%',
                color: '#94a3b8',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = '#ef4444';
                e.currentTarget.style.background = '#fef2f2';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = '#94a3b8';
                e.currentTarget.style.background = 'transparent';
              }}
            >
              <X size={12} />
            </span>
          )}
          {loading ? (
            <Loader2
              size={13}
              className="animate-spin"
              style={{ color: brandPrimary, flexShrink: 0 }}
            />
          ) : (
            <ChevronDown
              size={13}
              style={{
                color: isOpen ? brandPrimary : pillIsActive ? brandPrimary : '#94a3b8',
                transition: 'transform 0.18s ease',
                transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              }}
            />
          )}
        </div>
      </button>

      {/* Floating Popover Dropdown */}
      {isOpen && (() => {
        const menuElement = (
          <div
            ref={menuRef}
            className={`ui-searchable-menu${isTeal ? ' ui-theme-teal' : ''}`}
            role="listbox"
            onKeyDown={handleKeyDown}
            style={{
              ...(canUsePortal
                ? menuStyle
                : {
                    top: 'calc(100% + 4px)',
                    left: resolvedAlign === 'left' ? 0 : 'auto',
                    right: resolvedAlign === 'right' ? 0 : 'auto',
                    width: computedMenuWidth,
                    minWidth: computedMinWidth,
                    maxWidth: computedMaxWidth,
                  }),
            }}
          >
            {/* Search Box Header */}
            {showSearch && (
              <div className="ui-searchable-search-box">
                <Search size={13} style={{ color: '#94a3b8', flexShrink: 0 }} />
                <input
                  ref={searchInputRef}
                  type="text"
                  className="ui-searchable-search-input"
                  placeholder={searchPlaceholder}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    onSearchChange?.(e.target.value);
                    setHighlightedIndex(0);
                  }}
                  onClick={(e) => e.stopPropagation()}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      color: '#94a3b8',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                    title="Clear filter text"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            )}

            {/* Options Scroll List */}
            <div
              ref={listRef}
              className="ui-searchable-options-list"
              onScroll={(e) => {
                if (e.currentTarget.scrollLeft !== 0) {
                  e.currentTarget.scrollLeft = 0;
                }
              }}
            >
              {loading && filteredOptions.length === 0 ? (
                <div
                  style={{
                    padding: '16px 14px',
                    textAlign: 'center',
                    fontSize: 12,
                    color: '#64748b',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  <Loader2 size={14} className="animate-spin" style={{ color: brandPrimary }} />
                  <span>Loading options...</span>
                </div>
              ) : filteredOptions.length === 0 ? (
                <div
                  style={{
                    padding: '12px 14px',
                    textAlign: 'center',
                    fontSize: 12,
                    color: '#64748b',
                  }}
                >
                  {emptyText}
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightedIndex;

                  if (renderOption) {
                    return (
                      <div
                        key={opt.value}
                        onClick={() => handleSelectOption(opt)}
                        role="option"
                        aria-selected={isSelected}
                        className={`ui-searchable-option ${isSelected ? 'is-selected' : ''} ${isHighlighted ? 'is-highlighted' : ''} ${opt.disabled ? 'is-disabled' : ''}`}
                      >
                        {renderOption(opt)}
                      </div>
                    );
                  }

                  return (
                    <div
                      key={opt.value}
                      onClick={() => handleSelectOption(opt)}
                      role="option"
                      aria-selected={isSelected}
                      className={`ui-searchable-option ${isSelected ? 'is-selected' : ''} ${isHighlighted ? 'is-highlighted' : ''} ${opt.disabled ? 'is-disabled' : ''}`}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1, overflow: 'hidden' }}>
                        {opt.icon && (
                          <span style={{ display: 'inline-flex', flexShrink: 0, color: isSelected ? brandPrimary : '#64748b' }}>
                            {opt.icon}
                          </span>
                        )}
                        <div style={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
                          <div
                            className="ui-searchable-option-label"
                            style={{
                              fontWeight: isSelected ? 600 : 500,
                              color: isSelected ? brandDark : '#1e293b',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              paddingLeft: 1,
                            }}
                            title={opt.label}
                          >
                            {opt.label}
                          </div>
                          {opt.sublabel && (
                            <div
                              className="ui-searchable-option-sublabel"
                              style={{ fontSize: 11, color: '#64748b', marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', paddingLeft: 1 }}
                            >
                              {opt.sublabel}
                            </div>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, marginLeft: 8 }}>
                        {opt.badge && (
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 600,
                              padding: '1px 6px',
                              borderRadius: 9999,
                              background: opt.badgeTone === 'green' ? '#f0fdf4' : opt.badgeTone === 'amber' ? '#fffbeb' : brandLight,
                              color: opt.badgeTone === 'green' ? '#16a34a' : opt.badgeTone === 'amber' ? '#d97706' : brandDark,
                              border: `1px solid ${opt.badgeTone === 'green' ? '#bbf7d0' : opt.badgeTone === 'amber' ? '#fde68a' : brandBorder}`,
                            }}
                          >
                            {opt.badge}
                          </span>
                        )}
                        {isSelected && <Check size={14} style={{ color: brandPrimary, strokeWidth: 2.5 }} />}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );

        return canUsePortal ? createPortal(menuElement, document.body) : menuElement;
      })()}
    </div>
  );
}

export default SearchableSelect;
