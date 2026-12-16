import type { TemplateSectionBlock } from '../types/template';

/**
 * A template's pages. Sections stay one ordered list; a PAGE_BREAK section
 * starts each page after the first, so one-page templates are saved exactly as
 * before and moving an element past a break moves it to the next page.
 */
export interface TemplatePage {
  /** The PAGE_BREAK section's id, or FIRST_PAGE_ID for page 1, which has none. */
  id: string;
  /** Whether a page without its own letterhead or footer shows the template's. */
  showLetterhead: boolean;
  sections: TemplateSectionBlock[];
}

export const FIRST_PAGE_ID = 'page_first';

export const isPageBreak = (s: TemplateSectionBlock): boolean => s.type === 'PAGE_BREAK';

const inOrder = (sections: TemplateSectionBlock[]) =>
  [...sections].sort((a, b) => a.order - b.order);

const renumber = (sections: TemplateSectionBlock[]) =>
  sections.map((s, i) => ({ ...s, order: i + 1 }));

export function splitIntoPages(sections: TemplateSectionBlock[]): TemplatePage[] {
  const pages: TemplatePage[] = [{ id: FIRST_PAGE_ID, showLetterhead: true, sections: [] }];
  for (const s of inOrder(sections)) {
    if (isPageBreak(s)) {
      pages.push({ id: s.id, showLetterhead: s.props?.showLetterhead !== false, sections: [] });
    } else {
      pages[pages.length - 1]!.sections.push(s);
    }
  }
  return pages;
}

/** The page that `id` names or is on; -1 when there is no such page or section. */
export const pageIndexOf = (sections: TemplateSectionBlock[], id: string | null): number =>
  splitIntoPages(sections).findIndex((p) => p.id === id || p.sections.some((s) => s.id === id));

/** Adds a block at the end of the page `nearId` is on, or of the last page. */
export function insertOnPage(
  sections: TemplateSectionBlock[],
  block: TemplateSectionBlock,
  nearId: string | null,
): TemplateSectionBlock[] {
  const list = inOrder(sections);
  const next = splitIntoPages(sections)[pageIndexOf(sections, nearId) + 1];
  const at = nearId && next && pageIndexOf(sections, nearId) >= 0
    ? list.findIndex((s) => s.id === next.id)
    : list.length;
  list.splice(at, 0, block);
  return renumber(list);
}

/** Adds an empty page at the end. */
export const addPage = (sections: TemplateSectionBlock[], id: string): TemplateSectionBlock[] =>
  renumber([
    ...inOrder(sections),
    { id, type: 'PAGE_BREAK', title: 'Page', enabled: true, order: 0, props: { showLetterhead: true } },
  ]);

/** Removes a page after the first, with everything on it. */
export function removePage(sections: TemplateSectionBlock[], pageId: string): TemplateSectionBlock[] {
  const page = splitIntoPages(sections).find((p) => p.id === pageId);
  if (!page || pageId === FIRST_PAGE_ID) return sections;
  const gone = new Set([pageId, ...page.sections.map((s) => s.id)]);
  return renumber(inOrder(sections).filter((s) => !gone.has(s.id)));
}
