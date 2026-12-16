import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PrescriptionTemplateBuilderModal } from '../components/builder/PrescriptionTemplateBuilderModal';
import type { TemplateLayoutConfig, TemplateSectionBlock } from '../types/template';
import { compileLayoutToHtml, DEFAULT_LAYOUT_CONFIG } from '../utils/compileTemplateLayout';
import { addPage, insertOnPage, removePage, splitIntoPages } from '../utils/templatePages';

const heading = (id: string, text = id): TemplateSectionBlock => ({
  id, type: 'HEADING', title: text, enabled: true, order: 0, props: { text },
});
const ids = (sections: TemplateSectionBlock[]) =>
  splitIntoPages(sections).map((p) => p.sections.map((s) => s.id));
const pagesOf = (sections: TemplateSectionBlock[]) =>
  [...new DOMParser()
    .parseFromString(compileLayoutToHtml({ ...DEFAULT_LAYOUT_CONFIG, sections }), 'text/html')
    .querySelectorAll('.rx-page')];

const two = addPage(DEFAULT_LAYOUT_CONFIG.sections, 'p2');

describe('template pages', () => {
  it('adds blocks to the page being worked on, else to the last page', () => {
    let s = insertOnPage([], heading('a'), null);
    s = addPage(s, 'p2');
    s = insertOnPage(s, heading('b'), 'p2');
    s = insertOnPage(s, heading('c'), 'a');
    s = insertOnPage(s, heading('d'), null);
    expect(ids(s)).toEqual([['a', 'c'], ['b', 'd']]);
    expect(ids(removePage(s, 'p2'))).toEqual([['a', 'c']]);
    expect(s.map((x) => x.order)).toEqual([1, 2, 3, 4, 5]);
  });

  it('compiles one sheet per page and repeats the letterhead unless turned off', () => {
    const [first, second] = pagesOf(insertOnPage(two, heading('h', 'Diet plan'), 'p2'));
    expect(first!.textContent).not.toContain('Diet plan');
    expect(second!.textContent).toContain('Diet plan');
    expect(second!.querySelector('.rx-header')).not.toBeNull();
    expect(second!.querySelector('.rx-footer')).not.toBeNull();

    const plain = pagesOf(
      two.map((s) => (s.id === 'p2' ? { ...s, props: { showLetterhead: false } } : s)),
    );
    expect(plain[0]!.querySelector('.rx-header')).not.toBeNull();
    expect(plain[1]!.querySelector('.rx-header, .rx-footer')).toBeNull();
  });
});

describe('pages in the studio', () => {
  it('adds a page, puts new elements on it, saves it, and deletes it after a confirm', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<PrescriptionTemplateBuilderModal isOpen onClose={vi.fn()} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add page' }));
    expect(screen.getByRole('button', { name: /Page 2 Empty/ })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: '+ Elements' }));
    fireEvent.click(screen.getByText('Heading (H1 - H3)'));
    fireEvent.click(screen.getByRole('button', { name: /Save Draft/ }));
    const saved = onSave.mock.calls[0]![0] as { layout_config: TemplateLayoutConfig };
    expect(splitIntoPages(saved.layout_config.sections).map((p) => p.sections.length)).toEqual([9, 1]);

    fireEvent.click(screen.getByRole('button', { name: /^Layers/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete page 2' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete page' }));
    await waitFor(() => expect(screen.queryByText('Page 2')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Layers (9)' })).toBeInTheDocument();
  });
});
