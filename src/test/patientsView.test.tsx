import { fireEvent, render, screen } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { MemoryRouter, Route, Routes, useParams } from 'react-router';
import { expect, it, vi } from 'vitest';

import Patients from '../pages/Patients';
import api from '../utils/api';
import { pagedAnswer } from './paged';

vi.mock('../utils/api');
vi.mock('../context/PermissionContext', () => ({
  usePermission: () => ({
    canView: () => true,
    canCreate: () => true,
    canUpdate: () => true,
    canDelete: () => true,
    canManage: () => true,
  }),
}));

const Profile = () => <p>Profile of {useParams().patientId}</p>;

it('opens the patient profile page from the View button', async () => {
  const patient = { id: 'p1', name: 'Demo Patient', patient_id: 'PA_001', status: 'ACTIVE' };
  vi.mocked(api.get).mockImplementation((url: string) =>
    Promise.resolve({ data: url === 'patients' ? pagedAnswer([patient], {}) : [] }),
  );
  render(
    <AntApp>
      <MemoryRouter initialEntries={['/patients']}>
        <Routes>
          <Route path="/patients" element={<Patients />} />
          <Route path="/patients/:patientId" element={<Profile />} />
        </Routes>
      </MemoryRouter>
    </AntApp>,
  );

  fireEvent.click((await screen.findAllByTitle('View'))[0]!);
  expect(await screen.findByText('Profile of p1')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
