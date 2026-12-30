import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import { Users } from 'lucide-react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type Column, DataView, type DataViewProps, type Facet } from '../components/ui/DataView';

interface Item {
  id: string;
  name: string;
  role: string;
  city: string;
}

const ITEMS: Item[] = [
  { id: '1', name: 'John Doe', role: 'Doctor', city: 'Chennai' },
  { id: '2', name: 'Jane Smith', role: 'Nurse', city: 'Madurai' },
  { id: '3', name: 'Sam Lee', role: 'Nurse', city: 'Chennai' },
];

const COLUMNS: Column<Item>[] = [
  { id: 'name', header: 'Name', hideable: false, cell: (i) => i.name },
  { id: 'role', header: 'Role', cell: (i) => i.role, sort: (i) => i.role },
  { id: 'city', header: 'City', cell: (i) => i.city },
];

const FACETS: Facet<Item>[] = [
  { id: 'role', label: 'Role', allLabel: 'All roles', value: (i) => i.role, quick: true },
  { id: 'city', label: 'City', allLabel: 'All cities', value: (i) => i.city },
];

const renderView = (props: Partial<DataViewProps<Item>> = {}) =>
  render(
    <App>
      <DataView
        layout="workspace"
        view="own"
        title="All Items"
        subtitle="Manage items"
        icon={Users}
        noun="item"
        nounPlural="items"
        searchPlaceholder="Search items..."
        searchFields={(i) => [i.name]}
        resource={{
          items: ITEMS,
          loading: false,
          error: '',
          syncedAt: Date.now(),
          refresh: () => Promise.resolve(),
        }}
        columns={COLUMNS}
        facets={FACETS}
        {...props}
      />
    </App>,
  );

const openPanel = (name: RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  return screen.getByRole('dialog');
};

