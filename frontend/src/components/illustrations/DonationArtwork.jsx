import { useTranslation } from 'react-i18next';
import donor from '../../assets/illustrations/donor.webp';
import inspection from '../../assets/illustrations/inspection.webp';
import clinic from '../../assets/illustrations/clinic.webp';
import parcel from '../../assets/illustrations/parcel.webp';
import record from '../../assets/illustrations/record.webp';
import seal from '../../assets/illustrations/seal.webp';
import './donation-artwork.css';

const journeyAssets = [donor, inspection, clinic];

// Decorative art never conveys a live workflow status. Real instructions stay in HTML.
export function DonationJourney() {
  const { t } = useTranslation('public');
  const journey = t('artwork.journey', { returnObjects: true }) || [];
  const items = Array.isArray(journey) && journey.length > 0
    ? journey
    : [{ title: '', detail: '' }, { title: '', detail: '' }, { title: '', detail: '' }];

  return (
    <div className="donation-journey" data-artwork="journey">
      <svg className="journey-route" viewBox="0 0 96 320" aria-hidden="true">
        <path d="M48 48 C12 88 84 96 48 156 S12 228 48 272" />
      </svg>
      <ol className="journey-stages">
        {items.map(({ title, detail }, index) => (
          <li key={index} className="journey-stage" style={{ '--stage': index }}>
            <img className="journey-object" src={journeyAssets[index]} width="112" height="96" alt="" fetchPriority="high" />
            <div>
              {title ? (
                <>
                  <h3 className="font-medium text-[#171717]">{title}</h3>
                  <p className="text-sm mt-1 leading-relaxed">{detail}</p>
                </>
              ) : (
                <div aria-hidden="true" className="space-y-2 py-1">
                  <div className="h-5 w-40 rounded bg-neutral-200/70" />
                  <div className="h-4 w-56 rounded bg-neutral-100" />
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function DonationSuccessArtwork() {
  return (
    <div className="donation-art donation-art--success" aria-hidden="true" data-artwork="success">
      <span className="parcel-ground" />
      <img className="success-parcel" src={parcel} width="216" height="160" alt="" />
      <img className="success-seal" src={seal} width="64" height="64" alt="" />
    </div>
  );
}

export function DonationRecordArtwork() {
  return (
    <div className="donation-art donation-art--record" aria-hidden="true" data-artwork="record">
      <img className="record-ledger" src={record} width="200" height="140" alt="" loading="lazy" />
      <img className="record-parcel" src={parcel} width="124" height="96" alt="" loading="lazy" />
    </div>
  );
}
