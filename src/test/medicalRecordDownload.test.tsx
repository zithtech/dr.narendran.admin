import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MedicalRecordPreviewDrawer } from '../features/medical_records/components/MedicalRecordPreviewDrawer';
import type { MedicalRecord } from '../features/medical_records/types/medicalRecords';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const record = {
  id: 'rec-1',
  testName: 'Blood Test',
  fileName: 'blood report.pdf',
  fileType: 'application/pdf',
  documentUrl: '/api/medical-records/rec-1/file',
} as MedicalRecord;

describe('medical record download', () => {
  const saved: { href: string; download: string; target: string }[] = [];
  let failFile = false;

  beforeEach(() => {
    vi.clearAllMocks();
    saved.length = 0;
    failFile = false;
    window.URL.createObjectURL = vi.fn(() => 'blob:file');
    window.URL.revokeObjectURL = vi.fn();
    vi.spyOn(window, 'open').mockReturnValue(null);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push({ href: this.href, download: this.download, target: this.target });
    });
    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url.endsWith('/preview-url')) return Promise.resolve({ data: { url: 'https://s3.example/doc', expiresIn: 300 } });
      if (failFile) {
        const response = { status: 404, data: { error: 'Document file in S3 not found' } };
        return Promise.reject(Object.assign(new Error('404'), { response }));
      }
      return Promise.resolve({ data: new Blob(['pdf']) });
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const download = () => {
    renderWithProviders(<MedicalRecordPreviewDrawer open record={record} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Download document' }));
  };

  it('saves the file under its own name without opening a tab', async () => {
    download();
    await waitFor(() => expect(saved).toEqual([{ href: 'blob:file', download: 'blood report.pdf', target: '' }]));
    expect(api.get).toHaveBeenCalledWith('medical-records/rec-1/file', { responseType: 'blob' });
    expect(window.open).not.toHaveBeenCalled();
  });

  it('shows why a download failed', async () => {
    failFile = true;
    download();
    expect(await screen.findByText('Document file in S3 not found')).toBeInTheDocument();
    expect(saved).toEqual([]);
    expect(window.open).not.toHaveBeenCalled();
  });
});
