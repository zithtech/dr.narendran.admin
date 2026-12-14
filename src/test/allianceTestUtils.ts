import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

/**
 * Fills the required Alliance Doctor fields that are not plain inputs (Category and
 * Specialization) by typing an existing option through "Add New", which selects the
 * existing entry without calling the API. `api.get` must already return these names.
 */
export async function chooseExistingTaxonomies(
  api: { get: unknown },
  category: string,
  specialization: string,
): Promise<void> {
  await waitFor(() => {
    expect(api.get).toHaveBeenCalledWith('alliances/categories');
    expect(api.get).toHaveBeenCalledWith('alliances/specializations');
  });
  // Let the option lists settle into state.
  await act(async () => {
    await Promise.resolve();
  });

  fireEvent.click(screen.getAllByRole('button', { name: /Add New/i })[0]!);
  fireEvent.change(screen.getByPlaceholderText(/Enter new category name/i), {
    target: { value: category },
  });
  fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
  await waitFor(() => expect(screen.queryByPlaceholderText(/Enter new category name/i)).toBeNull());

  fireEvent.click(screen.getAllByRole('button', { name: /Add New/i })[1]!);
  fireEvent.change(screen.getByPlaceholderText(/Enter new specialization name/i), {
    target: { value: specialization },
  });
  fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));
  await waitFor(() =>
    expect(screen.queryByPlaceholderText(/Enter new specialization name/i)).toBeNull(),
  );
}
