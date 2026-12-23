import { filled } from '../../../lib/format';
import type { AdminAgent } from '../types/support';

/**
 * The name to show for a support agent. Several admin logins carry the same
 * name (often just "Admin"), so a shared or empty name gets the login added.
 */
export function agentLabel(agent: AdminAgent, agents: AdminAgent[]): string {
  const name = filled(agent.name?.trim());
  const shared =
    !name || agents.some((a) => a.id !== agent.id && a.name?.trim().toLowerCase() === name.toLowerCase());
  if (!shared) return name;
  const login = filled(agent.username?.trim());
  if (!login) return name ?? 'Agent';
  return name ? `${name} (${login})` : login;
}
