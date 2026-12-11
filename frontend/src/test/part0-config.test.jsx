import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { useFeatureEnabled, isFeatureEnabled } from '../hooks/usePublicConfig';

const mockGetPublicConfig = vi.hoisted(() => vi.fn());

vi.mock('../api/public.api', () => ({
  getPublicConfig: mockGetPublicConfig,
}));

function FeatureProbe({ featureKey }) {
  const { enabled, loading } = useFeatureEnabled(featureKey);
  if (loading) return <span>loading</span>;
  return <span>{enabled ? 'enabled' : 'disabled'}</span>;
}

describe('Part 0: Public Feature Flag Helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('isFeatureEnabled defaults to true when missing and returns exact boolean when provided', () => {
    expect(isFeatureEnabled(null, 'pickups')).toBe(true);
    expect(isFeatureEnabled({ features: {} }, 'pickups')).toBe(true);
    expect(isFeatureEnabled({ features: { pickups: false } }, 'pickups')).toBe(false);
    expect(isFeatureEnabled({ features: { pickups: true } }, 'pickups')).toBe(true);
  });

  it('useFeatureEnabled reads features from /api/public/config', async () => {
    mockGetPublicConfig.mockResolvedValue({
      data: {
        features: {
          push: true,
          pickups: false,
        },
      },
    });

    render(<FeatureProbe featureKey="pickups" />);
    await waitFor(() => {
      expect(screen.getByText('disabled')).toBeInTheDocument();
    });
  });
});
