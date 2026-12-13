const TRANSLATABLE_PROP_NAMES = new Set([
  'placeholder',
  'aria-label',
  'title',
  'alt',
  'label',
  'subtitle',
  'description',
  'emptyMessage',
  'confirmText',
  'cancelText',
]);

// Symbols, pure numbers, punctuation, or non-word separators shouldn't fail lint
const HAS_WORDS_RE = /[A-Za-z]{2,}/;

function isTechnicalLiteral(raw) {
  const s = String(raw || '').trim();
  if (!s) return true;
  if (!HAS_WORDS_RE.test(s)) return true;
  if (s.startsWith('/') || s.startsWith('http://') || s.startsWith('https://')) return true;
  if (/^(#[0-9a-fA-F]{3,8}|[0-9.,:%+-]+)$/.test(s)) return true;
  // Single brand / format tokens like MediBridge, CSV, PDF, IST
  if (/^(MediBridge|PDF|CSV|QR|OTP|OCR|IST)$/i.test(s)) return true;
  return false;
}

const rule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow hardcoded user-facing JSX text and UI string attributes; require react-i18next translation keys',
    },
    schema: [],
    messages: {
      hardcodedText:
        'Avoid hardcoded JSX text "{{sample}}". Wrap user-facing text with t(\'...\') from react-i18next.',
      hardcodedAttr:
        'Avoid hardcoded string in JSX "{{prop}}" prop ("{{sample}}"). Use t(\'...\') from react-i18next.',
    },
  },
  create(context) {
    return {
      JSXText(node) {
        const text = node.value.replace(/\s+/g, ' ').trim();
        if (!text || isTechnicalLiteral(text)) return;
        // Skip <style> / <script> raw blocks if any
        const parentTag = node.parent?.openingElement?.name?.name;
        if (parentTag === 'style' || parentTag === 'script' || parentTag === 'code' || parentTag === 'pre') {
          return;
        }
        context.report({
          node,
          messageId: 'hardcodedText',
          data: { sample: text.slice(0, 48) },
        });
      },
      JSXAttribute(node) {
        const propName = node.name?.name;
        if (!propName || !TRANSLATABLE_PROP_NAMES.has(propName)) return;
        if (!node.value || node.value.type !== 'Literal') return;
        if (typeof node.value.value !== 'string') return;
        const val = node.value.value.trim();
        if (!val || isTechnicalLiteral(val)) return;
        context.report({
          node: node.value,
          messageId: 'hardcodedAttr',
          data: { prop: propName, sample: val.slice(0, 48) },
        });
      },
    };
  },
};

export default {
  rules: {
    'no-hardcoded-jsx-text': rule,
  },
};
