import { useState } from 'react';
import { render, renderHook, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, beforeEach, describe, it, expect } from 'vitest';
import PharmacistDashboard from '../pages/pharmacist/PharmacistDashboard';
import AdminDashboard from '../pages/admin/AdminDashboard';
import Drawer from '../components/ui/Drawer';
import useCountUp from '../hooks/useCountUp';
import { useReducedMotion } from 'framer-motion';
import { getVerificationSummary, getVerificationHistory } from '../api/verification.api';
import { getAdminOverview } from '../api/admin.api';
import { getExpirySummary } from '../api/expiry.api';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { name: 'Audit pharmacist', role: 'pharmacist' } }) }));
vi.mock('../api/verification.api', () => ({ getVerificationSummary: vi.fn(), getVerificationHistory: vi.fn() }));
vi.mock('../api/admin.api', () => ({ getAdminOverview: vi.fn() }));
vi.mock('../api/expiry.api', () => ({ getExpirySummary: vi.fn() }));
vi.mock('framer-motion', async importOriginal => ({ ...await importOriginal(), useReducedMotion: vi.fn(() => false) }));

const wrap = ui => render(<MemoryRouter>{ui}</MemoryRouter>);
beforeEach(() => {
  useReducedMotion.mockReturnValue(false);
  getVerificationHistory.mockResolvedValue({ data: { history: [{ _id: 'decision', medicineName: 'Paracetamol', decision: 'approved', verifiedAt: '2026-12-08T10:00:00Z' }] } });
  getVerificationSummary.mockResolvedValue({ data: { awaitingReview: 8, avgReviewHoursLast30Days: 0 } });
  getExpirySummary.mockResolvedValue({ data: { critical: 4 } });
});

describe('Audit reliability regressions', () => {
  it('keeps the review queue and successful history usable when the summary fails, then recovers', async () => {
    getVerificationSummary.mockRejectedValueOnce(new Error('HTTP 500'));
    wrap(<PharmacistDashboard />);
    expect(await screen.findByText('Unable to load review summary')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Open queue' })).toBeEnabled();
    expect(screen.getByText('Paracetamol')).toBeVisible();
    expect(screen.queryByText('No decisions recorded yet')).not.toBeInTheDocument();
    expect(screen.queryByText('0h')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('0h')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not turn a failed decision history into an empty log', async () => {
    getVerificationHistory.mockRejectedValueOnce(new Error('HTTP 500'));
    wrap(<PharmacistDashboard />);
    expect(await screen.findByText('Unable to load recent decisions')).toBeVisible();
    expect(screen.getByText('0h')).toBeVisible();
    expect(screen.queryByText('No decisions recorded yet')).not.toBeInTheDocument();
  });

  it('renders a missing average without dereferencing it', async () => {
    getVerificationSummary.mockResolvedValueOnce({ data: { avgReviewHoursLast30Days: null } });
    wrap(<PharmacistDashboard />);
    await screen.findByText('Paracetamol');
    expect(screen.queryByText('nullh')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('never announces cleared admin queues after an overview failure', async () => {
    getAdminOverview.mockRejectedValueOnce(new Error('HTTP 500'));
    wrap(<AdminDashboard />);
    expect(await screen.findByText('Unable to load administration overview')).toBeVisible();
    expect(screen.queryByText('Queue clear')).not.toBeInTheDocument();
    expect(screen.queryByText('All organizations reviewed')).not.toBeInTheDocument();
    expect(screen.getByText('4')).toBeVisible(); // independent expiry request succeeded
    getAdminOverview.mockResolvedValueOnce({ data: { pendingOrganizations: 0, pendingPharmacists: 0, donationsAwaitingVerification: 0, recentActivity: [] } });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('All organizations reviewed')).toBeVisible();
  });
});

describe('Shared access and motion regressions', () => {
  it('names the drawer, contains Tab, handles Escape and restores its exact opener', async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return <><button onClick={() => setOpen(true)}>Inspect record</button><button>Background action</button>
        <Drawer isOpen={open} onClose={() => setOpen(false)} title="Donation details"><button>Last action</button></Drawer></>;
    }
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Inspect record' });
    opener.focus();
    fireEvent.click(opener);
    const dialog = await screen.findByRole('dialog', { name: 'Donation details' });
    expect(dialog).toHaveFocus();
    const last = screen.getByRole('button', { name: 'Last action' });
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Close drawer' })).toHaveFocus();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(opener).toHaveFocus());
    expect(document.body.style.overflow).toBe('');
  });

  it('returns final counters immediately without scheduling animation for reduced motion', () => {
    useReducedMotion.mockReturnValue(true);
    const interval = vi.spyOn(globalThis, 'setInterval');
    const { result, rerender } = renderHook(({ target }) => useCountUp(target, 1200), { initialProps: { target: 84 } });
    expect(result.current).toBe(84);
    rerender({ target: 140 });
    expect(result.current).toBe(140);
    expect(interval).not.toHaveBeenCalled();
    interval.mockRestore();
  });
});
