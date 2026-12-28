import { describe, expect, it } from 'vitest';

import { agentLabel } from '../features/support/lib/agentLabel';
import type { AdminAgent } from '../features/support/types/support';

const agent = (id: string, name: string, username: string): AdminAgent => ({
  id,
  name,
  username,
  role: 'user',
  status: 'ACTIVE',
});

describe('agentLabel', () => {
  const agents = [
    agent('1', 'Admin', 'priya@example.com'),
    agent('2', 'Admin', 'bharathi@example.com'),
    agent('3', 'Kavya R', 'kavya@example.com'),
    agent('4', '', 'blank@example.com'),
  ];

  it('adds the login when two agents share a name', () => {
    expect(agentLabel(agents[0]!, agents)).toBe('Admin (priya@example.com)');
    expect(agentLabel(agents[1]!, agents)).toBe('Admin (bharathi@example.com)');
  });

  it('keeps a unique name as it is', () => {
    expect(agentLabel(agents[2]!, agents)).toBe('Kavya R');
  });

  it('shows the login when the name is empty', () => {
    expect(agentLabel(agents[3]!, agents)).toBe('blank@example.com');
  });
});
