import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, describe, expect, it } from 'vitest';

import { PERMISSION_DENIED_EVENT } from '../lib/permissionEvents';
import api from '../utils/api';

const original = api.defaults.adapter!;

/** Answers every request with this status. */
function answerWith(status: number) {
  api.defaults.adapter = (config: InternalAxiosRequestConfig) => {
    const response = { data: {}, status, statusText: '', headers: {}, config };
    return status < 400
      ? Promise.resolve(response)
      : Promise.reject(new AxiosError('refused', String(status), config, null, response));
  };
}

async function noticesFor(run: () => Promise<unknown>): Promise<number> {
  let count = 0;
  const count1 = () => {
    count += 1;
  };
  window.addEventListener(PERMISSION_DENIED_EVENT, count1);
  try {
    await run().catch(() => undefined);
  } finally {
    window.removeEventListener(PERMISSION_DENIED_EVENT, count1);
  }
  return count;
}

afterEach(() => {
  api.defaults.adapter = original;
});

describe('a 403 from the API', () => {
  it('tells the app to check its permissions again', async () => {
    answerWith(403);
    expect(await noticesFor(() => api.get('pharmacy/medicines'))).toBe(1);
    expect(await noticesFor(() => api.delete('labs/1'))).toBe(1);
  });

  it('does not for the permission requests themselves, other errors or successes', async () => {
    answerWith(403);
    expect(await noticesFor(() => api.get('/rbac/portal-modules/me'))).toBe(0);
    answerWith(500);
    expect(await noticesFor(() => api.get('pharmacy/medicines'))).toBe(0);
    answerWith(200);
    expect(await noticesFor(() => api.get('pharmacy/medicines'))).toBe(0);
  });
});
