import { act, fireEvent, render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const post = vi.hoisted(() => vi.fn());
vi.mock('../utils/api', () => ({ default: { post } }));

import { MediaTokenGate } from '../components/MediaTokenGate';
import { MobileNavDrawer } from '../components/navigation/MobileNavDrawer';
import { SubNavbar } from '../components/navigation/SubNavbar';
import { ImageCropModal } from '../components/ui/ImageCropModal';
import { Avatar } from '../components/ui/primitives';
import { ProfilePhoto } from '../components/ui/ProfilePhoto';
import { clearMediaTokens, storeMediaToken, subscribeMediaToken } from '../utils/mediaAuth';

/**
 * Components build media URLs while rendering, often memoized or kept in state.
 * When the media token is fetched late, refreshed, or runs out, those URLs must
 * be rebuilt: an <img> left with an expired token, or with none after a failed
 * first fetch, would otherwise stay broken until the page is reloaded.
 */

function jwt(sub: string): string {
  const enc = (o: object) =>
    btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${enc({ alg: 'HS256' })}.${enc({ sub, exp: Math.floor(Date.now() / 1000) + 7200 })}.sig`;
}

const SESSION = jwt('admin');
const PHOTO = '/api/proxy/image?key=doctors/a.png';

function tokenIn(img: HTMLElement | null): string | null {
  return new URL(img?.getAttribute('src') ?? '', window.location.origin).searchParams.get('token');
}

function Photos() {
  return (
    <>
      <ProfilePhoto src={PHOTO} alt="memoized" fallback={<span>no photo</span>} />
      <Avatar name="Dr A" src={PHOTO} />
    </>
  );
}

const memoized = () => screen.getByAltText('memoized');
const avatar = () => document.querySelector<HTMLElement>('img.ui-avatar');

beforeEach(() => {
  post.mockReset();
  localStorage.clear();
  clearMediaTokens();
  localStorage.setItem('adminToken', SESSION);
  window.history.pushState({}, '', '/dashboard');
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  clearMediaTokens();
});

describe('media token changes reach rendered images', () => {
  it('notifies subscribers when a token is stored, cleared or runs out', () => {
    vi.useFakeTimers();
    const listener = vi.fn();
    const unsubscribe = subscribeMediaToken(listener);

    storeMediaToken('admin', SESSION, 'm1', 120);
    expect(listener).toHaveBeenCalledTimes(1);

    // A token is no longer put in URLs with under a minute left.
    vi.advanceTimersByTime(60_000);
    expect(listener).toHaveBeenCalledTimes(2);

    clearMediaTokens();
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();
    storeMediaToken('admin', SESSION, 'm2', 120);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('rebuilds memoized and stateful image URLs on refresh', () => {
    storeMediaToken('admin', SESSION, 'm1', 3600);
    render(<Photos />);
    expect(tokenIn(memoized())).toBe('m1');
    expect(tokenIn(avatar())).toBe('m1');

    act(() => storeMediaToken('admin', SESSION, 'm2', 3600));
    expect(tokenIn(memoized())).toBe('m2');
    expect(tokenIn(avatar())).toBe('m2');
  });

  it('drops an expired token from rendered URLs', () => {
    vi.useFakeTimers();
    storeMediaToken('admin', SESSION, 'm1', 120);
    render(<Photos />);
    expect(tokenIn(memoized())).toBe('m1');

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(tokenIn(memoized())).toBeNull();
    expect(tokenIn(avatar())).toBeNull();
  });

  it('retries images that failed before a token arrived', () => {
    render(<Photos />);
    // Loaded without a token: the proxy answers 401 and both fall back.
    fireEvent.error(memoized());
    fireEvent.error(avatar() ?? document.body);
    expect(screen.getByText('no photo')).toBeTruthy();
    expect(avatar()).toBeNull();

    act(() => storeMediaToken('admin', SESSION, 'm1', 3600));
    expect(tokenIn(memoized())).toBe('m1');
    expect(tokenIn(avatar())).toBe('m1');
  });
});

describe('the hospital logo', () => {
  const LOGO = '/api/proxy/image?key=branding/logos/a.png';
  const logo = () => screen.getByAltText('Hospital Logo');
  const common = { activeCategory: null, activeModule: null, onSelectModule: vi.fn(), brandLogoUrl: LOGO };

  it.each([
    ['sidebar', <SubNavbar key="s" {...common} />],
    ['mobile menu', <MobileNavDrawer key="m" {...common} isOpen onClose={vi.fn()} onLogout={vi.fn()} />],
  ])('in the %s is tried again when the token arrives after it failed', (_where, element) => {
    render(<BrowserRouter>{element}</BrowserRouter>);
    expect(tokenIn(logo())).toBeNull();
    fireEvent.error(logo());
    expect(logo().getAttribute('src')).not.toContain('/api/proxy/image');

    act(() => storeMediaToken('admin', SESSION, 'm1', 900));
    expect(tokenIn(logo())).toBe('m1');

    // And again after that one failed, with the next token.
    fireEvent.error(logo());
    expect(logo().getAttribute('src')).not.toContain('/api/proxy/image');
    act(() => storeMediaToken('admin', SESSION, 'm2', 900));
    expect(tokenIn(logo())).toBe('m2');
  });
});

describe('ImageCropModal', () => {
  it('keeps the zoom when the token is renewed, and resets it for another image', () => {
    storeMediaToken('admin', SESSION, 'm1', 900);
    const modal = (src: string) => (
      <ImageCropModal isOpen imageSrc={src} onClose={vi.fn()} onApplyCrop={vi.fn()} />
    );
    const { rerender } = render(modal(PHOTO));
    const slider = () => screen.getAllByRole<HTMLInputElement>('slider')[0]!;
    fireEvent.change(slider(), { target: { value: '2' } });

    act(() => storeMediaToken('admin', SESSION, 'm2', 900));
    expect(tokenIn(screen.getByAltText('Crop target'))).toBe('m2');
    expect(slider().value).toBe('2');

    rerender(modal('/api/proxy/image?key=doctors/b.png'));
    expect(slider().value).toBe('1');
  });
});

describe('MediaTokenGate recovery', () => {
  it('retries soon after a failed first fetch and updates images that are already shown', async () => {
    vi.useFakeTimers();
    post.mockRejectedValueOnce(new Error('offline'));
    post.mockResolvedValue({ data: { token: 'late', expiresIn: 3600 } });

    render(
      <BrowserRouter>
        <MediaTokenGate>
          <Photos />
        </MediaTokenGate>
      </BrowserRouter>,
    );
    // The failed fetch settles; the page renders without credentials.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(post).toHaveBeenCalledTimes(1);
    expect(tokenIn(memoized())).toBeNull();

    // First retry after 15s, not the regular 5-minute check.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
    expect(post).toHaveBeenCalledTimes(2);
    expect(tokenIn(memoized())).toBe('late');
    expect(tokenIn(avatar())).toBe('late');
  });

  it('backs off while fetches keep failing, then returns to the regular check', async () => {
    vi.useFakeTimers();
    post.mockRejectedValue(new Error('offline'));

    render(
      <BrowserRouter>
        <MediaTokenGate>
          <Photos />
        </MediaTokenGate>
      </BrowserRouter>,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(post).toHaveBeenCalledTimes(1);

    // 15s, then 30s, then 60s.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
    expect(post).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(29_000);
    });
    expect(post).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(post).toHaveBeenCalledTimes(3);

    post.mockResolvedValue({ data: { token: 'back', expiresIn: 3600 } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(post).toHaveBeenCalledTimes(4);
    expect(tokenIn(memoized())).toBe('back');

    // With a fresh token the next check is the regular one, which needs no request yet.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000);
    });
    expect(post).toHaveBeenCalledTimes(4);
  });

  it('fetches again as soon as the browser comes back online', async () => {
    vi.useFakeTimers();
    post.mockRejectedValueOnce(new Error('offline'));
    post.mockResolvedValue({ data: { token: 'online', expiresIn: 3600 } });

    render(
      <BrowserRouter>
        <MediaTokenGate>
          <Photos />
        </MediaTokenGate>
      </BrowserRouter>,
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(post).toHaveBeenCalledTimes(2);
    expect(tokenIn(memoized())).toBe('online');
  });
});
