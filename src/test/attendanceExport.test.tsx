import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AdminAttendancePage from '../pages/attendance/AdminAttendancePage';
import api from '../utils/api';
import { renderWithProviders } from './renderWithProviders';

vi.mock('../utils/api', () => {
  const fn = vi.fn();
  (fn as unknown as { get: ReturnType<typeof vi.fn> }).get = vi.fn();
  (fn as unknown as { post: ReturnType<typeof vi.fn> }).post = vi.fn();
  (fn as unknown as { patch: ReturnType<typeof vi.fn> }).patch = vi.fn();
  (fn as unknown as { delete: ReturnType<typeof vi.fn> }).delete = vi.fn();
  return { default: fn };
});

describe('Attendance CSV Export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem('adminRole', 'SUPER_ADMIN');
    localStorage.setItem('adminToken', 'test-jwt-token');

    vi.mocked(api.get).mockImplementation((url: string) => {
      if (url === 'attendance/admin/export') {
        return Promise.resolve({
          data: new Blob(['Date,User Name\n2026-12-03,Dr. Test'], { type: 'text/csv' }),
          headers: {
            'content-disposition': 'attachment; filename=attendance_report_test.csv',
          },
        });
      }
      if (url === 'attendance/admin/dashboard') {
        return Promise.resolve({ data: { data: {} } });
      }
      if (url === 'attendance/admin/records') {
        return Promise.resolve({ data: { data: { records: [], total: 0 } } });
      }
      return Promise.resolve({ data: { data: [] } });
    });
  });

  it('downloads CSV via authenticated axios blob request instead of unauthenticated window.open', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const createUrlSpy = vi
      .spyOn(window.URL, 'createObjectURL')
      .mockReturnValue('blob:http://localhost:5173/csv-1');
    const revokeUrlSpy = vi.spyOn(window.URL, 'revokeObjectURL').mockImplementation(() => {});

    renderWithProviders(<AdminAttendancePage />);

    const exportButtons = await screen.findAllByRole('button', { name: /export csv/i });
    expect(exportButtons.length).toBeGreaterThan(0);

    fireEvent.click(exportButtons[0]!);

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(
        'attendance/admin/export',
        expect.objectContaining({
          responseType: 'blob',
          params: expect.objectContaining({
            startDate: expect.any(String),
            endDate: expect.any(String),
          }),
        }),
      );
    });

    expect(openSpy).not.toHaveBeenCalled();
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:http://localhost:5173/csv-1');
  });
});

