import { Link } from 'react-router-dom';
import { ShieldX, ArrowLeft, Home } from 'lucide-react';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { useAuth, getDashboardPathForUser } from '../../context/AuthContext';

export default function Unauthorized() {
  const { user } = useAuth();
  const dashboardPath = getDashboardPathForUser(user);

  return (
    <div className="min-h-[75vh] flex items-center justify-center p-4">
      <Card className="max-w-md w-full text-center p-8">
        <div className="w-12 h-12 rounded-xl bg-[#FEF2F2] text-[#DC2626] border border-[#DC2626]/20 flex items-center justify-center mx-auto mb-4">
          <ShieldX size={22} strokeWidth={1.5} />
        </div>

        <span className="custody-stamp text-xs text-[#DC2626]">403 Forbidden</span>

        <h2 className="text-2xl font-medium text-[#171717] mt-1.5 mb-2">
          Unauthorized access
        </h2>

        <p className="text-sm text-[#525252] leading-relaxed mb-6">
          Your current role (
          <strong className="font-medium text-[#171717] capitalize">{user?.role || 'Guest'}</strong>
          ) does not have permission to open this view.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link to={dashboardPath} className="w-full sm:w-auto">
            <Button variant="primary" size="md" className="w-full">
              <Home size={16} strokeWidth={1.5} />
              <span>Go to dashboard</span>
            </Button>
          </Link>
          <Link to="/" className="w-full sm:w-auto">
            <Button variant="outline" size="md" className="w-full">
              <ArrowLeft size={16} strokeWidth={1.5} />
              <span>Home</span>
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}
