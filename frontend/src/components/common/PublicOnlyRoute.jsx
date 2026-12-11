import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth, getDashboardPathForUser } from '../../context/AuthContext';
import Spinner from '../ui/Spinner';

/**
 * Route wrapper that prevents authenticated users from visiting public-only routes
 * like /login or /register, redirecting them automatically to ?next= (if safe internal path) or their dashboard.
 */
export default function PublicOnlyRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#FAFAFA]">
        <Spinner size="lg" />
      </div>
    );
  }

  if (user) {
    const searchParams = new URLSearchParams(location.search || '');
    const stateFrom = location.state?.from
      ? `${location.state.from.pathname || ''}${location.state.from.search || ''}`
      : '';
    const rawNext = searchParams.get('next') || stateFrom || '';
    const safeNext =
      rawNext.startsWith('/') && !rawNext.startsWith('//') && !rawNext.startsWith('/\\')
        ? rawNext
        : '';
    return <Navigate to={safeNext || getDashboardPathForUser(user)} replace />;
  }

  return <Outlet />;
}

