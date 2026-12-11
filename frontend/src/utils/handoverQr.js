/**
 * Pure helpers for parsing and formatting MediBridge handover QR payloads and tokens.
 */

/**
 * Strips non-alphanumeric chars and converts token to uppercase.
 * @param {string} raw
 * @returns {string}
 */
export function normalizeHandoverTokenInput(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

/**
 * Formats a 10-character handover token as XXXXX-XXXXX for display.
 * @param {string} raw
 * @returns {string}
 */
export function formatHandoverTokenInput(raw) {
  const clean = normalizeHandoverTokenInput(raw);
  if (clean.length === 10) {
    return `${clean.slice(0, 5)}-${clean.slice(5, 10)}`;
  }
  return clean;
}

/**
 * Parses a decoded QR payload (scan URL, legacy MEDIBRIDGE:HANDOVER string, or raw token).
 * Never throws on malformed strings.
 *
 * @param {string} decodedText
 * @returns {{ code: string, token: string, recognized: boolean }}
 */
export function parseHandoverQrPayload(decodedText) {
  if (!decodedText || typeof decodedText !== 'string') {
    return { code: '', token: '', recognized: false };
  }

  const trimmed = decodedText.trim();
  if (!trimmed) {
    return { code: '', token: '', recognized: false };
  }

  // 1. Legacy MEDIBRIDGE:HANDOVER:<code?>:<token>
  if (trimmed.startsWith('MEDIBRIDGE:HANDOVER:')) {
    const parts = trimmed.split(':');
    if (parts.length >= 4) {
      const code = (parts[2] || '').trim().toUpperCase();
      const rawToken = parts.slice(3).join(':').trim();
      const token = formatHandoverTokenInput(rawToken) || rawToken;
      if (token) {
        return { code, token, recognized: true };
      }
    }
  }

  // 2. Full URL or path containing ?code=...&token=...
  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('/ngo/handover') ||
    trimmed.includes('token=')
  ) {
    try {
      const base =
        typeof window !== 'undefined' && window.location?.origin
          ? window.location.origin
          : 'http://localhost';
      const url = new URL(trimmed, base);
      const urlCode = (url.searchParams.get('code') || '').trim().toUpperCase();
      const rawUrlToken = (url.searchParams.get('token') || '').trim();
      if (rawUrlToken) {
        const cleanLen = normalizeHandoverTokenInput(rawUrlToken).length;
        return {
          code: urlCode,
          token: cleanLen === 10 ? formatHandoverTokenInput(rawUrlToken) : rawUrlToken.toUpperCase(),
          recognized: true,
        };
      }
    } catch {
      // Ignore invalid URL and fall through
    }
  }

  // 3. Direct 10-char token (with/without hyphen or spaces)
  const clean = normalizeHandoverTokenInput(trimmed);
  if (clean.length === 10) {
    return { code: '', token: formatHandoverTokenInput(clean), recognized: true };
  }

  return { code: '', token: trimmed, recognized: false };
}
