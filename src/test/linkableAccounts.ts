interface AccountLike {
  id: string;
  username?: string;
  role?: string;
  status?: string;
}

/**
 * What GET doctors|patients/linkable-accounts returns for these accounts: active ones
 * of the role, minus those already linked to another record.
 */
export function linkableReply(
  accounts: readonly AccountLike[],
  role: 'DOCTOR' | 'PATIENT',
  linkedElsewhere: string[] = [],
) {
  const active = accounts.filter(
    (a) => (a.role ?? '').trim().toUpperCase() === role && a.status === 'ACTIVE',
  );
  return {
    data: {
      data: {
        accounts: active.filter((a) => !linkedElsewhere.includes(a.id)),
        total_active: active.length,
      },
    },
  };
}
