import { render } from '@testing-library/react';
import type { AxiosAdapter } from 'axios';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { AppProviders } from '@/app/providers/AppProviders';

import App from '../App';
import api, { sharingGets } from '../utils/api';

const b64 = (o: object) =>
  btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

const original = api.defaults.adapter!;
afterEach(() => {
  api.defaults.adapter = original;
  localStorage.clear();
  window.history.pushState({}, '', '/');
});

/** Opens a page of the signed-in app as main.tsx renders it, recording each request sent. */
async function openSignedIn(path: string) {
  localStorage.setItem(
    'adminToken',
    `${b64({ alg: 'HS256' })}.${b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`,
  );
  localStorage.setItem('adminRole', 'SUPER_ADMIN');
  localStorage.setItem('adminUserId', 'u1');
  window.history.pushState({}, '', path);

  const sent: string[] = [];
  const server: AxiosAdapter = async (config) => {
    sent.push(
      `${config.method?.toUpperCase()} ${config.url?.replace(/^\//, '')} ${JSON.stringify(config.params ?? {})}`,
    );
    await new Promise((r) => setTimeout(r, 20));
    const url = String(config.url);
    const data = url.includes('rbac/roles')
      ? { data: { name: 'SUPER_ADMIN', is_system_role: true, permissions: [] } }
      : url.includes('portal-modules/me')
        ? { data: { fullAccess: true } }
        : [];
    return { data, status: 200, statusText: 'OK', headers: {}, config };
  };
  api.defaults.adapter = sharingGets(server);

  render(
    <StrictMode>
      <AppProviders>
        <App />
      </AppProviders>
    </StrictMode>,
  );
  await new Promise((r) => setTimeout(r, 1500));
  return sent;
}

describe('opening a page', () => {
  it.each([
    ['/pharmacy', 'medicines'],
    ['/inventory', 'medicine-strengths'],
    ['/reduce-medicine', 'inventory/reduce-summary'],
    ['/medicine-packages', 'medicines/packages/all'],
    ['/lab-services', 'lab-services'],
    ['/prescriptions', 'prescriptions'],
  ])('%s sends each request once, though StrictMode runs its effects twice', async (path, list) => {
    const sent = await openSignedIn(path);
    expect(sent.some((s) => s.startsWith(`GET ${list}`))).toBe(true);
    const repeated = sent.filter((s, i) => sent.indexOf(s) !== i);
    expect(repeated).toEqual([]);
  }, 10_000);
});
