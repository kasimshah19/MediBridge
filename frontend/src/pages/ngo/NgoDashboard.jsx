import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  FilePlus,
  Search,
  HeartHandshake,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import RequestError from '../../components/ui/RequestError';
import { useAuth } from '../../context/AuthContext';
import { getNgoSummary } from '../../api/ngo.api';
import Card from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import PageHeader from '../../components/layout/PageHeader';
import ClaimStatusBadge from '../../components/matching/ClaimStatusBadge';

export default function NgoDashboard() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchSummary();
  }, []);

  const fetchSummary = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getNgoSummary();
      setSummary(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Clinic summary could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  const orgName =
    user?.organizationId?.name || user?.ngoContact?.organizationName || 'Healthcare Organization';

  return (
    <div className="space-y-6">
      <PageHeader
        title={orgName}
        subtitle={`Signed in as ${user?.name || 'Representative'} (${user?.ngoContact?.designation || 'Representative'}). Discover verified stock within your delivery radius.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/ngo/requirements">
              <Button variant="outline" size="md">
                <FilePlus size={15} strokeWidth={1.5} />
                <span>Post requirement</span>
              </Button>
            </Link>
            <Link to="/ngo/find">
              <Button variant="primary" size="md">
                <Search size={15} strokeWidth={1.5} />
                <span>Find medicines</span>
              </Button>
            </Link>
          </div>
        }
      />

      {loading ? (
        <div className="py-12 flex justify-center">
          <Spinner size="lg" />
        </div>
      ) : error ? (
        <RequestError title="Unable to load clinic summary" message={error} onRetry={fetchSummary} />
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="Open demands"
            value={summary?.openRequirements || 0}
            description="Active clinic requests"
          />
          <StatCard
            title="Fulfilled demands"
            value={summary?.fulfilledRequirements || 0}
            description="Completed requests"
          />
          <StatCard
            title="Pending claims"
            value={summary?.pendingClaims || 0}
            description="Awaiting donor response"
          />
          <StatCard
            title="Confirmed matches"
            value={summary?.acceptedMatches || 0}
            description="Ready for handover"
          />
        </div>
      )}

      {!loading && !error && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6">
          <Card className="p-6 h-full flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-3 border-b border-neutral-900/8">
                <h3 className="text-base font-medium text-[#171717]">
                  Available medicines nearby
                </h3>
                <span className="custody-stamp text-xs px-2 py-0.5 bg-[#F0FDFA] text-[#0F766E] border border-[#0F766E]/20 rounded-md">
                  10 km radius
                </span>
              </div>

              <p className="text-sm text-[#525252] leading-relaxed">
                <strong className="font-medium text-[#171717] tabular-nums">
                  {summary?.availableNearbyCount || 0} approved donations
                </strong>{' '}
                with verified, unexpired items are currently within your clinic delivery radius.
              </p>

              <div className="bg-[#FAFAFA] rounded-xl p-4 border border-neutral-900/8 space-y-2">
                <div className="flex items-center gap-2 text-xs text-[#525252]">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-success shrink-0" />
                  <span>Verified by licensed volunteer pharmacists</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-[#525252]">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-success shrink-0" />
                  <span>Automated screening and compliance checks passed</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-[#525252]">
                  <CheckCircle2 size={15} strokeWidth={1.5} className="text-success shrink-0" />
                  <span>Batch and expiry verification logged</span>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-neutral-900/8">
              <Link to="/ngo/find" className="block">
                <Button variant="primary" size="md" className="w-full">
                  <span>Explore available inventory</span>
                  <ArrowRight size={15} strokeWidth={1.5} />
                </Button>
              </Link>
            </div>
          </Card>
        </div>

        <div className="lg:col-span-6">
          <Card className="p-6 h-full">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-900/8 mb-3">
              <h3 className="text-base font-medium text-[#171717]">
                Recent claims and requests
              </h3>
              <Link to="/ngo/matches" className="text-xs font-medium text-[#0F766E] hover:underline">
                View all ({summary?.pendingClaims || 0})
              </Link>
            </div>

            {summary?.recentClaims && summary.recentClaims.length > 0 ? (
              <div className="divide-y divide-neutral-900/8">
                {summary.recentClaims.map((claim) => (
                  <div key={claim._id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="custody-stamp font-medium text-[#171717]">
                          {claim.claimCode}
                        </span>
                        <ClaimStatusBadge status={claim.status} size="xs" />
                      </div>
                      <p className="text-xs text-text-muted mt-0.5">
                        Donation {claim.donationId?.donationCode || ''} · {claim.donorId?.city || 'Local area'}
                      </p>
                    </div>

                    <Link to="/ngo/matches">
                      <Button size="sm" variant="outline">
                        Details
                      </Button>
                    </Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-text-muted">
                <HeartHandshake size={24} strokeWidth={1.5} className="text-text-muted mx-auto mb-2" />
                <span>No active claims or requests yet</span>
              </div>
            )}
          </Card>
        </div>
      </div>
      )}
    </div>
  );
}
