import { fireEvent, screen, within } from '@testing-library/react';
import { expect } from 'vitest';

/**
 * Switches a list to Cards, finds the card of `name` (its test id starts with `cardPrefix`),
 * clicks its View button and checks that the Web App's view drawer opened for it.
 */
export async function openViewFromCard(cardPrefix: string, name: string, viewLabel = name) {
  fireEvent.click(await screen.findByRole('button', { name: 'Cards' }));
  const card = (await screen.findAllByText(name))
    .map((el) => el.closest<HTMLElement>('[data-testid]'))
    .find((el) => el?.dataset.testid?.startsWith(cardPrefix));
  expect(card, `card of ${name}`).toBeDefined();
  fireEvent.click(within(card!).getByRole('button', { name: `View ${viewLabel}` }));
  const drawer = await screen.findByRole('dialog');
  expect(drawer).toHaveClass('profile-drawer');
  return within(drawer);
}
