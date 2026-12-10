import RequestError from '../../components/ui/RequestError';
import { useState, useEffect, useRef } from 'react';
import {
  Search,
  MapPin,
  Package,
  Map as MapIcon,
  List as ListIcon,
  AlertCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { getAvailableMedicines } from '../../api/ngo.api';
import { getMyRequirements } from '../../api/requirement.api';
import { createClaim } from '../../api/claim.api';
import MapViewSwitch from '../../components/maps/MapViewSwitch';
import RadiusSelector from '../../components/matching/RadiusSelector';
import DistanceBadge from '../../components/matching/DistanceBadge';
import MatchBadge from '../../components/matching/MatchBadge';
import ExpiryCountdown from '../../components/common/ExpiryCountdown';
import ItemSelectList from '../../components/matching/ItemSelectList';
import usePublicConfig from '../../hooks/usePublicConfig';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';

export default function NgoFindMedicines() {
  const { user } = useAuth();
  const { config } = usePublicConfig();
  const configuredRadii = Array.isArray(config?.geoRadiiKm) ? config.geoRadiiKm : [];
  const defaultRadius =
    config?.defaultRadiusKm ??
    (configuredRadii.includes(10) ? 10 : configuredRadii[0]) ??
    10;

  const [selectedRadiusKm, setSelectedRadiusKm] = useState(null);
  const radiusKm = selectedRadiusKm ?? defaultRadius;
  const maxRadius =
    configuredRadii.length > 0 ? Math.max(...configuredRadii) : (config?.maxRadiusKm || 500);
  const setRadiusKm = setSelectedRadiusKm;
  const [search, setSearch] = useState('');
  const requestSequence = useRef(0);
  useEffect(() => () => { requestSequence.current += 1; }, []);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState([]);
  const [total, setTotal] = useState(0);
  const [selectedDonationId, setSelectedDonationId] = useState(null);
  const [mobileView, setMobileView] = useState('list');
  const cardRefs = useRef({});

  // Request modal state
  const [requestModalOpen, setRequestModalOpen] = useState(false);
  const [targetDonation, setTargetDonation] = useState(null);
  const [selectedMedicineIds, setSelectedMedicineIds] = useState([]);
  const [linkedReqId, setLinkedReqId] = useState('');
  const [openReqs, setOpenReqs] = useState([]);
  const [requestMessage, setRequestMessage] = useState('');
  const [submittingClaim, setSubmittingClaim] = useState(false);

  // Fallback coordinates from organization
  const defaultCenter = {
    lat: user?.organizationId?.location?.coordinates?.[1] || 19.076,
    lng: user?.organizationId?.location?.coordinates?.[0] || 72.8777,
  };

  useEffect(() => {
    fetchAvailable();
  }, [radiusKm, search]);

  const fetchAvailable = async () => {
    const request = ++requestSequence.current;
    setLoading(true);
    setError(null);
    try {
      const res = await getAvailableMedicines({
        radiusKm,
        search: search.trim() || undefined,
        limit: 20,
      });
      if (request !== requestSequence.current) return;
      setResults(res.data?.donations || []);
      setTotal(res.data?.total || 0);
    } catch (err) {
      if (request !== requestSequence.current) return;
      setError(err.response?.data?.message || 'The request failed. Please try again.');
    } finally {
      if (request === requestSequence.current) setLoading(false);
    }
  };

  const openRequestModal = async (donation) => {
    setTargetDonation(donation);
    setRequestMessage('');
    setLinkedReqId('');

    // Pre-select all available items in this donation
    const viable = (donation.items || []).filter(
      (m) => m.status === 'approved' && !m.reservation
    );
    setSelectedMedicineIds(viable.map((m) => m._id));
    setRequestModalOpen(true);

    try {
      const reqRes = await getMyRequirements({ status: 'open', limit: 20 });
      setOpenReqs(reqRes.data?.requirements || []);
    } catch (_err) {
      // Non-blocking
    }
  };

  const handleSubmitClaim = async (e) => {
    e.preventDefault();
    if (!targetDonation) return;
    if (selectedMedicineIds.length === 0) {
      toast.error('Please select at least 1 medicine to request.');
      return;
    }

    setSubmittingClaim(true);
    try {
      await createClaim({
        donationId: targetDonation._id,
        medicineIds: selectedMedicineIds,
        requirementId: linkedReqId || undefined,
        message: requestMessage.trim(),
      });
      toast.success('Medicine claim submitted! Donor will be notified.');
      setRequestModalOpen(false);
      fetchAvailable();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit claim.');
    } finally {
      setSubmittingClaim(false);
    }
  };

  const handleSelectDonation = (markerOrDonation) => {
    if (!markerOrDonation) {
      setSelectedDonationId(null);
      return;
    }
    const id = markerOrDonation.id || markerOrDonation._id;
    setSelectedDonationId(id);
    const el = cardRefs.current[id];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  // Prepare Map markers with rounded approximate coordinates (~1 km grid; never exact)
  const mapMarkers = (error || loading ? [] : results).map((d) => ({
    id: d._id,
    lat: d.location?.lat,
    lng: d.location?.lng,
    label: `Donation ${d.donationCode}`,
    sublabel: `${d.city || 'Nearby area'} (${d.items?.length || 0} medicines)`,
    type: 'donation-approximate',
    data: d,
  }));

  const activeAvailableItems = (targetDonation?.items || []).filter(
    (m) => m.status === 'approved' && !m.reservation
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Find Available Medicines
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Discover verified, sealed medicines approved for donation within your healthcare delivery radius.
          </p>
        </div>

        <RadiusSelector value={radiusKm} onChange={setRadiusKm} radii={configuredRadii} />
      </div>

      {/* Search & Radius Info */}
      <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by medicine name, generic name, or therapeutic class..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-sm bg-transparent rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 w-full sm:w-auto justify-end px-2">
          <MapPin className="w-3.5 h-3.5 text-primary-700" />
          <span>Radius: <strong>{radiusKm} km</strong></span>
        </div>
      </div>

      {/* Mobile List / Map Switcher */}
      <div className="flex lg:hidden rounded-xl bg-slate-100 p-1 border border-slate-200">
        <button
          type="button"
          onClick={() => setMobileView('list')}
          className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
            mobileView === 'list' ? 'bg-white text-[#0F766E] shadow-xs' : 'text-slate-600'
          }`}
        >
          <ListIcon size={14} />
          <span>List ({loading || error ? '—' : total})</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileView('map')}
          className={`flex-1 min-h-[40px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
            mobileView === 'map' ? 'bg-white text-[#0F766E] shadow-xs' : 'text-slate-600'
          }`}
        >
          <MapIcon size={14} />
          <span>Map</span>
        </button>
      </div>

      {/* Main Grid: Map & Donation Results */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Map View */}
        <div
          className={`lg:col-span-5 lg:order-1 lg:sticky lg:top-6 ${
            mobileView === 'map' ? 'block' : 'hidden lg:block'
          }`}
        >
          <MapViewSwitch
            origin={defaultCenter}
            originLabel="Your Organization"
            radiusKm={radiusKm}
            markers={mapMarkers}
            selectedId={selectedDonationId}
            onSelectMarker={handleSelectDonation}
            height="h-[420px] sm:h-[460px]"
            ariaLabel="Approximate available donations map"
            renderPopupContent={(marker) => {
              const d = marker.data;
              return (
                <div className="space-y-2 text-xs">
                  <div>
                    <p className="font-mono font-semibold text-slate-900">Donation {d.donationCode}</p>
                    <p className="text-[11px] text-slate-600">
                      {d.city || 'Nearby area'} • {d.items?.length || 0} medicines
                    </p>
                    {d.distanceKm !== undefined && (
                      <p className="text-[11px] font-medium text-[#0F766E] mt-0.5">
                        ~{d.distanceKm.toFixed(1)} km away
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openRequestModal(d)}
                    className="w-full py-1.5 px-2.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-[11px] transition-colors"
                  >
                    Request Items
                  </button>
                </div>
              );
            }}
          />
          <p className="text-xs text-slate-500 mt-2 px-1 text-center">
            Approximate location (~1 km grid). Exact pickup address is disclosed upon match acceptance.
          </p>
        </div>

        {/* Results List */}
        <div
          className={`lg:col-span-7 lg:order-2 space-y-4 ${
            mobileView === 'list' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-500 px-1 font-semibold ">
            <span>Available Donations ({loading || error ? '—' : total})</span>
            <span>Ranked by Matching Score</span>
          </div>

          {loading ? (
            <div className="py-24 flex flex-col items-center justify-center gap-2 text-text-muted">
              <Spinner size="lg" />
              <span className="text-xs">Scanning verified inventory within {radiusKm} km...</span>
            </div>
          ) : error ? (
            <RequestError title="Unable to load available medicines" message={error} onRetry={fetchAvailable} />
          ) : results.length === 0 ? (
            (() => {
              const nextRadius = configuredRadii.find((r) => Number(r) > Number(radiusKm));
              return (
                <EmptyState
                  icon={Package}
                  title={`No Medicines Available within ${radiusKm} km`}
                  description={`No approved donations found within ${radiusKm} km. Try expanding your search radius up to ${maxRadius} km.`}
                  action={
                    Number(radiusKm) < Number(maxRadius) ? (
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {nextRadius && Number(nextRadius) < Number(maxRadius) && (
                          <Button size="sm" variant="primary" onClick={() => setRadiusKm(nextRadius)}>
                            Search {nextRadius} km
                          </Button>
                        )}
                        <Button size="sm" variant="outline" onClick={() => setRadiusKm(maxRadius)}>
                          Expand to {maxRadius} km
                        </Button>
                      </div>
                    ) : null
                  }
                />
              );
            })()
          ) : (
            <div className="space-y-4">
              {results.map((d) => {
                const isSelected = String(selectedDonationId) === String(d._id);
                return (
                <div
                  key={d._id}
                  ref={(el) => {
                    if (el) cardRefs.current[d._id] = el;
                  }}
                  onClick={() => setSelectedDonationId(d._id)}
                  className={`bg-white rounded-xl p-4 sm:p-5 shadow-xs hover:shadow-sm transition space-y-3 cursor-pointer ${
                    isSelected
                      ? 'border-2 border-[#0F766E] ring-2 ring-[#0F766E]/10'
                      : 'border border-slate-200'
                  }`}
                >
                  {/* Donation Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded">
                          {d.donationCode}
                        </span>
                        <DistanceBadge distanceKm={d.distanceKm} />
                        {d.bestMatchScore > 0 && (
                          <MatchBadge
                            score={d.bestMatchScore}
                            reasons={d.matchReasons}
                          />
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        Approximate Area: <strong className="text-slate-700">{d.city}</strong>
                      </p>
                    </div>

                    <Button
                      size="sm"
                      variant="primary"
                      className="bg-primary-700 hover:bg-primary-800 font-semibold"
                      onClick={() => openRequestModal(d)}
                    >
                      Request Items
                    </Button>
                  </div>

                  {/* Medicines List in this donation */}
                  <div className="divide-y divide-slate-100 bg-slate-50/60 rounded-xl p-3 border border-slate-100 space-y-2">
                    <span className="text-xs font-semibold text-slate-500  block">
                      Approved Viable Medicines ({d.items?.length || 0})
                    </span>

                    {d.items?.map((item) => (
                      <div key={item._id} className="pt-2 flex items-center justify-between text-xs">
                        <div className="min-w-0 pr-2">
                          <h4 className="font-semibold text-slate-900 truncate">{item.name}</h4>
                          {item.genericName && (
                            <p className="text-xs text-slate-500 truncate">{item.genericName}</p>
                          )}
                          <div className="flex items-center gap-2 mt-1 text-xs">
                            <ExpiryCountdown
                              daysLeft={item.daysLeft}
                              expiryDate={item.expiryDate}
                              expiryLabel={item.expiryLabel}
                              isExpired={item.isExpired}
                              compact
                            />
                            {item.matchScore > 0 && (
                              <span className="text-xs font-semibold text-teal-700 bg-teal-50 px-1.5 py-0.2 rounded">
                                {item.matchScore}% Match
                              </span>
                            )}
                          </div>
                        </div>

                        <span className="font-semibold text-slate-800 bg-white border border-slate-200 px-2.5 py-1 rounded-md text-xs shrink-0">
                          {item.quantity} {item.unit || 'units'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Claim / Request Modal */}
      <Modal
        isOpen={requestModalOpen}
        onClose={() => setRequestModalOpen(false)}
        title={targetDonation ? `Request Medicines (${targetDonation.donationCode})` : 'Request Medicines'}
      >
        <form onSubmit={handleSubmitClaim} className="space-y-4">
          <p className="text-xs text-slate-600">
            Select the medicine items you require. The donor will receive your request and can accept to unlock mutual collection coordinates.
          </p>

          {activeAvailableItems.length > 0 ? (
            <ItemSelectList
              items={activeAvailableItems}
              selectedIds={selectedMedicineIds}
              onChange={setSelectedMedicineIds}
            />
          ) : (
            <p className="text-xs text-slate-500 italic p-3 bg-slate-50 rounded">
              No unreserved items available in this donation.
            </p>
          )}

          {/* Link to Open Clinic Requirement */}
          {openReqs.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700  mb-1.5">
                Link to Clinic Requirement (Optional)
              </label>
              <select
                aria-label="Link to NGO requirement"
                value={linkedReqId}
                onChange={(e) => setLinkedReqId(e.target.value)}
                className="w-full text-xs border border-slate-300 rounded-lg p-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                <option value="">-- No specific requirement (General Stock) --</option>
                {openReqs.map((req) => (
                  <option key={req._id} value={req._id}>
                    {req.medicineName} ({req.fulfilledQuantity || 0}/{req.quantityNeeded} {req.unit}) - {req.urgency}
                  </option>
                ))}
              </select>
              <span className="text-xs text-text-muted block mt-1">
                If selected, accepting this claim will automatically credit fulfilled quantities toward this requirement.
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700  mb-1.5">
              Message / Pickup Availability
            </label>
            <textarea
              rows={2}
              maxLength={300}
              placeholder="e.g. We can send a clinic representative to collect these items on Wednesday afternoon..."
              value={requestMessage}
              onChange={(e) => setRequestMessage(e.target.value)}
              className="w-full text-xs border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
            <span className="text-xs text-text-muted block text-right">
              {requestMessage.length}/300 characters
            </span>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRequestModalOpen(false)}
              disabled={submittingClaim}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              className="bg-primary-700 hover:bg-primary-800"
              disabled={submittingClaim || selectedMedicineIds.length === 0}
            >
              {submittingClaim ? 'Submitting Request...' : 'Submit Claim Request'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
