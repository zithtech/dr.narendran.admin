import api from '../utils/api';

/** A user account a Doctor or Patient form may link (only what the picker shows). */
export interface LinkableAccount {
  id: string;
  username: string;
  role: string;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface LinkableAccounts {
  /** Active accounts of the role not linked to another record, plus the record's own. */
  accounts: LinkableAccount[];
  /** Every active account of the role, linked or not. */
  total_active: number;
}

/**
 * The accounts the Doctor or Patient form can link. The backend lets anyone who may
 * create or edit doctors (or patients) ask, so the form works without User Accounts
 * access, and it applies the same rules it checks when the record is saved.
 */
export async function getLinkableAccounts(
  scope: 'doctors' | 'patients',
  editingId?: string | null,
): Promise<LinkableAccounts> {
  const res = await api.get<{ data?: Partial<LinkableAccounts> }>(`${scope}/linkable-accounts`, {
    params: editingId ? { editing: editingId } : {},
  });
  return {
    accounts: res.data.data?.accounts ?? [],
    total_active: res.data.data?.total_active ?? 0,
  };
}
