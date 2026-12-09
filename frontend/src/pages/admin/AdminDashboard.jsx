import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ArrowRight,
  Activity,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import Card from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';
import PageHeader from '../../components/layout/PageHeader';
import { getAdminOverview } from '../../api/admin.api';
import { getExpirySummary } from '../../api/expiry.api';

export default function AdminDashboard() {
  const { user } = useAuth();
  const [overview, setOverview] = useState(null);
  const [expirySummary, setExpirySummary] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      getAdminOverview().catch(() => null),
      getExpirySummary().catch(() => null),
    ])
      .then(([overviewRes, expiryRes]) => {
        if (overviewRes?.data) setOverview(overviewRes.data);
        if (expiryRes?.data) setExpirySummary(expiryRes.data);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] gap-3">
        <Spinner size="lg" />
        <p className="text-xs text-[#737373]">Loading administration overview</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Administration overview"
        subtitle={`Signed in as ${user?.name || 'Admin'}. Review organization applications, pharmacist licenses, and platform audit logs.`}
        action={
          <div className="flex items-center gap-2">
            <Link to="/admin/audit">
              <Button variant="outline" size="md">
                Audit trail
              </Button>
            </Link>
            <Link to="/admin/analytics">
              <Button variant="primary" size="md">
                Analytics
                <ArrowRight size={15} strokeWidth={1.5} />
              </Button>
            </Link>
          </div>
        }
      />

      {overview?.donationsAwaitingVerification > 0 && overview?.approvedPharmacists === 0 && (
        <div
          role="alert"
          className="p-4 sm:p-5 rounded-xl bg-[#FFFBEB] border border-[#B45309]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-white border border-[#B45309]/25 text-[#B45309] flex items-center justify-center shrink-0">
              <AlertTriangle size={18} strokeWidth={1.5} />
            </div>
            <div>
              <h3 className="text-sm font-medium text-[#92400E]">
                {overview.donationsAwaitingVerification} donation{overview.donationsAwaitingVerification > 1 ? 's' : ''} waiting but no approved pharmacist
              </h3>
              <p className="text-xs text-[#92400E]/90 mt-0.5">
                Approve a licensed pharmacist so submitted donations can be verified and released to NGOs.
              </p>
            </div>
          </div>
          <Link to="/admin/pharmacists" className="shrink-0">
            <Button variant="primary" size="sm">
              Review pharmacists
            </Button>
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <Link to="/admin/verification" className="block">
          <StatCard
            title="Awaiting verification"
            value={overview?.donationsAwaitingVerification ?? 0}
            description={
              overview?.oldestWaitingHours
                ? `Oldest waiting ${overview.oldestWaitingHours}h`
                : 'Queue clear'
            }
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>

        <Link to="/admin/organizations?status=pending" className="block">
          <StatCard
            title="Pending organizations"
            value={overview?.pendingOrganizations ?? 0}
            description="Awaiting review"
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>

        <Link to="/admin/organizations?status=verified" className="block">
          <StatCard
            title="Verified organizations"
            value={overview?.verifiedOrganizations ?? 0}
            description="Active clinics & NGOs"
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>

        <Link to="/admin/pharmacists?status=pending" className="block">
          <StatCard
            title="Pending pharmacists"
            value={overview?.pendingPharmacists ?? 0}
            description="License review"
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>

        <Link to="/admin/expiry?priority=critical" className="block">
          <StatCard
            title="Critical expiring"
            value={expirySummary?.critical ?? 0}
            description="≤ 30 days remaining"
            className="h-full hover:border-neutral-900/20 transition-colors"
          />
        </Link>

        <StatCard
          title="Total donors"
          value={overview?.totalDonors ?? 0}
          description={`From ${overview?.totalUsers ?? 0} users`}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          <Card className="p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-900/8">
              <h3 className="text-base font-medium text-[#171717]">
                Organization verification queue
              </h3>
              <Link to="/admin/organizations" className="text-xs font-medium text-[#0F766E] hover:underline flex items-center gap-1">
                View all
                <ArrowRight size={13} strokeWidth={1.5} />
              </Link>
            </div>

            {overview?.pendingOrganizations > 0 ? (
              <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#B45309]/20 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-white border border-[#B45309]/20 text-[#B45309] flex items-center justify-center font-medium tabular-nums">
                    {overview.pendingOrganizations}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[#92400E]">
                      Organizations pending review
                    </p>
                    <p className="text-xs text-[#92400E]/85">
                      Registration certificates and clinic licenses require verification.
                    </p>
                  </div>
                </div>
                <Link to="/admin/organizations?status=pending">
                  <Button variant="primary" size="sm">
                    Review queue
                  </Button>
                </Link>
              </div>
            ) : (
              <EmptyState
                icon={CheckCircle2}
                title="All organizations reviewed"
                description="No organization profiles are pending review."
              />
            )}
          </Card>

          <Card className="p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-900/8">
              <h3 className="text-base font-medium text-[#171717]">
                Pharmacist licensing queue
              </h3>
              <Link to="/admin/pharmacists" className="text-xs font-medium text-[#0F766E] hover:underline flex items-center gap-1">
                View all
                <ArrowRight size={13} strokeWidth={1.5} />
              </Link>
            </div>

            {overview?.pendingPharmacists > 0 ? (
              <div className="p-4 rounded-xl bg-[#F0FDFA] border border-[#0F766E]/20 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-white border border-[#0F766E]/20 text-[#0F766E] flex items-center justify-center font-medium tabular-nums">
                    {overview.pendingPharmacists}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[#171717]">
                      Pharmacists awaiting approval
                    </p>
                    <p className="text-xs text-[#525252]">
                      Verify state registration numbers and pharmacy affiliations.
                    </p>
                  </div>
                </div>
                <Link to="/admin/pharmacists?status=pending">
                  <Button variant="primary" size="sm">
                    Review licenses
                  </Button>
                </Link>
              </div>
            ) : (
              <EmptyState
                icon={CheckCircle2}
                title="All pharmacists reviewed"
                description="No pharmacist accounts are pending review."
              />
            )}
          </Card>
        </div>

        <div className="lg:col-span-5">
          <Card className="p-6">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-900/8 mb-4">
              <h3 className="text-base font-medium text-[#171717]">Recent platform events</h3>
              <Link to="/admin/audit" className="text-xs font-medium text-[#0F766E] hover:underline">
                Full log
              </Link>
            </div>

            {!overview?.recentActivity || overview.recentActivity.length === 0 ? (
              <EmptyState
                icon={Activity}
                title="No events recorded"
                description="Platform activity will appear here."
              />
            ) : (
              <div className="space-y-2.5">
                {overview.recentActivity.map((log) => (
                  <div
                    key={log._id}
                    className="p-3 rounded-lg bg-[#FAFAFA] border border-neutral-900/8 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="custody-stamp font-medium text-[#171717] truncate">
                        {log.action}
                      </span>
                      <span className="custody-stamp text-xs text-[#737373] shrink-0">
                        {new Date(log.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-[#525252] truncate">
                      {log.userId?.name || 'System'} ({log.userId?.role || 'system'})
                    </p>
                    {log.meta && Object.keys(log.meta).length > 0 && (
                      <p className="custody-stamp text-xs text-[#737373] truncate">
                        {JSON.stringify(log.meta)}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
