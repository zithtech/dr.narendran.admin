import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_TABLE_PREFS, useTableViewPrefs } from '../hooks/useTableViewPrefs';
import api from '../utils/api';

vi.mock('../utils/api', () => ({ default: { get: vi.fn(), put: vi.fn(), delete: vi.fn() } }));

const URL = '/table-preferences/EXISTING_PATIENTS';
const KEY = 'dataview:user-1:EXISTING_PATIENTS';
const compact = { ...DEFAULT_TABLE_PREFS, density: 'compact' as const };
const roomy = { ...DEFAULT_TABLE_PREFS, density: 'roomy' as const };

const stored = () => JSON.parse(localStorage.getItem(KEY) ?? 'null') as unknown;
const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const open = () => renderHook(() => useTableViewPrefs('existing patients'));

describe('useTableViewPrefs', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    localStorage.setItem('adminUserId', 'user-1');
    vi.mocked(api.get)
      .mockReset()
      .mockResolvedValue({ data: { prefs: null } });
    vi.mocked(api.put).mockReset().mockResolvedValue({ data: {} });
    vi.mocked(api.delete).mockReset().mockResolvedValue({ data: '' });
  });
  afterEach(() => vi.useRealTimers());

  it('shows the browser copy first, then the server version', async () => {
    localStorage.setItem(KEY, JSON.stringify(compact));
    vi.mocked(api.get).mockResolvedValue({ data: { prefs: roomy } });
    const { result } = open();
    expect(result.current[0].density).toBe('compact');
    await settle();
    expect(api.get).toHaveBeenCalledWith(URL);
    expect(result.current[0].density).toBe('roomy');
    expect(stored()).toEqual({ ...roomy, unsaved: false });
  });

  it('follows a reset made on another computer', async () => {
    localStorage.setItem(KEY, JSON.stringify(compact));
    const { result } = open();
    await settle();
    expect(result.current[0]).toEqual(DEFAULT_TABLE_PREFS);
  });

  it('saves several quick changes as one request', async () => {
    const { result } = open();
    await settle();
    act(() => result.current[1](compact));
    await settle(200);
    act(() => result.current[1](roomy));
    expect(result.current[0].density).toBe('roomy');
    expect(api.put).not.toHaveBeenCalled();
    await settle(500);
    expect(api.put).toHaveBeenCalledTimes(1);
    expect(api.put).toHaveBeenCalledWith(URL, roomy);
    expect(stored()).toEqual({ ...roomy, unsaved: false });
  });

  it('deletes the saved settings on reset', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { prefs: compact } });
    const { result } = open();
    await settle();
    act(() => result.current[1](DEFAULT_TABLE_PREFS));
    await settle(500);
    expect(api.delete).toHaveBeenCalledWith(URL);
    expect(api.put).not.toHaveBeenCalled();
  });

  it('saves straight away when the page is left', async () => {
    const { result, unmount } = open();
    await settle();
    act(() => result.current[1](compact));
    unmount();
    await settle();
    expect(api.put).toHaveBeenCalledWith(URL, compact);
  });

  it('keeps a change made while the server version is still loading', async () => {
    let answer: (value: unknown) => void = () => undefined;
    vi.mocked(api.get).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = open();
    act(() => result.current[1](compact));
    answer({ data: { prefs: roomy } });
    await settle();
    expect(result.current[0].density).toBe('compact');
  });

  it('keeps a change that was already saved when the first load finally answers', async () => {
    let answer: (value: unknown) => void = () => undefined;
    vi.mocked(api.get).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = open();
    act(() => result.current[1](compact));
    await settle(500);
    expect(stored()).toEqual({ ...compact, unsaved: false });
    answer({ data: { prefs: roomy } });
    await settle();
    expect(result.current[0].density).toBe('compact');
    expect(stored()).toEqual({ ...compact, unsaved: false });
  });

  it('never lets a slow older save finish after a newer one', async () => {
    let finishFirst: (value: unknown) => void = () => undefined;
    vi.mocked(api.put).mockReturnValueOnce(new Promise((resolve) => (finishFirst = resolve)));
    const { result } = open();
    await settle();
    act(() => result.current[1](compact));
    await settle(500);
    act(() => result.current[1](roomy));
    await settle(500);
    expect(api.put).toHaveBeenCalledTimes(1);
    finishFirst({ data: {} });
    await settle();
    expect(api.put).toHaveBeenCalledTimes(2);
    expect(api.put).toHaveBeenLastCalledWith(URL, roomy);
    expect(stored()).toEqual({ ...roomy, unsaved: false });
  });

  it('works without the server and sends the change the next time', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('offline'));
    vi.mocked(api.put).mockRejectedValueOnce(new Error('offline'));
    const first = open();
    await settle();
    act(() => first.result.current[1](compact));
    await settle(500);
    expect(first.result.current[0].density).toBe('compact');
    first.unmount();

    vi.mocked(api.get).mockClear();
    const second = open();
    expect(second.result.current[0].density).toBe('compact');
    await settle();
    expect(api.get).not.toHaveBeenCalled();
    expect(api.put).toHaveBeenCalledTimes(2);
    expect(stored()).toEqual({ ...compact, unsaved: false });
  });

  it('ignores an answer that is not about preferences', async () => {
    localStorage.setItem(KEY, JSON.stringify(compact));
    vi.mocked(api.get).mockResolvedValue({ data: [] });
    const { result } = open();
    await settle();
    expect(result.current[0].density).toBe('compact');
  });

  it('keeps users on one computer apart, also after a logout', async () => {
    const { result, unmount } = open();
    await settle();
    act(() => result.current[1](compact));
    localStorage.setItem('adminUserId', 'user-2');
    unmount();
    await settle();
    expect(api.put).not.toHaveBeenCalled();
    expect(open().result.current[0]).toEqual(DEFAULT_TABLE_PREFS);
  });

  it('does not use the browser copy or the server without a table name', async () => {
    renderHook(() => useTableViewPrefs(null));
    await settle();
    expect(api.get).not.toHaveBeenCalled();
  });

  describe('on a client portal page', () => {
    // The Web App login of this browser is still stored (user-1); it must not be used.
    afterEach(() => window.history.pushState({}, '', '/'));

    it.each([
      [
        'lab client',
        '/client/reports',
        'labClientUser',
        JSON.stringify({ id: 'lab-7' }),
        'lab:lab-7',
      ],
      [
        'partner',
        '/portal/patients',
        'clientPortalUser',
        'partner@example.com',
        'partner:partner@example.com',
      ],
    ])(
      'keeps the %s portal choices in this browser and never calls the server',
      async (_name, path, userKey, user, owner) => {
        window.history.pushState({}, '', path);
        localStorage.setItem(userKey, user);
        const { result, unmount } = open();
        await settle();
        act(() => result.current[1](compact));
        await settle(1000);
        unmount();
        await settle();
        // The lab token is refused by /table-preferences ("Invalid authentication token").
        expect(api.get).not.toHaveBeenCalled();
        expect(api.put).not.toHaveBeenCalled();
        expect(api.delete).not.toHaveBeenCalled();
        const portalKey = `dataview:${owner}:EXISTING_PATIENTS`;
        expect(JSON.parse(localStorage.getItem(portalKey) ?? 'null')).toEqual({
          ...compact,
          unsaved: false,
        });
        // Not mixed with the Web App user's copy, and back the next time.
        expect(stored()).toBeNull();
        expect(open().result.current[0]).toEqual(compact);
      },
    );
  });
});
