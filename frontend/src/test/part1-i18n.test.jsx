import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n, {
  LANGUAGE_STORAGE_KEY,
  applyDocumentLanguage,
  syncUserPreferredLanguage,
  getIntlLocale,
} from '../i18n';
import LanguageSwitcher from '../components/common/LanguageSwitcher';
import ReceiptButton from '../components/common/ReceiptButton';
import Terms from '../pages/public/Terms';
import Privacy from '../pages/public/Privacy';
import AdminReportsPage from '../pages/admin/AdminReportsPage';
import Login from '../pages/auth/Login';
import { getLocalizedNotification } from '../utils/notifyI18n';
import {
  getApiErrorMessage,
  getUnmappedErrorCodes,
  KNOWN_API_ERROR_CODES,
} from '../utils/apiError';
import { AuthProvider } from '../context/AuthContext';

const mockGetSession = vi.hoisted(() => vi.fn());
const mockGetMe = vi.hoisted(() => vi.fn());
const mockUpdateMe = vi.hoisted(() => vi.fn());
const mockLogin = vi.hoisted(() => vi.fn());

vi.mock('../api/auth.api', () => ({
  getSession: mockGetSession,
  getMe: mockGetMe,
  login: mockLogin,
  register: vi.fn(),
  logout: vi.fn().mockResolvedValue({ data: { ok: true } }),
}));

vi.mock('../api/user.api', () => ({
  updateMe: mockUpdateMe,
  changePassword: vi.fn(),
  getMyAuditLogs: vi.fn().mockResolvedValue({ data: { logs: [] } }),
}));

vi.mock('../api/report.api', () => ({
  __esModule: true,
  default: {
    downloadReport: vi.fn().mockResolvedValue(new Blob(['ok'])),
  },
}));

