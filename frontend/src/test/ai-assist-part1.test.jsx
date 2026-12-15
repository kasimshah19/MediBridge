import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n';
import {
  normalizeName,
  extractStrength,
  similarity,
  resolveName,
} from '../utils/medicineNames';
import SearchAssistChip from '../components/ui/SearchAssistChip';
import AdminNamesPage from '../pages/admin/AdminNamesPage';
import * as usePublicConfigModule from '../hooks/usePublicConfig';
import * as nameAliasApi from '../api/nameAlias.api';

vi.mock('../api/nameAlias.api', () => ({
  getAdminNameAliases: vi.fn(),
  getAdminUnmappedNames: vi.fn(),
  getAdminNameAliasAudit: vi.fn(),
  createAdminNameAlias: vi.fn(),
  updateAdminNameAlias: vi.fn(),
  toggleAdminNameAliasStatus: vi.fn(),
  downloadAdminNameAliasesCsv: vi.fn(),
}));

describe('AI Assist Pack Part 1: Mirrored Library, SearchAssistChip & AdminNamesPage', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('en');
    vi.spyOn(usePublicConfigModule, 'useFeatureEnabled').mockImplementation(() => ({
      enabled: true,
      loaded: true,
    }));
  });

  it('normalizes names, extracts strength, and handles Devanagari & emoji safely in frontend mirror', () => {
    expect(normalizeName('Crocin 500mg Tablet IP')).toBe('crocin');
    expect(normalizeName('पैरासिटामोल 500mg 💊')).toBe('पैरासिटामोल');
    expect(extractStrength('Azithral 500 mg')).toBe('500mg');
    expect(similarity('paracetamol', 'paracetamol')).toBe(1);

    const res = resolveName('Percetamol', {
      paracetamol: {
        aliasKey: 'paracetamol',
        canonicalKey: 'paracetamol',
        genericKey: 'paracetamol',
        displayName: 'Paracetamol',
        source: 'curated_file',
        status: 'active',
      },
    });
    expect(res.didYouMean?.displayName).toBe('Paracetamol');
  });

  it('renders SearchAssistChip with Including similar names + Did you mean and hides when flag is off', async () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <SearchAssistChip
        searchAssist={{
          includingSimilarNames: true,
          matchedViaGeneric: 'Paracetamol',
          matchedTerms: ['dolo', 'paracetamol'],
          didYouMean: { displayName: 'Paracetamol', canonicalKey: 'paracetamol', confidence: 0.85 },
        }}
        onSelectDidYouMean={onSelect}
      />
    );

    expect(screen.getByText('Including similar names')).toBeInTheDocument();
    expect(screen.getByText(/Same active ingredient: Paracetamol/i)).toBeInTheDocument();
    expect(screen.getByText(/\(dolo, paracetamol\)/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Did you mean "Paracetamol"\?/i }));
    expect(onSelect).toHaveBeenCalledWith('Paracetamol');

    await act(async () => {
      await i18n.changeLanguage('hi');
    });
    expect(screen.getByText('मिलते-जुलते नाम भी शामिल हैं')).toBeInTheDocument();

    await act(async () => {
      await i18n.changeLanguage('mr');
    });
    expect(screen.getByText('सारखी नावेही समाविष्ट आहेत')).toBeInTheDocument();

    vi.spyOn(usePublicConfigModule, 'useFeatureEnabled').mockReturnValue({
      enabled: false,
      loaded: true,
    });
    rerender(
      <SearchAssistChip
        searchAssist={{ includingSimilarNames: true, didYouMean: { displayName: 'Paracetamol' } }}
        onSelectDidYouMean={onSelect}
      />
    );
    expect(screen.queryByTestId('search-assist-chip')).not.toBeInTheDocument();
  });

  it('renders AdminNamesPage aliases, unmapped worklist prefill, required review note create flow, and disabled view', async () => {
    nameAliasApi.getAdminNameAliases.mockResolvedValue({
      data: {
        aliases: [
          {
            _id: 'alias1',
            aliasKey: 'dolo',
            canonicalKey: 'dolo',
            genericKey: 'paracetamol',
            displayName: 'Paracetamol (Dolo)',
            source: 'admin',
            status: 'active',
            note: 'Verified brand link',
          },
        ],
        curatedDefaultsCount: 28,
        counts: { active: 1, inactive: 0, all: 1 },
      },
    });
    nameAliasApi.getAdminUnmappedNames.mockResolvedValue({
      data: {
        unmapped: [{ nameKey: 'medx', sampleName: 'MedX 500mg', count: 4 }],
      },
    });
    nameAliasApi.createAdminNameAlias.mockResolvedValue({ data: { alias: { _id: 'new1' } } });

    render(
      <MemoryRouter>
        <AdminNamesPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Paracetamol (Dolo)')).toBeInTheDocument();
    });

    // Switch to Unmapped names tab & map one entry
    fireEvent.click(screen.getByRole('button', { name: /Unmapped names/i }));
    await waitFor(() => {
      expect(screen.getByText('MedX 500mg')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Map alias/i }));

    expect(screen.getByText('Add Medicine Name Alias')).toBeInTheDocument();
    const noteField = screen.getByPlaceholderText(/Reference reason for mapping/i);
    fireEvent.change(noteField, { target: { value: 'Pharmacist confirmed generic ingredient' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => {
      expect(nameAliasApi.createAdminNameAlias).toHaveBeenCalledWith(
        expect.objectContaining({
          aliasKey: 'medx',
          note: 'Pharmacist confirmed generic ingredient',
        })
      );
    });

    // Disabled flag renders honest disabled state
    vi.spyOn(usePublicConfigModule, 'useFeatureEnabled').mockReturnValue({
      enabled: false,
      loaded: true,
    });
    render(
      <MemoryRouter>
        <AdminNamesPage />
      </MemoryRouter>
    );
    expect(screen.getByText('Medicine Name Normalization Disabled')).toBeInTheDocument();
  });
});
