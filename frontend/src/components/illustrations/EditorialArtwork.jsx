import { useRef } from 'react';
import { useInView, useReducedMotion } from 'framer-motion';
import signIn from '../../assets/illustrations/pharmacy-shelf.webp';
import network from '../../assets/illustrations/community-network.webp';
import intake from '../../assets/illustrations/clinic-intake.webp';
import documents from '../../assets/illustrations/review-folder.webp';
import clinic from '../../assets/illustrations/clinic.webp';
import parcel from '../../assets/illustrations/parcel.webp';
import record from '../../assets/illustrations/record.webp';
import inspection from '../../assets/illustrations/inspection.webp';
import donor from '../../assets/illustrations/donor.webp';
import './editorial-artwork.css';

const transparentPixel = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';

// Art is explanatory decoration. Instructions, actions, and statuses stay in HTML.
// One observer per composition starts its short sequence only on first appearance.
function Scene({ name, children, className = '' }) {
  const ref = useRef(null);
  const inView = useInView(ref, {
    once: true,
    amount: 0.2,
    // Do not require a viewport observer in older browsers or non-visual renderers.
    initial: typeof IntersectionObserver === 'undefined',
  });
  const reduced = useReducedMotion();
  return (
    <div ref={ref} className={`editorial-art editorial-art--${name} ${className}`} aria-hidden="true" data-artwork={`editorial-${name}`} data-revealed={reduced || inView}>
      {children}
    </div>
  );
}

export function AuthEditorialArtwork({ variant }) {
  return (
    <Scene name={variant} className="auth-editorial-art">
      <picture>
        <source media="(min-width: 1024px)" srcSet={variant === 'signin' ? signIn : network} />
        <img className="editorial-layer editorial-scene" src={transparentPixel} width="768" height="512" alt="" decoding="async" />
      </picture>
      {variant === 'network' && <RouteLine />}
    </Scene>
  );
}

export function ClinicIntakeArtwork() {
  return (
    <Scene name="intake">
      <img className="editorial-layer editorial-scene" src={intake} width="768" height="512" alt="" loading="lazy" decoding="async" />
    </Scene>
  );
}

export function ClinicSetupArtwork() {
  return (
    <Scene name="setup">
      <img className="editorial-layer setup-clinic" src={clinic} width="240" height="240" alt="" loading="lazy" />
      <img className="editorial-layer setup-record" src={record} width="160" height="160" alt="" loading="lazy" />
    </Scene>
  );
}

export function CustodyRecordArtwork() {
  return (
    <Scene name="custody">
      <img className="editorial-layer custody-record" src={record} width="256" height="256" alt="" loading="lazy" />
      <img className="editorial-layer custody-parcel" src={parcel} width="160" height="160" alt="" loading="lazy" />
      <RouteLine />
    </Scene>
  );
}

export function PendingReviewArtwork() {
  return (
    <Scene name="pending">
      <img className="editorial-layer editorial-scene" src={documents} width="192" height="192" alt="" loading="lazy" />
    </Scene>
  );
}

export function ReviewQueueArtwork() {
  return (
    <Scene name="review">
      <img className="editorial-layer editorial-scene" src={inspection} width="176" height="176" alt="" loading="lazy" />
    </Scene>
  );
}

export function MatchingArtwork() {
  return (
    <Scene name="matching">
      <img className="editorial-layer matching-donor" src={donor} width="120" height="120" alt="" loading="lazy" />
      <img className="editorial-layer matching-clinic" src={clinic} width="120" height="120" alt="" loading="lazy" />
      <RouteLine />
    </Scene>
  );
}

function RouteLine() {
  return <svg className="editorial-route" viewBox="0 0 320 80" fill="none"><path d="M24 48 C88 8 104 76 160 40 S240 8 296 40" pathLength="1" /></svg>;
}
