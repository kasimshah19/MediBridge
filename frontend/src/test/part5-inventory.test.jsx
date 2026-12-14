import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n';
import NgoInventoryPage from '../pages/ngo/NgoInventoryPage';
import AdminInventoryPage from '../pages/admin/AdminInventoryPage';
import * as inventoryApi from '../api/inventory.api';

const mockUsePublicConfig = vi.hoisted(() => vi.fn());

vi.mock('../hooks/usePublicConfig', () => ({
  __esModule: true,
  usePublicConfig: mockUsePublicConfig,
  isFeatureEnabled: (cfg, key) =>
    !cfg?.features || !(key in cfg.features) ? true : Boolean(cfg.features[key]),
  useFeatureEnabled: (key) => {
    const cfg = mockUsePublicConfig()?.config;
    const enabled = !cfg?.features || !(key in cfg.features) ? true : Boolean(cfg.features[key]);
    return { enabled, loading: false };
  },
}));

vi.mock('../api/inventory.api', () => ({
  __esModule: true,
  getInventorySummary: vi.fn(),
  getInventoryLots: vi.fn(),
  getInventoryLotDetail: vi.fn(),
  dispenseInventoryLot: vi.fn(),
  writeOffInventoryLot: vi.fn(),
  reverseInventoryMovement: vi.fn(),
  downloadInventoryReport: vi.fn(),
  getAdminInventoryOverview: vi.fn(),
}));

describe('Part 5 Frontend: NgoInventoryPage & AdminInventoryPage', () => {
  const sampleLot = {
    _id: 'lot-1',
    medicineCode: 'MED-2026-000101',
    name: 'Amoxicillin 500mg',
    genericName: 'Amoxicillin',
    manufacturer: 'Cipla',
    batchNumber: 'AMX-901',
    expiryDate: new Date(Date.now() + 20 * 86400 * 1000).toISOString(),
    unit: 'strip',
    qtyReceived: 10,
    qtyRemaining: 7,
    receivedAt: new Date(Date.now() - 3600 * 1000).toISOString(),
    status: 'in_stock',
    daysLeft: 20,
    isExpired: false,
    priority: 'critical',
    expiryLabel: '20 days left',
    expiringSoon: true,
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('en');
    mockUsePublicConfig.mockReturnValue({
      config: { features: { inventory: true } },
      loading: false,
    });

    inventoryApi.getInventorySummary.mockResolvedValue({
      data: {
        summary: {
          unitsInStock: 7,
          inStockLots: 1,
          expiringWithin30Days: { lots: 1, units: 7 },
          expiredStockUnits: 0,
          expiredStockLots: 0,
          dispensedThisMonth: 3,
          writtenOffThisMonth: 0,
        },
      },
    });
    inventoryApi.getInventoryLots.mockResolvedValue({
      data: {
        lots: [sampleLot],
        tabCounts: { in_stock: 1, expiring_soon: 1, expired_stock: 0, empty: 0, all: 1 },
        pagination: { total: 1, page: 1, totalPages: 1 },
      },
    });
    inventoryApi.getInventoryLotDetail.mockResolvedValue({
      data: {
        lot: sampleLot,
        movements: [
          {
            _id: 'mv-disp-1',
            type: 'dispensed',
            quantity: 3,
            balanceAfter: 7,
            purpose: 'outpatient',
            ageBand: 'adult',
            note: 'OPD shift 1',
            practitionerConfirmed: true,
            actorName: 'Dr. Kavita',
            at: new Date().toISOString(),
            reversed: false,
            canReverse: true,
          },
        ],
      },
    });
    inventoryApi.dispenseInventoryLot.mockResolvedValue({ data: { lot: sampleLot } });
    inventoryApi.writeOffInventoryLot.mockResolvedValue({ data: { lot: sampleLot } });
    inventoryApi.reverseInventoryMovement.mockResolvedValue({ data: { lot: sampleLot } });
    inventoryApi.downloadInventoryReport.mockResolvedValue();
    inventoryApi.getAdminInventoryOverview.mockResolvedValue({
      data: {
        totals: {
          organizations: 1,
          lotsCount: 1,
          unitsReceived: 10,
          unitsInStock: 7,
          unitsDispensed: 3,
          unitsWrittenOff: 0,
          expiredStockUnits: 0,
        },
        organizations: [
          {
            organizationId: 'org-1',
            name: 'Seva Care Clinic',
            city: 'Pune',
            state: 'Maharashtra',
            lotsCount: 1,
            unitsReceived: 10,
            unitsInStock: 7,
            unitsDispensed: 3,
            unitsWrittenOff: 0,
            expiredStockUnits: 0,
          },
        ],
        pagination: { total: 1, page: 1, totalPages: 1 },
      },
    });
  });

  it('renders inventory summary, policy notice, dispense validation & report export', async () => {
    render(
      <MemoryRouter>
        <NgoInventoryPage />
      </MemoryRouter>
    );

    expect((await screen.findAllByText(/Amoxicillin 500mg/i)).length).toBeGreaterThan(0);
    expect(screen.getByText(/responsible for lawful dispensing/i)).toBeTruthy();

    // Click Dispense -> confirm button disabled until practitioner checkbox is checked
    const dispenseButtons = screen.getAllByRole('button', { name: /Dispense/i });
    fireEvent.click(dispenseButtons[0]);

    const submitBtn = await screen.findByRole('button', { name: /Confirm dispense/i });
    expect(submitBtn.disabled).toBe(true);

    const checkbox = screen.getByRole('checkbox');
    fireEvent.click(checkbox);
    expect(submitBtn.disabled).toBe(false);

    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(inventoryApi.dispenseInventoryLot).toHaveBeenCalledWith(
        'lot-1',
        expect.objectContaining({
          quantity: 1,
          purpose: 'outpatient',
          practitionerConfirmed: true,
        })
      );
    });

    // CSV download button calls API
    fireEvent.click(screen.getByRole('button', { name: /Download CSV/i }));
    await waitFor(() => {
      expect(inventoryApi.downloadInventoryReport).toHaveBeenCalledWith(
        expect.objectContaining({ format: 'csv' })
      );
    });
  });

  it('opens movement log drawer, supports reversal, and renders AdminInventoryPage in Hindi/Marathi', async () => {
    render(
      <MemoryRouter>
        <NgoInventoryPage />
      </MemoryRouter>
    );

    expect((await screen.findAllByText(/Amoxicillin 500mg/i)).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: /^Log$/i })[0]);

    expect(await screen.findByText(/OPD shift 1/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Reverse/i }));

    fireEvent.click(await screen.findByRole('button', { name: /Confirm reversal/i }));
    await waitFor(() => {
      expect(inventoryApi.reverseInventoryMovement).toHaveBeenCalledWith('mv-disp-1', {
        note: '',
      });
    });

    await i18n.changeLanguage('hi');
    const { unmount } = render(
      <MemoryRouter>
        <AdminInventoryPage />
      </MemoryRouter>
    );
    expect(await screen.findByText(/Seva Care Clinic/i)).toBeTruthy();
    expect(screen.getByText(/एनजीओ स्टॉक अवलोकन/i)).toBeTruthy();
    unmount();

    await i18n.changeLanguage('mr');
    render(
      <MemoryRouter>
        <AdminInventoryPage />
      </MemoryRouter>
    );
    expect(await screen.findByText(/एनजीओ साठा आढावा/i)).toBeTruthy();
  });
});
