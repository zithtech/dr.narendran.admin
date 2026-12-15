import { message } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import api from '../utils/api';
import { downloadFile, isProtectedFileUrl, openFile, resolveStoredDocumentUrl } from '../utils/fileUrl';

vi.mock('../utils/api', () => ({ default: { get: vi.fn() } }));

const FILE_URL = '/api/medical-records/rec-1/file';

describe('protected file access', () => {
  let tab: { opener: unknown; location: { href: string }; close: ReturnType<typeof vi.fn> };
  let openSpy: ReturnType<typeof vi.spyOn>;
  let savedAs: string[];

  beforeEach(() => {
    localStorage.setItem('adminToken', 'secret-token');
    tab = { opener: window, location: { href: '' }, close: vi.fn() };
    savedAs = [];
    openSpy = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:http://localhost/file-1');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      savedAs.push(this.download);
    });
    vi.mocked(api.get).mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('opens an API file from a blob, without a token in any URL', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: new Blob(['%PDF'], { type: 'application/pdf' }) });

    await openFile(FILE_URL, 'report.pdf');

    expect(api.get).toHaveBeenCalledWith('/medical-records/rec-1/file', { responseType: 'blob' });
    expect(tab.location.href).toBe('blob:http://localhost/file-1');
    expect(tab.opener).toBeNull();
    expect(JSON.stringify([openSpy.mock.calls, vi.mocked(api.get).mock.calls])).not.toContain('secret-token');
  });

  it.each(['text/html', 'image/svg+xml', ''])('downloads %j instead of rendering it in the app origin', async (type) => {
    vi.mocked(api.get).mockResolvedValue({ data: new Blob(['<script>'], { type }) });

    await openFile(FILE_URL, 'upload.bin');

    expect(tab.location.href).toBe('');
    expect(tab.close).toHaveBeenCalled();
    expect(savedAs).toEqual(['upload.bin']);
  });

  it('downloads an API file under its own name, dropping a token saved in an old link', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: new Blob(['%PDF'], { type: 'application/pdf' }) });

    await downloadFile(`https://api.example.org${FILE_URL}?token=old&download=true`, 'report.pdf');

    expect(api.get).toHaveBeenCalledWith('/medical-records/rec-1/file?download=true', { responseType: 'blob' });
    expect(savedAs).toEqual(['report.pdf']);
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('opens pre-signed S3 links directly', async () => {
    const s3Url = 'https://bucket.s3.amazonaws.com/a.pdf?X-Amz-Signature=abc';

    await openFile(s3Url);

    expect(isProtectedFileUrl(s3Url)).toBe(false);
    expect(openSpy).toHaveBeenCalledWith(s3Url, '_blank', 'noopener,noreferrer');
    expect(api.get).not.toHaveBeenCalled();
  });

  it('closes the tab and shows the API reason on failure', async () => {
    const errorSpy = vi.spyOn(message, 'error').mockReturnValue(undefined as never);
    vi.mocked(api.get).mockRejectedValue({ response: { status: 403, data: { error: 'No access.' } } });

    await openFile(FILE_URL);

    expect(tab.close).toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith('No access.');
  });

  it('fetches private bucket files through the API proxy, without a token in the URL', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: new Blob(['%PDF'], { type: 'application/pdf' }) });
    const url = resolveStoredDocumentUrl('uploads/rx 1.pdf');

    expect(url).toBe('/api/proxy/image?key=uploads%2Frx%201.pdf');
    await openFile(url, 'rx.pdf');

    expect(api.get).toHaveBeenCalledWith('/proxy/image?key=uploads%2Frx%201.pdf', { responseType: 'blob' });
    expect(tab.location.href).toBe('blob:http://localhost/file-1');
  });

  it('proxies unsigned bucket URLs and leaves pre-signed ones alone', () => {
    const bucketUrl = 'https://bucket.s3.amazonaws.com/a.pdf';
    const signed = `${bucketUrl}?X-Amz-Signature=abc`;

    expect(resolveStoredDocumentUrl(bucketUrl)).toBe(`/api/proxy/image?url=${encodeURIComponent(bucketUrl)}`);
    expect(resolveStoredDocumentUrl(signed)).toBe(signed);
    expect(resolveStoredDocumentUrl(FILE_URL)).toBe(FILE_URL);
    expect(resolveStoredDocumentUrl('  ')).toBeUndefined();
  });
});
