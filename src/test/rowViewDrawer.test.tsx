import { fireEvent, render, screen, within } from '@testing-library/react';
import { App } from 'antd';
import { Users } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';

import { type Column, DataView, type DataViewProps } from '../components/ui/DataView';

interface Member {
  id: string;
  name: string;
  joined: string;
}
const members: Member[] = [{ id: '1', name: 'Asha', joined: '2026-12-01' }];
const columns: Column<Member>[] = [
  {
    id: 'name',
    header: 'Member',
    exportAs: [
      { header: 'Name', value: (m) => m.name },
      { header: 'Joined on', value: (m) => m.joined },
      { header: 'Phone', value: () => null },
    ],
    cell: (m) => m.name,
  },
  { id: 'send', header: 'Send', export: false, cell: () => 'Send now' },
];

const show = (props: Partial<DataViewProps<Member>>) =>
  render(
    <App>
      <DataView<Member>
        title="Members"
        subtitle=""
        icon={Users}
        noun="member"
        nounPlural="members"
        searchPlaceholder="Search"
        searchFields={(m) => [m.name]}
        resource={{
          items: members,
          loading: false,
          error: '',
          syncedAt: Date.now(),
          refresh: () => Promise.resolve(),
        }}
        columns={columns}
        facets={[]}
        {...props}
      />
    </App>,
  );
const view = () => screen.queryByRole('button', { name: 'View Asha' });

describe('View in the actions column', () => {
  it('opens a read-only drawer with the fields of the row', () => {
    const onEdit = vi.fn();
    show({ onEdit });
    fireEvent.click(view()!);
    expect(onEdit).not.toHaveBeenCalled();
    const drawer = within(screen.getByRole('dialog'));
    expect(drawer.getByText('Joined on').nextSibling).toHaveTextContent(/Dec 01, 2026/);
    expect(drawer.getByText('Phone').nextSibling).toHaveTextContent('—');
    expect(drawer.queryByText('Send now')).not.toBeInTheDocument();
    fireEvent.click(drawer.getByRole('button', { name: 'Edit' }));
    expect(onEdit).toHaveBeenCalledWith(members[0]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens the details the page already has', () => {
    const onRowClick = vi.fn();
    show({ onRowClick });
    fireEvent.click(view()!);
    expect(onRowClick).toHaveBeenCalledWith(members[0]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the drawer for lists whose rows lead to a page', () => {
    const onRowClick = vi.fn();
    show({ onRowClick, view: 'drawer', viewOpenLabel: 'Open profile' });
    fireEvent.click(view()!);
    expect(onRowClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Open profile' }));
    expect(onRowClick).toHaveBeenCalledWith(members[0]);
  });

  it('adds no second button where the page has its own', () => {
    show({ view: 'own', rowActions: () => <button type="button">Details</button> });
    expect(view()).toBeNull();
  });

  it('shows the profile look: contacts to use first, nothing from the header twice', () => {
    const onEdit = vi.fn();
    const onManage = vi.fn();
    show({
      onEdit,
      viewProfile: (m) => ({ name: m.name, sub: 'M-1', status: { label: 'Active', active: true } }),
      columns: [
        {
          id: 'name',
          header: 'Member',
          exportAs: [
            { header: 'Name', value: (m) => m.name },
            { header: 'Code', value: () => 'M-1' },
            { header: 'Phone Number', value: () => '+91 98765 43210' },
            { header: 'Email', value: () => null },
          ],
          cell: (m) => m.name,
        },
        {
          id: 'portal',
          header: 'Portal',
          cell: () => 'cell',
          viewAs: () => [
            {
              label: 'Portal',
              value: 'On',
              action: { label: 'Manage', name: 'Manage portal', onClick: onManage },
            },
          ],
        },
      ],
    });
    fireEvent.click(view()!);
    const drawer = within(screen.getByRole('dialog'));
    expect(drawer.getAllByText('Asha')).toHaveLength(1);
    expect(drawer.getAllByText('M-1')).toHaveLength(1);
    expect(drawer.getByRole('link', { name: 'Call +91 98765 43210' })).toHaveAttribute(
      'href',
      'tel:+919876543210',
    );
    expect(drawer.getByText('Email').nextSibling).toHaveTextContent('Not added');
    expect(drawer.queryByRole('link', { name: /email/i })).not.toBeInTheDocument();
    expect(drawer.queryByText('cell')).not.toBeInTheDocument();
    fireEvent.click(drawer.getByRole('button', { name: 'Edit member' }));
    expect(onEdit).toHaveBeenCalledWith(members[0]);

    // The form it opens must not lie behind the drawer.
    fireEvent.click(view()!);
    fireEvent.click(screen.getByRole('button', { name: 'Manage portal' }));
    expect(onManage).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
