import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { MASTER_TOKEN_KEY, registerMasterSession } from '../features/master/masterSession';
import { apiClient } from '../shared/api/client';

function jwt(sub: string): string {
  const enc = (o: object) =>
    btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${enc({ alg: 'HS256' })}.${enc({ sub, exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
}

const SESSION_A = jwt('master-a');
const SESSION_B = jwt('master-b');

/** A request whose 401 is delivered only when `fail()` is called. */
function pendingRequest(url: string, method: 'get' | 'post' = 'get') {
  let fail!: () => void;
  let sentAuth: string | undefined;
  const adapter = (config: InternalAxiosRequestConfig) => {
    sentAuth = config.headers.get('Authorization') as string | undefined;
    return new Promise<AxiosResponse>((_resolve, reject) => {
      fail = () => {
        const response = { status: 401, statusText: 'Unauthorized', data: {}, headers: {}, config };
        reject(new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, response));
      };
    });
  };
  const done = apiClient.request({ url, method, adapter }).catch(() => undefined);
  return { fail: () => (fail(), done), sentAuth: () => sentAuth };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const assign = vi.fn();
const realLocation = window.location;

beforeAll(() => {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...realLocation, pathname: '/master/dashboard', assign },
  });
  registerMasterSession();
});

afterAll(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
});

beforeEach(() => {
  localStorage.clear();
  assign.mockClear();
});

describe('master session: 401 only ends the session that sent the request', () => {
  it('a delayed 401 from session A does not remove session B', async () => {
    localStorage.setItem(MASTER_TOKEN_KEY, SESSION_A);
    const req = pendingRequest('/master/hospitals');
    await flush();
    expect(req.sentAuth()).toBe(`Bearer ${SESSION_A}`);

    // A logs out, B logs in, then A's response arrives.
    localStorage.setItem(MASTER_TOKEN_KEY, SESSION_B);
    localStorage.setItem('hms_master_auth', 'true');
    await req.fail();

    expect(localStorage.getItem(MASTER_TOKEN_KEY)).toBe(SESSION_B);
    expect(localStorage.getItem('hms_master_auth')).toBe('true');
    expect(assign).not.toHaveBeenCalled();
  });

  it('a 401 for the current session B still clears it and redirects to login', async () => {
    localStorage.setItem(MASTER_TOKEN_KEY, SESSION_B);
    localStorage.setItem('hms_master_auth', 'true');
    const req = pendingRequest('/master/hospitals');
    await flush();
    await req.fail();

    expect(localStorage.getItem(MASTER_TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem('hms_master_auth')).toBeNull();
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it('a failed public login leaves the stored session alone', async () => {
    localStorage.setItem(MASTER_TOKEN_KEY, SESSION_B);
    const req = pendingRequest('/master/login', 'post');
    await flush();
    expect(req.sentAuth()).toBeUndefined();
    await req.fail();

    expect(localStorage.getItem(MASTER_TOKEN_KEY)).toBe(SESSION_B);
    expect(assign).not.toHaveBeenCalled();
  });
});
