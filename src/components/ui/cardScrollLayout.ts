/**
 * Card View scrolling layout: the single source for the behaviour the Patients
 * page (DataView) uses, shared by every list page with a Card View.
 *
 * - Below md (768px, phones) the page scrolls as a normal document.
 * - From md up (tablets and desktop) the page fills the viewport (`.ui-page--fill` in ui.css: flex 1,
 *   min-height 480px), the white list panel stretches to the remaining height,
 *   and only the card list scrolls inside it, so the header, filters and
 *   pagination stay in place.
 *
 * The page root must be a direct child of `.ui-main` and be a flex column
 * (`.ui-page` is). Every element between the root and the panel must pass the
 * height down (`panel` classes on each of them).
 */
export const CARD_SCROLL = {
  /** Add to the page root (alongside `ui-page`). */
  page: 'ui-page--fill',
  /** Add to the list panel (and any wrapper between it and the page root). */
  panel: 'md:flex md:flex-col md:flex-1 md:min-h-0',
  /** Add to the element that holds the cards: it becomes the scroll area. */
  list: 'md:flex-1 md:min-h-0 md:overflow-y-auto',
} as const;

const NONE = { page: '', panel: '', list: '' } as const;

/**
 * The CARD_SCROLL classes while Card View is showing, empty strings otherwise
 * (Table View untouched).
 *
 * `tallViewportOnly`: for pages with a tall block above the list (e.g. dashboard
 * cards). The list only scrolls inside its panel on viewports tall enough to give
 * it a usable height (see `.ui-page--fill-tall` in ui.css); on shorter ones the
 * page scrolls as a document, so there are never two scrollbars.
 */
export function cardScrollLayout(
  isCardView: boolean,
  { tallViewportOnly = false }: { tallViewportOnly?: boolean } = {},
): Record<keyof typeof CARD_SCROLL, string> {
  if (!isCardView) return NONE;
  return tallViewportOnly ? { ...CARD_SCROLL, page: `${CARD_SCROLL.page} ui-page--fill-tall` } : CARD_SCROLL;
}
