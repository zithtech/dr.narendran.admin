import { filled } from './format';

/**
 * The hospital name set under Settings → Hospital identity (First Name + Last Name).
 * The layout copies it from the server into localStorage on load and on every save.
 */
export function hospitalName(): string {
  const full = filled(localStorage.getItem('adminFullName')?.trim());
  if (full) return full;
  const parts = [localStorage.getItem('adminFirstName'), localStorage.getItem('adminLastName')]
    .map((p) => p?.trim())
    .filter(Boolean);
  return parts.length ? parts.join(' ') : 'Annaamalai Cancer Center';
}
