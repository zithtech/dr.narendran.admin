import axios, { type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { describe, expect, it, vi } from 'vitest';

import { sharingGets } from '../utils/api';

/** A transport whose answers the test releases by hand. */
function transport() {
  const sent: InternalAxiosRequestConfig[] = [];
  const answers: ((data: unknown) => void)[] = [];
  const send = vi.fn(
    (config: InternalAxiosRequestConfig) =>
      new Promise<AxiosResponse>((resolve) => {
        sent.push(config);
        answers.push((data) => {
          resolve({ data, status: 200, statusText: 'OK', headers: {}, config });
        });
      }),
  );
  const client = axios.create({ baseURL: '/api', adapter: sharingGets(send) });
  return { client, sent, answer: (i: number, data: unknown) => answers[i]?.(data) };
}

describe('sharing GET requests that are already on their way', () => {
  it('sends one request when the same list is asked for twice at once', async () => {
    const { client, sent, answer } = transport();
    const first = client.get('medicines', { params: { limit: 500 } });
    const second = client.get('medicines', { params: { limit: 500 } });
    await Promise.resolve();
    expect(sent).toHaveLength(1);

    answer(0, [{ id: 'm1' }]);
    const [a, b] = await Promise.all([first, second]);
    expect(a.data).toEqual([{ id: 'm1' }]);
    expect(b.data).toEqual([{ id: 'm1' }]);
    // Each caller has its own copy.
    expect(a.data).not.toBe(b.data);
  });

  it('asks again once the first answer has come back', async () => {
    const { client, sent, answer } = transport();
    const first = client.get('medicines');
    answer(0, []);
    await first;
    void client.get('medicines');
    await Promise.resolve();
    expect(sent).toHaveLength(2);
  });

  it('sends different queries, logins, saves and cancellable requests separately', async () => {
    const { client, sent } = transport();
    void client.get('medicines', { params: { page: 1 } });
    void client.get('medicines', { params: { page: 2 } });
    void client.get('medicines', { params: { page: 2 }, headers: { Authorization: 'Bearer other' } });
    void client.post('medicines', { name: 'A' });
    void client.post('medicines', { name: 'A' });
    void client.get('medicines', { params: { page: 1 }, signal: new AbortController().signal });
    void client.get('report.pdf', { responseType: 'blob' });
    void client.get('report.pdf', { responseType: 'blob' });
    await Promise.resolve();
    expect(sent.map((c) => `${c.method} ${c.url}`)).toHaveLength(8);
  });
});
