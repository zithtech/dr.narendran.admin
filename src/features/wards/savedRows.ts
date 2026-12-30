import type { ListUpdated } from '../../hooks/usePagedResource';
import type { Resource } from '../../hooks/useResource';
import type { AdmissionLocation } from './admissionLocation';

interface BranchRow {
  id: string;
  branch_id: string;
}

/**
 * After a create or an edit: the row from the server's answer goes into the list (or out of
 * it, when it now belongs to another branch than the one on screen), so the list need not
 * load again. Without a row in the answer the list loads as before.
 */
export function showSaved<T extends BranchRow>(
  resource: Resource<T>,
  saved: T | null | undefined,
  location: AdmissionLocation | null,
): void {
  const { putRow, removeRow } = resource;
  if (!saved?.id || !putRow || !removeRow) {
    void resource.refresh();
    return;
  }
  if (location && saved.branch_id !== location.branchId) removeRow(saved.id);
  else putRow(saved);
}

/** A delete that takes its row out of the list itself: DataView then skips its reload. */
export async function deleteShown<T, R>(
  resource: Resource<T>,
  id: string,
  send: () => Promise<R>,
): Promise<R & ListUpdated> {
  const response = await send();
  if (!resource.removeRow) return { ...response, listUpdated: false };
  resource.removeRow(id);
  return { ...response, listUpdated: true };
}
