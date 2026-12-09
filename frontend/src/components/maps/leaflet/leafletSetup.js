import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

// Fix Vite asset URL resolution for default Leaflet marker icons
delete L.Icon.Default.prototype._getIconUrl;

L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

// Inject light UI polish styles strictly once alongside the Leaflet chunk
if (typeof document !== 'undefined' && !document.getElementById('mb-leaflet-ui-styles')) {
  const style = document.createElement('style');
  style.id = 'mb-leaflet-ui-styles';
  style.textContent = `
    .mb-leaflet-map .leaflet-control-zoom {
      border: 1px solid rgba(15, 118, 110, 0.18) !important;
      border-radius: 12px !important;
      overflow: hidden;
      box-shadow: 0 6px 18px -4px rgba(15, 118, 110, 0.16) !important;
    }
    .mb-leaflet-map .leaflet-control-zoom a {
      width: 44px !important;
      height: 44px !important;
      line-height: 44px !important;
      font-size: 18px !important;
      font-weight: 600 !important;
      color: #0F766E !important;
      background-color: rgba(255, 255, 255, 0.96) !important;
      border-bottom-color: rgba(15, 118, 110, 0.12) !important;
    }
    .mb-leaflet-map .leaflet-control-zoom a:hover {
      background-color: #F0FDFA !important;
      color: #115E59 !important;
    }
    .mb-leaflet-map .leaflet-control-attribution {
      font-size: 10px !important;
      background: rgba(255, 255, 255, 0.88) !important;
      color: #525252 !important;
      padding: 2px 6px !important;
      border-top-left-radius: 6px !important;
    }
    .mb-leaflet-teardrop-icon {
      background: transparent !important;
      border: none !important;
    }
  `;
  document.head.appendChild(style);
}

export const defaultMapCenter = [22.5, 79];
export const defaultZoom = 5;

export const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

export const INDIA_MAX_BOUNDS = [
  [6, 68],
  [38, 98],
];

/**
 * Creates a crisp teal SVG teardrop pin for Leaflet markers matching MediBridge tokens.
 */
export const createTealTeardropIcon = ({ variant = 'pickup', selected = false } = {}) => {
  if (variant === 'user') {
    return L.divIcon({
      className: 'mb-leaflet-teardrop-icon',
      html: `<div style="width:20px;height:20px;border-radius:9999px;background:#0284C7;border:3px solid #ffffff;box-shadow:0 0 0 4px rgba(15,118,110,0.22),0 2px 6px rgba(0,0,0,0.28);"></div>`,
      iconSize: [20, 20],
      iconAnchor: [10, 10],
      popupAnchor: [0, -12],
    });
  }

  const fill =
    variant === 'handover-exact'
      ? '#059669'
      : variant === 'donation-approximate'
        ? '#0D9488'
        : '#0F766E';
  const stroke = selected ? '#115E59' : '#FFFFFF';
  const scale = selected ? 1.15 : 1;
  const w = Math.round(32 * scale);
  const h = Math.round(42 * scale);

  return L.divIcon({
    className: 'mb-leaflet-teardrop-icon',
    html: `
      <svg width="${w}" height="${h}" viewBox="0 0 32 42" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 4px 8px rgba(15,118,110,0.32));display:block;">
        <path d="M16 1C7.7157 1 1 7.7157 1 16C1 26.8 14.35 39.85 15.29 40.76C15.69 41.15 16.31 41.15 16.71 40.76C17.65 39.85 31 26.8 31 16C31 7.7157 24.2843 1 16 1Z" fill="${fill}" stroke="${stroke}" stroke-width="${selected ? 2.5 : 2}"/>
        <circle cx="16" cy="15.5" r="5.5" fill="#FFFFFF"/>
      </svg>
    `.trim(),
    iconSize: [w, h],
    iconAnchor: [Math.round(w / 2), h],
    popupAnchor: [0, -h + 4],
  });
};

export default L;
