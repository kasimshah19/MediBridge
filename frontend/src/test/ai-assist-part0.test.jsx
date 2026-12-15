import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import i18n from '../i18n';
import AssistHint from '../components/ui/AssistHint';
import { isFeatureEnabled } from '../hooks/usePublicConfig';

describe('AI Assist Pack Part 0: AssistHint Component & Feature Flag Helper', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('renders Suggestion/Hint badge and toggles automated disclaimer tooltip cleanly', async () => {
    render(
      <div>
        <AssistHint variant="suggestion" />
        <AssistHint variant="hint" label="Near match" />
      </div>
    );

    expect(screen.getByText('Suggestion')).toBeInTheDocument();
    expect(screen.getByText('Near match')).toBeInTheDocument();

    const infoButtons = screen.getAllByRole('button', { name: /Explain automated hint/i });
    fireEvent.click(infoButtons[0]);

    expect(
      screen.getByRole('tooltip')
    ).toHaveTextContent('Automated hint. It can be wrong. A person always decides.');

    await i18n.changeLanguage('hi');
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      'स्वचालित संकेत। यह गलत हो सकता है। अंतिम निर्णय हमेशा व्यक्ति ही लेता है।'
    );

    await i18n.changeLanguage('mr');
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      'स्वयंचलित इशारा. हा चुकीचा असू शकतो. अंतिम निर्णय नेहमीच व्यक्तीच घेते.'
    );
  });

  it('evaluates all 11 AI Assist feature flags via isFeatureEnabled()', () => {
    const keys = [
      'nameNormalization',
      'dupWarning',
      'pharmacistAssist',
      'imageQuality',
      'matchRanking',
      'routingSuggestions',
      'anomalyAlerts',
      'labelLang',
      'categories',
      'helpAssistant',
      'photoCompare',
    ];

    for (const key of keys) {
      expect(isFeatureEnabled({ features: { [key]: true } }, key)).toBe(true);
      expect(isFeatureEnabled({ features: { [key]: false } }, key)).toBe(false);
    }
  });
});