describe('Part 1: Multi-Language Support (en, hi, mr, en-XA)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    await i18n.changeLanguage('en');
    applyDocumentLanguage('en');
  });

  it('LanguageSwitcher renders English, हिन्दी, मराठी, switches without reload, updates localStorage and <html lang>', async () => {
    render(<LanguageSwitcher variant="compact" />);
    const select = screen.getByTestId('language-switcher');
    const options = Array.from(select.querySelectorAll('option')).map((o) => o.textContent);
    expect(options).toEqual(['English', 'हिन्दी', 'मराठी']);

    fireEvent.change(select, { target: { value: 'hi' } });
    await waitFor(() => {
      expect(i18n.language).toBe('hi');
    });
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('hi');
    expect(document.documentElement.getAttribute('lang')).toBe('hi');
    expect(getIntlLocale('hi')).toBe('hi-IN-u-nu-latn');

    fireEvent.change(select, { target: { value: 'mr' } });
    await waitFor(() => {
      expect(i18n.language).toBe('mr');
    });
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('mr');
    expect(document.documentElement.getAttribute('lang')).toBe('mr');
    expect(getIntlLocale('mr')).toBe('mr-IN-u-nu-latn');
  });

  it('full variant LanguageSwitcher switches to मराठी and Hindi with aria-pressed state', async () => {
    render(<LanguageSwitcher variant="full" />);
    const hiBtn = screen.getByTestId('lang-btn-hi');
    const mrBtn = screen.getByTestId('lang-btn-mr');

    expect(screen.getByTestId('lang-btn-en')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(hiBtn);
    await waitFor(() => expect(hiBtn).toHaveAttribute('aria-pressed', 'true'));
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('hi');

    fireEvent.click(mrBtn);
    await waitFor(() => expect(mrBtn).toHaveAttribute('aria-pressed', 'true'));
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('mr');
  });

  it('honors user.preferredLanguage priority over localStorage and persists switcher changes via PATCH /api/users/me', async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'hi');
    mockGetSession.mockResolvedValue({
      data: {
        authenticated: true,
        rememberMe: false,
        user: {
          _id: 'user-1',
          name: 'Asha Donor',
          role: 'donor',
          preferredLanguage: 'mr',
        },
      },
    });
    mockUpdateMe.mockResolvedValue({
      data: {
        user: {
          _id: 'user-1',
          name: 'Asha Donor',
          role: 'donor',
          preferredLanguage: 'hi',
        },
      },
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <LanguageSwitcher variant="compact" />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(i18n.language).toBe('mr');
    });
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('mr');

    const select = screen.getByTestId('language-switcher');
    fireEvent.change(select, { target: { value: 'hi' } });

    await waitFor(() => {
      expect(mockUpdateMe).toHaveBeenCalledWith({ preferredLanguage: 'hi' });
    });
    expect(i18n.language).toBe('hi');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('hi');
  });

  it('syncUserPreferredLanguage ignores invalid values safely', async () => {
    await i18n.changeLanguage('en');
    await syncUserPreferredLanguage('fr');
    expect(i18n.language).toBe('en');
    await syncUserPreferredLanguage('hi');
    expect(i18n.language).toBe('hi');
  });

  it('localizes structured notifications and falls back cleanly for legacy unkeyed notifications', async () => {
    await i18n.changeLanguage('hi');
    const localized = getLocalizedNotification({
      title: 'Donation Submitted',
      message: 'Donation MB-101 submitted.',
      i18n: {
        key: 'notifications.donationSubmitted',
        params: { donationCode: 'MB-101', passedCount: 3 },
      },
    });
    expect(localized.title).not.toBe('Donation Submitted');
    expect(localized.message).toContain('MB-101');
    expect(localized.message).not.toContain('notifications.');

    const legacy = getLocalizedNotification({
      title: 'Legacy Notice',
      message: 'Older stored English text',
    });
    expect(legacy).toEqual({
      title: 'Legacy Notice',
      message: 'Older stored English text',
    });
  });

  it('maps all 46 backend ERROR_CODES across en, hi, mr, and en-XA and falls back for unknown codes', async () => {
    expect(KNOWN_API_ERROR_CODES).toHaveLength(46);
    for (const lng of ['en', 'hi', 'mr', 'en-XA']) {
      expect(getUnmappedErrorCodes(KNOWN_API_ERROR_CODES, lng)).toEqual([]);
    }

    await i18n.changeLanguage('mr');
    const mrMsg = getApiErrorMessage({
      response: { data: { code: 'AUTH_INVALID_CREDENTIALS', message: 'Invalid email or password.' } },
    });
    expect(mrMsg).not.toBe('Invalid email or password.');
    expect(mrMsg.length).toBeGreaterThan(5);

    const unknownFallback = getApiErrorMessage({
      response: { data: { code: 'TOTALLY_UNKNOWN_CODE', message: 'Custom server message' } },
    });
    expect(unknownFallback).toBe('Custom server message');
  });

  it('shows legal "English text prevails" banner on Terms and Privacy only for non-English locales', async () => {
    const { rerender } = render(<Terms />);
    expect(screen.queryByTestId('legal-english-prevails')).not.toBeInTheDocument();

    await act(async () => {
      await i18n.changeLanguage('hi');
    });
    rerender(<Terms />);
    expect(screen.getByTestId('legal-english-prevails')).toBeInTheDocument();

    rerender(<Privacy />);
    expect(screen.getByTestId('legal-english-prevails')).toBeInTheDocument();
  });

  it('shows English PDF/CSV note on ReceiptButton and AdminReportsPage when language !== en', async () => {
    const { rerender } = render(
      <>
        <ReceiptButton transferId="tx-1" transferCode="TRF-1" />
        <AdminReportsPage />
      </>
    );
    expect(screen.queryByText(/PDF receipts remain in English/i)).not.toBeInTheDocument();

    await act(async () => {
      await i18n.changeLanguage('hi');
    });
    rerender(
      <>
        <ReceiptButton transferId="tx-1" transferCode="TRF-1" />
        <AdminReportsPage />
      </>
    );
    expect(screen.getAllByText(/PDF|CSV|अंग्रेज़ी/i).length).toBeGreaterThan(0);
  });

  it('renders Login and Terms across en, hi, mr, and en-XA without leaking raw translation keys', async () => {
    mockGetSession.mockResolvedValue({ data: { authenticated: false, user: null } });

    for (const lng of ['en', 'hi', 'mr', 'en-XA']) {
      await act(async () => {
        await i18n.changeLanguage(lng);
      });
      const { container, unmount } = render(
        <MemoryRouter>
          <AuthProvider>
            <Login />
            <Terms />
          </AuthProvider>
        </MemoryRouter>
      );
      const text = container.textContent || '';
      expect(text.trim().length).toBeGreaterThan(50);
      expect(text).not.toMatch(/\b(?:common|auth|donor|pharmacist|ngo|admin|public|errors|notifications):[a-zA-Z0-9_.-]+/);
      if (lng === 'en-XA') {
        expect(text).toContain('[');
      }
      unmount();
    }
  });
});
