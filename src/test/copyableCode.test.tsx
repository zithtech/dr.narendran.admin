import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CopyableCode } from '../components/ui/CopyableCode';

function mockClipboard(writeText: () => Promise<void>) {
  const fn = vi.fn(writeText);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: fn }, configurable: true });
  return fn;
}

describe('CopyableCode', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('copies the code, says so, and does not trigger the row behind it', async () => {
    const writeText = mockClipboard(() => Promise.resolve());
    const onRowClick = vi.fn();
    render(
      <div role="presentation" onClick={onRowClick}>
        <CopyableCode code="PAT000018" label="patient code" />
      </div>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Copy patient code PAT000018' }));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Copied'));
    expect(writeText).toHaveBeenCalledWith('PAT000018');
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('does not claim success when the browser refuses', async () => {
    mockClipboard(() => Promise.reject(new Error('denied')));
    render(<CopyableCode code="PAT000018" label="patient code" />);

    fireEvent.click(screen.getByRole('button'));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Not copied'));
  });
});
