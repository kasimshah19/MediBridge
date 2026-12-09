import { useState, useEffect, useRef } from 'react';
import {
  Building2,
  MapPin,
  Search,
  Navigation,
  Map as MapIcon,
  List as ListIcon,
  AlertCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { getNearbyOrganizations } from '../../api/geo.api';
import { getMyDonations } from '../../api/donation.api';
import { createClaim } from '../../api/claim.api';
import MapViewSwitch from '../../components/maps/MapViewSwitch';
import LocationPickerSwitch from '../../components/maps/LocationPickerSwitch';
import RadiusSelector from '../../components/matching/RadiusSelector';
import DistanceBadge from '../../components/matching/DistanceBadge';
import ItemSelectList from '../../components/matching/ItemSelectList';
import usePublicConfig from '../../hooks/usePublicConfig';
import {
  watchCurrentIndiaLocation,
  getAccuracyWarning,
} from '../../components/maps/indiaGeo';
import Modal from '../../components/ui/Modal';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import EmptyState from '../../components/ui/EmptyState';

export default function DonorNearby() {
  const { user } = useAuth();
  const { config } = usePublicConfig();
  const configuredRadii = Array.isArray(config?.geoRadiiKm) ? config.geoRadiiKm : [];
  const defaultRadius =
    config?.defaultRadiusKm ??
    (configuredRadii.includes(10) ? 10 : configuredRadii[0]) ??
    10;

  const savedOrigin = {
    lat: user?.location?.coordinates?.[1] || 19.076,
    lng: user?.location?.coordinates?.[0] || 72.8777,
  };

  // Coordinates default to user location or Mumbai
  const [coords, setCoords] = useState(savedOrigin);
  const [originMode, setOriginMode] = useState('saved'); // 'saved' | 'gps' | 'custom'
  const [originLabel, setOriginLabel] = useState('Saved location');
  const [areaPickerOpen, setAreaPickerOpen] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);

  const [selectedRadiusKm, setSelectedRadiusKm] = useState(null);
  const radiusKm = selectedRadiusKm ?? defaultRadius;
  const maxRadius = configuredRadii.length > 0 ? Math.max(...configuredRadii) : (config?.maxRadiusKm || 500);
  const setRadiusKm = setSelectedRadiusKm;
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [organizations, setOrganizations] = useState([]);
  const [nearestOrg, setNearestOrg] = useState(null);
  const [total, setTotal] = useState(0);
  const [selectedOrgId, setSelectedOrgId] = useState(null);
  const [mobileView, setMobileView] = useState('list'); // 'list' | 'map'
  const cardRefs = useRef({});

  // Offer modal state
  const [offerModalOpen, setOfferModalOpen] = useState(false);
  const [targetOrg, setTargetOrg] = useState(null);
  const [approvedDonations, setApprovedDonations] = useState([]);
  const [selectedDonationId, setSelectedDonationId] = useState('');
  const [selectedMedicineIds, setSelectedMedicineIds] = useState([]);
  const [offerMessage, setOfferMessage] = useState('');
  const [submittingOffer, setSubmittingOffer] = useState(false);

  useEffect(() => {
    fetchNearby();
  }, [coords.lat, coords.lng, radiusKm, search]);

  const fetchNearby = async () => {
    setLoading(true);
    try {
      const res = await getNearbyOrganizations({
        lat: coords.lat,
        lng: coords.lng,
        radiusKm,
        search: search.trim() || undefined,
        limit: 50,
      });
      const list = Array.isArray(res.data) ? res.data : res.data?.organizations || [];
      setOrganizations(list);
      setTotal(res.data?.total ?? list.length);
      setNearestOrg(res.data?.nearestOrganization || null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to find nearby organizations.');
    } finally {
      setLoading(false);
    }
  };

  const openOfferModal = async (org) => {
    setTargetOrg(org);
    setOfferMessage('');
    setSelectedMedicineIds([]);
    setOfferModalOpen(true);

    try {
      const res = await getMyDonations({ status: 'approved', limit: 20 });
      const available = res.data?.donations || [];
      setApprovedDonations(available);
      if (available.length > 0) {
        setSelectedDonationId(available[0]._id);
        const viableMeds = (available[0].items || []).filter(
          (m) => m.status === 'approved' && !m.reservation
        );
        setSelectedMedicineIds(viableMeds.map((m) => m._id));
      } else {
        setSelectedDonationId('');
      }
    } catch (_err) {
      toast.error('Failed to load your approved donations.');
    }
  };

  const handleDonationChange = (e) => {
    const donationId = e.target.value;
    setSelectedDonationId(donationId);
    const donation = approvedDonations.find((d) => d._id === donationId);
    if (donation) {
      const viableMeds = (donation.items || []).filter(
        (m) => m.status === 'approved' && !m.reservation
      );
      setSelectedMedicineIds(viableMeds.map((m) => m._id));
    } else {
      setSelectedMedicineIds([]);
    }
  };

  const handleSubmitOffer = async (e) => {
    e.preventDefault();
    if (!selectedDonationId) {
      toast.error('Please select an approved donation to offer.');
      return;
    }
    if (selectedMedicineIds.length === 0) {
      toast.error('Please select at least 1 medicine to offer.');
      return;
    }

    setSubmittingOffer(true);
    try {
      await createClaim({
        donationId: selectedDonationId,
        organizationId: targetOrg._id,
        medicineIds: selectedMedicineIds,
        message: offerMessage.trim(),
      });
      toast.success(`Medicine offer sent to ${targetOrg.name}! ðŸŽ‰`);
      setOfferModalOpen(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit offer.');
    } finally {
      setSubmittingOffer(false);
    }
  };

  const activeDonation = approvedDonations.find((d) => d._id === selectedDonationId);
  const activeAvailableItems = (activeDonation?.items || []).filter(
    (m) => m.status === 'approved' && !m.reservation
  );

  const handleUseCurrentLocation = () => {
    setLocatingGps(true);
    watchCurrentIndiaLocation({
      onSuccess: (next) => {
        setLocatingGps(false);
        setCoords({ lat: next.lat, lng: next.lng });
        setOriginMode('gps');
        const accLabel = next.accuracy ? ` (accuracy ~${next.accuracy} m)` : '';
        setOriginLabel(`Current GPS location${accLabel}`);
        const warn = getAccuracyWarning(next.accuracy);
        if (warn) {
          toast(warn, { icon: '⚠️' });
        } else {
          toast.success('Map centered on your current location');
        }
      },
      onError: (msg) => {
        setLocatingGps(false);
        toast.error(msg);
      },
    });
  };

  const handleSelectOrg = (markerOrOrg) => {
    if (!markerOrOrg) {
      setSelectedOrgId(null);
      return;
    }
    const id = markerOrOrg.id || markerOrOrg._id;
    setSelectedOrgId(id);
    const cardEl = cardRefs.current[id];
    if (cardEl && typeof cardEl.scrollIntoView === 'function') {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  // Markers for Google Maps explorer
  const mapMarkers = organizations.map((org) => ({
    id: org._id,
    lat: org.location?.coordinates?.[1],
    lng: org.location?.coordinates?.[0],
    label: org.name,
    sublabel: `${org.type?.replace(/_/g, ' ') || 'NGO'} • ${org.city}`,
    type: 'organization',
    data: org,
  }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Nearby Healthcare Organizations
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Discover verified NGOs, clinics, and charitable healthcare centers near your location.
          </p>
        </div>

        <RadiusSelector value={radiusKm} onChange={setRadiusKm} radii={configuredRadii} />
      </div>

      {/* Origin Mode Selector + Search Bar */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Origin:</span>
            <button
              type="button"
              onClick={() => {
                setCoords(savedOrigin);
                setOriginMode('saved');
                setOriginLabel('Saved location');
              }}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${
                originMode === 'saved'
                  ? 'bg-teal-50 border-teal-200 text-[#0F766E]'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              Saved location
            </button>
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={locatingGps}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 transition-colors ${
                originMode === 'gps'
                  ? 'bg-teal-50 border-teal-200 text-[#0F766E]'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Navigation size={12} className={locatingGps ? 'animate-spin' : ''} />
              <span>{locatingGps ? 'Locating...' : 'Current GPS'}</span>
            </button>
            <button
              type="button"
              onClick={() => setAreaPickerOpen((prev) => !prev)}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 transition-colors ${
                originMode === 'custom' || areaPickerOpen
                  ? 'bg-teal-50 border-teal-200 text-[#0F766E]'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <MapPin size={12} />
              <span>Search city or area</span>
            </button>
          </div>

          <span className="text-xs text-slate-500 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-teal-600" />
            <span>
              <strong>{originLabel}</strong> • {radiusKm} km
            </span>
          </span>
        </div>

        {areaPickerOpen && (
          <div className="pt-2 border-t border-slate-100">
            <LocationPickerSwitch
              value={coords}
              onChange={(next) => {
                setCoords(next);
                setOriginMode('custom');
                setOriginLabel('Selected area');
              }}
              onAddressResolved={(parts) => {
                const place = parts?.area || parts?.city;
                if (place) {
                  setOriginLabel(
                    [place, parts?.district, parts?.state].filter(Boolean).join(', ')
                  );
                }
              }}
              height="h-48"
            />
          </div>
        )}

        <div className="relative flex-1 w-full border-t border-slate-100 pt-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-[60%] -translate-y-1/2" />
          <input
            type="text"
            placeholder="Filter results by organization name or specialty..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-sm bg-transparent rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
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
          <span>List ({total})</span>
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

      {/* Map & Grid Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Interactive Map */}
        <div
          className={`lg:col-span-6 xl:col-span-5 lg:order-1 lg:sticky lg:top-6 ${
            mobileView === 'map' ? 'block' : 'hidden lg:block'
          }`}
        >
          <MapViewSwitch
            origin={coords}
            originLabel={originLabel}
            radiusKm={radiusKm}
            markers={mapMarkers}
            selectedId={selectedOrgId}
            onSelectMarker={handleSelectOrg}
            showCenterOnMe={true}
            onCenterOnMe={handleUseCurrentLocation}
            locating={locatingGps}
            height="h-[420px] sm:h-[460px]"
            ariaLabel="Nearby healthcare organizations map"
            renderPopupContent={(marker) => {
              const org = marker.data;
              return (
                <div className="space-y-2 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{org.name}</p>
                    <p className="text-[11px] text-slate-500 capitalize">
                      {org.type?.replace(/_/g, ' ')} • {org.city}
                    </p>
                    {org.distanceKm !== undefined && (
                      <p className="text-[11px] font-medium text-[#0F766E] mt-0.5">
                        {org.distanceKm.toFixed(1)} km away
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openOfferModal(org)}
                    className="w-full py-1.5 px-2.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-[11px] transition-colors"
                  >
                    Offer Donation
                  </button>
                </div>
              );
            }}
          />
          <p className="text-xs text-slate-500 mt-2 px-1 text-center">
            Click pins on the map to highlight an organization or initiate a donation offer.
          </p>
        </div>

        {/* Organizations List */}
        <div
          className={`lg:col-span-6 xl:col-span-7 lg:order-2 space-y-4 ${
            mobileView === 'list' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-500 px-1 font-semibold ">
            <span>Verified Organizations ({total})</span>
            <span>Sorted by Distance</span>
          </div>

          {loading ? (
            <div className="py-24 flex flex-col items-center justify-center gap-2 text-slate-400">
              <Spinner size="lg" />
              <span className="text-xs">Searching verified organizations within {radiusKm} km...</span>
            </div>
          ) : organizations.length === 0 ? (
            (() => {
              const coveringRadius =
                nearestOrg && configuredRadii.length > 0
                  ? configuredRadii.find((r) => Number(r) >= Number(nearestOrg.distanceKm)) || maxRadius
                  : null;
              const nextStepRadius =
                configuredRadii.find((r) => Number(r) > Number(radiusKm)) || maxRadius;

              return (
                <EmptyState
                  icon={Building2}
                  title={`No verified organizations within ${radiusKm} km.`}
                  description={
                    nearestOrg
                      ? `The nearest verified organization is ${nearestOrg.name} in ${nearestOrg.city}, ${nearestOrg.distanceKm} km away.`
                      : `No verified organizations found within ${maxRadius || 500} km yet.`
                  }
                  action={
                    nearestOrg && coveringRadius && Number(coveringRadius) > Number(radiusKm) ? (
                      <Button size="sm" variant="primary" onClick={() => setRadiusKm(coveringRadius)}>
                        Search {coveringRadius} km
                      </Button>
                    ) : Number(radiusKm) < Number(maxRadius) ? (
                      <Button size="sm" variant="outline" onClick={() => setRadiusKm(nextStepRadius)}>
                        Search {nextStepRadius} km
                      </Button>
                    ) : null
                  }
                />
              );
            })()
          ) : (
            <div className="space-y-3">
              {organizations.map((org) => {
                const isSelected = String(selectedOrgId) === String(org._id);
                return (
                <div
                  key={org._id}
                  ref={(el) => {
                    if (el) cardRefs.current[org._id] = el;
                  }}
                  onClick={() => setSelectedOrgId(org._id)}
                  className={`bg-white rounded-xl p-4 sm:p-5 shadow-xs hover:shadow-sm transition cursor-pointer ${
                    isSelected
                      ? 'border-2 border-[#0F766E] ring-2 ring-[#0F766E]/10'
                      : 'border border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900">{org.name}</h3>
                        <DistanceBadge distanceKm={org.distanceKm} />
                      </div>
                      <p className="text-xs text-slate-500 capitalize mt-0.5">
                        {org.type?.replace('_', ' ')} • {org.city}, {org.state}
                      </p>
                    </div>

                    <Button
                      size="sm"
                      variant="primary"
                      className="bg-teal-600 hover:bg-teal-700 font-semibold"
                      onClick={(e) => {
                        e.stopPropagation();
                        openOfferModal(org);
                      }}
                    >
                      Offer Donation
                    </Button>
                  </div>

                  {org.description && (
                    <p className="text-xs text-slate-600 line-clamp-2 my-2.5">
                      {org.description}
                    </p>
                  )}

                  {/* Services offered badges */}
                  {org.servicesOffered && org.servicesOffered.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 my-3">
                      {org.servicesOffered.map((s, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-xs font-medium capitalize"
                        >
                          {s.replace(/_/g, ' ')}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Open Requirements Highlights */}
                  {org.openRequirements && org.openRequirements.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-slate-100">
                      <span className="text-xs font-semibold text-slate-500  block mb-2">
                        Active Medicine Requests ({org.openRequirementsCount || org.openRequirements.length})
                      </span>
                      <div className="space-y-1.5">
                        {org.openRequirements.slice(0, 3).map((req) => (
                          <div
                            key={req._id}
                            className="flex items-center justify-between text-xs bg-teal-50/50 border border-teal-100/70 p-2 rounded-lg"
                          >
                            <span className="font-semibold text-slate-800">{req.medicineName}</span>
                            <span className="text-xs text-teal-800 font-medium">
                              Needs {req.quantityNeeded} {req.unit}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Offer Medicine Modal */}
      <Modal
        isOpen={offerModalOpen}
        onClose={() => setOfferModalOpen(false)}
        title={targetOrg ? `Offer Medicine to ${targetOrg.name}` : 'Offer Donation'}
      >
        <form onSubmit={handleSubmitOffer} className="space-y-4">
          <p className="text-xs text-slate-600">
            Select one of your approved donations to offer directly to this healthcare organization.
          </p>

          {approvedDonations.length === 0 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-center">
              <AlertCircle className="w-6 h-6 text-amber-600 mx-auto mb-1.5" />
              <p className="text-xs font-semibold text-amber-900">No Approved Donations Available</p>
              <p className="text-xs text-amber-700 mt-1">
                You do not have any verified donations in "Approved" status ready for matching.
              </p>
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700  mb-1.5">
                  Choose Approved Donation
                </label>
                <select
                  aria-label="Select donation to match"
                  value={selectedDonationId}
                  onChange={handleDonationChange}
                  className="w-full text-sm border border-slate-300 rounded-lg p-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                >
                  {approvedDonations.map((d) => (
                    <option key={d._id} value={d._id}>
                      {d.donationCode} - {d.pickupAddress?.city || 'Local'} ({d.items?.length || 0} items)
                    </option>
                  ))}
                </select>
              </div>

              {activeAvailableItems.length > 0 ? (
                <ItemSelectList
                  items={activeAvailableItems}
                  selectedIds={selectedMedicineIds}
                  onChange={setSelectedMedicineIds}
                />
              ) : (
                <p className="text-xs text-slate-500 italic p-2 bg-slate-50 rounded">
                  No unreserved approved items in this donation.
                </p>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700  mb-1.5">
                  Optional Note for NGO
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  placeholder="e.g. Can arrange pickup on weekdays between 10 AM and 2 PM..."
                  value={offerMessage}
                  onChange={(e) => setOfferMessage(e.target.value)}
                  className="w-full text-xs border border-slate-300 rounded-lg p-2.5 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                />
                <span className="text-xs text-slate-400 block text-right">
                  {offerMessage.length}/300 characters
                </span>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setOfferModalOpen(false)}
                  disabled={submittingOffer}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={submittingOffer || selectedMedicineIds.length === 0}
                  className="bg-teal-600 hover:bg-teal-700"
                >
                  {submittingOffer ? 'Sending Offer...' : 'Send Medicine Offer'}
                </Button>
              </div>
            </>
          )}
        </form>
      </Modal>
    </div>
  );
}