describe('DataView workspace layout', () => {
  beforeEach(() => localStorage.clear());

  it('shows the title with the record count', () => {
    renderView();
    expect(screen.getByRole('heading', { level: 1, name: 'All Items' })).toBeInTheDocument();
    expect(screen.getByTestId('workspace-count')).toHaveTextContent('3');
  });

  it('marks its header and pagination for phones, where they stay put as the list scrolls', () => {
    const { container } = renderView();
    const page = container.querySelector('.ui-page--workspace')!;
    // The phone styles pin the header and pagination that sit right inside the list panel.
    const panel = page.querySelector(':scope > .ui-dv-panel')!;
    const header = screen.getByRole('heading', { level: 1, name: 'All Items' }).closest('header')!;
    expect(header.parentElement).toBe(panel);
    const footer = panel.querySelector(':scope > .ui-dv-foot')!;
    expect(footer).toHaveTextContent(/Showing/);
  });

  it('hides a column, remembers it, and restores it on reset', () => {
    const { unmount } = renderView();
    fireEvent.click(within(openPanel(/^Columns/)).getByRole('checkbox', { name: 'City' }));
    expect(screen.queryByRole('columnheader', { name: 'City' })).not.toBeInTheDocument();

    unmount();
    renderView();
    expect(screen.queryByRole('columnheader', { name: 'City' })).not.toBeInTheDocument();

    fireEvent.click(within(openPanel(/^Columns/)).getByRole('button', { name: 'Reset columns' }));
    expect(screen.getByRole('columnheader', { name: 'City' })).toBeInTheDocument();
  });

  it('does not let the identifying column be hidden', () => {
    renderView();
    const box = within(openPanel(/^Columns/)).getByRole('checkbox', { name: 'Name' });
    expect(box).toBeChecked();
    expect(box).toBeDisabled();
  });

  it('ignores unreadable saved preferences', () => {
    localStorage.setItem('dataview::ITEMS', '{not json');
    renderView();
    expect(screen.getAllByRole('columnheader')).toHaveLength(COLUMNS.length);
  });

  it('opens the same Filters panel on phones, not a bottom sheet', () => {
    const original = window.matchMedia;
    // Every "below this width" query matches: a phone.
    window.matchMedia = ((media: string) => ({
      matches: true,
      media,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;
    try {
      renderView();
      expect(screen.queryByTestId('filter-accordion-toggle')).not.toBeInTheDocument();
      const panel = openPanel(/^Filters/);
      expect(screen.queryByTestId('filter-sheet')).not.toBeInTheDocument();
      expect(within(panel).getByRole('searchbox', { name: 'Find a filter' })).toBeInTheDocument();
      // The quick filters of wide screens are in the panel too.
      expect(within(panel).getByRole('button', { name: /^Role/ })).toBeInTheDocument();
      fireEvent.click(within(panel).getByRole('button', { name: /^City/ }));
      fireEvent.click(within(panel).getByRole('checkbox', { name: 'Madurai' }));
      expect(screen.getByRole('button', { name: 'Remove City filter' })).toBeInTheDocument();
      fireEvent.click(within(panel).getByRole('button', { name: 'Show 1 item' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });

  it('filters from "More filters", shows a chip, and removes it', () => {
    renderView();
    const panel = openPanel(/^More filters/);
    expect(within(panel).queryByRole('button', { name: /^Role/ })).not.toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('checkbox', { name: 'Madurai' }));
    expect(screen.queryByText('John Doe')).not.toBeInTheDocument();
    expect(screen.getByText('Jane Smith')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Remove City filter' }));
    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Applied filters' })).not.toBeInTheDocument();
  });

  it('matches any of several ticked options and resets them', () => {
    renderView();
    const panel = openPanel(/^More filters/);
    fireEvent.click(within(panel).getByRole('checkbox', { name: 'Madurai' }));
    fireEvent.click(within(panel).getByRole('checkbox', { name: 'Chennai' }));
    expect(screen.getAllByRole('row')).toHaveLength(ITEMS.length + 1);
    expect(screen.getByRole('group', { name: 'Applied filters' })).toHaveTextContent(
      'Madurai, Chennai',
    );
    fireEvent.click(within(panel).getByRole('button', { name: 'Reset filters' }));
    expect(screen.queryByRole('group', { name: 'Applied filters' })).not.toBeInTheDocument();
  });

  it('finds filter options across groups', () => {
    renderView({ dateOf: () => '2026-01-01' });
    const panel = openPanel(/^More filters/);
    fireEvent.change(within(panel).getByRole('searchbox'), { target: { value: 'last 7' } });
    expect(within(panel).getByRole('radio', { name: 'Last 7 days' })).toBeInTheDocument();
    expect(within(panel).queryByRole('checkbox')).not.toBeInTheDocument();
  });

  const headers = () => screen.getAllByRole('columnheader').map((h) => h.textContent);

  it('reorders columns with the arrow keys and remembers it', () => {
    const { unmount } = renderView();
    const handle = within(openPanel(/^Columns/)).getByRole('button', { name: /^Move City/ });
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(headers()).toEqual(['Name', 'City', 'Role']);
    expect(screen.getByRole('button', { name: /^Move City/ })).toHaveFocus();
    unmount();
    renderView();
    expect(headers()).toEqual(['Name', 'City', 'Role']);
  });

  it('pins a column to the left', () => {
    renderView();
    fireEvent.click(within(openPanel(/^Columns/)).getByRole('button', { name: 'Pin City' }));
    expect(headers()).toEqual(['City', 'Name', 'Role']);
    expect(screen.getByRole('columnheader', { name: 'City' })).toHaveStyle({ left: '0px' });
  });

  it('closes a panel with Escape and returns focus to its button', () => {
    renderView();
    openPanel(/^Columns/);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Columns/ })).toHaveFocus();
  });

  it('exports a combined column as its separate fields', async () => {
    let csv: Blob | undefined;
    URL.createObjectURL = vi.fn((blob: Blob) => {
      csv = blob;
      return 'blob:test';
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    renderView({
      columns: [
        {
          id: 'name',
          header: 'Person',
          cell: (i) => i.name,
          exportAs: [
            { header: 'Full name', value: (i) => i.name },
            { header: 'Job', value: (i) => i.role },
          ],
        },
      ],
    });
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    await waitFor(() => expect(csv).toBeDefined());
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(csv!);
    });
    expect(text).toContain('"Full name","Job"\r\n"John Doe","Doctor"');
    vi.restoreAllMocks();
  });

  it('leaves the classic layout without workspace controls', () => {
    renderView({ layout: 'classic' });
    expect(screen.queryByRole('button', { name: /^Columns/ })).not.toBeInTheDocument();
    expect(screen.getByTestId('data-view-reset-filters')).toBeInTheDocument();
  });
});
