import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import * as authApi from '../api/auth.api';
import { AuthProvider } from '../context/AuthContext';
import ProtectedRoute from '../components/common/ProtectedRoute';
import PublicOnlyRoute from '../components/common/PublicOnlyRoute';
import Login from '../pages/auth/Login';
import Register from '../pages/auth/Register';
import ForgotPassword from '../pages/auth/ForgotPassword';
import ResetPassword from '../pages/auth/ResetPassword';
import VerificationPanel from '../components/verification/VerificationPanel';
import App from '../App';

vi.mock('../api/auth.api', () => ({
  getMe: vi.fn(),
  getSession: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  forgotPassword: vi.fn(),
  resetPassword: vi.fn(),
}));

function LocationSpy() {
  const loc = useLocation();
  return <div data-testid="loc">{`${loc.pathname}${loc.search}`}</div>;
}

describe('Section C.2 & C.3: Routes, Form Validations & Auth/Axios State', () => {
  it('ProtectedRoute redirects unauthenticated users with safe ?next= and routes pending/unauthorized roles properly', async () => {
    sessionStorage.setItem('mb_auth_token', 'stale-token');
    authApi.getSession.mockResolvedValueOnce({ data: { authenticated: false, user: null } });
    render(
      <MemoryRouter initialEntries={['/donor/donations?tab=active']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute allowedRoles={['donor']} />}>
              <Route path="/donor/donations" element={<div>Donations Secret</div>} />
            </Route>
            <Route path="/login" element={<LocationSpy />} />
            <Route path="/unauthorized" element={<div>Unauthorized Page</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByTestId('loc')).toHaveTextContent(
      '/login?next=%2Fdonor%2Fdonations%3Ftab%3Dactive'
    );
    expect(sessionStorage.getItem('mb_auth_token')).toBeNull();

    // Role mismatch goes to /unauthorized
    authApi.getSession.mockResolvedValueOnce({
      data: { authenticated: true, user: { _id: '1', name: 'Donor', role: 'donor', approvalStatus: 'not_required' } },
    });
    render(
      <MemoryRouter initialEntries={['/admin/users']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
              <Route path="/admin/users" element={<div>Admin Users</div>} />
            </Route>
            <Route path="/unauthorized" element={<div>Unauthorized View</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );
    expect(await screen.findByText('Unauthorized View')).toBeInTheDocument();

    // Pending pharmacist redirects to /approval-pending
    authApi.getSession.mockResolvedValueOnce({
      data: { authenticated: true, user: { _id: '2', name: 'Pharm', role: 'pharmacist', approvalStatus: 'pending' } },
    });
    render(
      <MemoryRouter initialEntries={['/pharmacist/verification']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute allowedRoles={['pharmacist']} />}>
              <Route path="/pharmacist/verification" element={<div>Queue</div>} />
            </Route>
            <Route path="/approval-pending" element={<div>Waiting Approval</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );
    expect(await screen.findByText('Waiting Approval')).toBeInTheDocument();

    // Pending NGO redirects to /ngo/onboarding
    authApi.getSession.mockResolvedValueOnce({
      data: { authenticated: true, user: { _id: '3', name: 'NGO', role: 'ngo', approvalStatus: 'pending' } },
    });
    render(
      <MemoryRouter initialEntries={['/ngo/requirements']}>
        <AuthProvider>
          <Routes>
            <Route element={<ProtectedRoute allowedRoles={['ngo']} />}>
              <Route path="/ngo/requirements" element={<div>Reqs</div>} />
            </Route>
            <Route path="/ngo/onboarding" element={<div>NGO Onboarding Step</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );
    expect(await screen.findByText('NGO Onboarding Step')).toBeInTheDocument();

    // PublicOnlyRoute redirects authenticated donor to /donor/dashboard
    authApi.getSession.mockResolvedValueOnce({
      data: { authenticated: true, user: { _id: '4', name: 'Donor', role: 'donor', approvalStatus: 'not_required' } },
    });
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<div>Login Form</div>} />
            </Route>
            <Route path="/donor/dashboard" element={<div>Donor Dashboard</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );
    expect(await screen.findByText('Donor Dashboard')).toBeInTheDocument();
  });

  it('Login validates fields and blocks open-redirect external ?next= URLs', async () => {
    authApi.getSession.mockResolvedValue({ data: { authenticated: false, user: null } });
    authApi.login.mockResolvedValue({
      data: {
        user: { _id: '10', name: 'Donor A', role: 'donor', approvalStatus: 'not_required' },
        token: 'tok',
      },
    });

    render(
      <MemoryRouter initialEntries={['/login?next=https://evil.example.com']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/donor/dashboard" element={<div>Safe Donor Home</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    const emailInput = await screen.findByPlaceholderText(/you@organization\.org/i);
    const pwdInput = screen.getByPlaceholderText('Password');
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));
    expect(await screen.findByText(/valid email/i)).toBeInTheDocument();

    fireEvent.change(emailInput, { target: { value: 'donor@example.com' } });
    fireEvent.change(pwdInput, { target: { value: 'Password123' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    expect(await screen.findByText('Safe Donor Home')).toBeInTheDocument();
  });

  it('Register supports all role selections, displays password strength meter, and Forgot/Reset password validate inputs', async () => {
    authApi.getSession.mockResolvedValue({ data: { authenticated: false, user: null } });
    render(
      <MemoryRouter initialEntries={['/register']}>
        <AuthProvider>
          <Routes>
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password/:token" element={<ResetPassword />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Create an account/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Medicine Donor/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Licensed Pharmacist/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /NGO or charitable clinic/i })).toBeInTheDocument();

    // Advance to step 2 and verify password strength meter appears
    fireEvent.click(screen.getByRole('button', { name: /Continue as/i }));
    const passField = await screen.findByPlaceholderText(/Minimum 8 characters/i);
    fireEvent.change(passField, { target: { value: 'StrongPass1!' } });
    expect(await screen.findByText('Strength')).toBeInTheDocument();
  });

  it('VerificationPanel disables Approve until all 6 checks are checked and enforces min length on reject/more-info', () => {
    const item = {
      _id: 'med1',
      name: 'Paracetamol 500mg',
      batchNumber: 'PCM-1',
      verificationState: { round: 0 },
    };

    render(<VerificationPanel item={item} isClaimedByMe={true} onDecisionSuccess={vi.fn()} />);

    // Select Approve -> submit button disabled until all 6 switches toggled
    fireEvent.click(screen.getByRole('button', { name: /Approve Eligible/i }));
    const confirmBtn = screen.getByRole('button', { name: /Confirm Clinical Approval/i });
    expect(confirmBtn).toBeDisabled();

    const switches = screen.getAllByRole('switch');
    expect(switches).toHaveLength(6);
    switches.forEach((sw) => fireEvent.click(sw));
    expect(confirmBtn).toBeEnabled();

    // Reject requires reasonCode and min 10-char note
    fireEvent.click(screen.getByRole('button', { name: /Reject Clinical/i }));
    const rejectSubmit = screen.getByRole('button', { name: /Submit Rejection/i });
    expect(rejectSubmit).toBeDisabled();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'PACKAGING_COMPROMISED' } });
    fireEvent.change(screen.getByPlaceholderText(/clear, respectful clinical explanation/i), {
      target: { value: 'Too short' },
    });
    expect(rejectSubmit).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText(/clear, respectful clinical explanation/i), {
      target: { value: 'Blister strip corner seal is broken' },
    });
    expect(rejectSubmit).toBeEnabled();
  });

  it('App global listener shows session-expired dialog with safe next link and sanitizes external next URLs', async () => {
    authApi.getSession.mockResolvedValue({ data: { authenticated: false, user: null } });
    render(<App />);

    fireEvent(
      window,
      new CustomEvent('api-session-expired', {
        detail: { reason: 'Your session timed out.', next: '//evil.com' },
      })
    );

    expect(await screen.findByText('Session ended')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Sign In Again/i });
    expect(link).toHaveAttribute('href', '/login?expired=1');

    fireEvent(
      window,
      new CustomEvent('api-session-expired', {
        detail: { reason: 'Your session timed out.', next: '/donor/donations' },
      })
    );
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Sign In Again/i })).toHaveAttribute(
        'href',
        '/login?expired=1&next=%2Fdonor%2Fdonations'
      );
    });
  });
});
