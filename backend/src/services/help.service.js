import fs from 'node:fs';
import { DateTime } from 'luxon';
import Donation from '../models/Donation.js';
import Medicine from '../models/Medicine.js';
import Claim from '../models/Claim.js';
import Transfer from '../models/Transfer.js';
import Verification from '../models/Verification.js';
import HelpStat from '../models/HelpStat.js';
import {
  AUTO_SCREENING_REJECTION_REASONS,
  REJECTION_REASON_LABELS,
  RECEIPT_REJECTION_LABELS,
  DONATION_STATUS,
  CLAIM_STATUS,
  TRANSFER_STATUS,
  TRANSFER_ITEM_STATUS,
  ROLES,
} from '../config/constants.js';
import { matchHelpIntent } from '../utils/helpMatcher.js';
import { nowIST, TIMEZONE } from '../utils/dates.js';
import logger from '../utils/logger.js';

const HELP_INTENTS_DATA = (() => {
  try {
    const raw = fs.readFileSync(new URL('../data/helpIntents.json', import.meta.url), 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    logger.warn({ reason: err?.message || 'help_intents_load_failed' }, 'Could not load helpIntents.json');
    return { disclaimer: {}, emergencyKeywords: [], medicalKeywords: [], intents: [] };
  }
})();

const REASON_TRANSLATIONS = {
  // Screening codes
  EXPIRED: {
    hi: 'दवा की समाप्ति तिथि निकल चुकी है। कृपया सुरक्षित निपटान केंद्र का उपयोग करें।',
    mr: 'औषधाची कालबाह्यता तारीख उलटून गेली आहे. कृपया सुरक्षित विल्हेवाट केंद्र वापरा.',
  },
  SHELF_LIFE_TOO_SHORT: {
    hi: 'शेष अवधि न्यूनतम आवश्यकता (90 दिन) से कम है।',
    mr: 'शिल्लक मुदत किमान आवश्यकतेपेक्षा (90 दिवस) कमी आहे.',
  },
  PACKAGING_NOT_SEALED: {
    hi: 'पैकेजिंग खुली या सीलबंद नहीं है। केवल सीलबंद पैक ही स्वीकार किए जाते हैं।',
    mr: 'पॅकेजिंग उघडे किंवा सीलबंद नाही. फक्त फॅक्टरी-सीलबंद पॅक स्वीकारले जातात.',
  },
  LOOSE_TABLETS: {
    hi: 'खुली गोलियाँ या कटे हुए पत्ते स्वीकार नहीं किए जाते।',
    mr: 'सुट्या गोळ्या किंवा कापलेले पत्ते स्वीकारले जात नाहीत.',
  },
  INJECTION_NOT_ACCEPTED: {
    hi: 'सुरक्षा कारणों से इंजेक्शन और शीशियाँ स्वीकार नहीं की जातीं।',
    mr: 'सुरक्षेच्या कारणास्तव इंजेक्शन आणि कुप्या स्वीकारल्या जात नाहीत.',
  },
  COLD_CHAIN_NOT_ACCEPTED: {
    hi: 'कोल्ड-चेन दवाएँ (जैसे इंसुलिन या टीके) स्वीकार नहीं की जातीं।',
    mr: 'कोल्ड-चेन औषधे (जसे की इन्सुलिन किंवा लसी) स्वीकारली जात नाहीत.',
  },
  CONTROLLED_SUBSTANCE: {
    hi: 'नियंत्रित या शेड्यूल X दवाएँ दान नहीं की जा सकतीं।',
    mr: 'नियंत्रित किंवा शेड्यूल X औषधे दान करता येत नाहीत.',
  },
  BAD_STORAGE: {
    hi: 'गर्मी या नमी के संपर्क में आने के कारण भंडारण स्थिति असुरक्षित चिह्नित हुई।',
    mr: 'उष्णता किंवा आर्द्रतेमुळे साठवणूक स्थिती असुरक्षित ठरली.',
  },
  UNREADABLE_BATCH: {
    hi: 'फ़ोटो से बैच या समाप्ति विवरण स्पष्ट पढ़ा नहीं जा सका।',
    mr: 'फोटोमधून बॅच किंवा कालबाह्यता माहिती स्पष्ट वाचता आली नाही.',
  },
  DUPLICATE_ITEM: {
    hi: 'यह दवा/बैच पहले से किसी अन्य सक्रिय दान में दर्ज है।',
    mr: 'हे औषध/बॅच आधीच दुसऱ्या सक्रिय देणगीत नोंदवलेले आहे.',
  },
  MISSING_PHOTO: {
    hi: 'पैकेजिंग सत्यापन के लिए स्पष्ट फ़ोटो अपलोड आवश्यक है।',
    mr: 'पॅकेजिंग पडताळणीसाठी स्पष्ट फोटो अपलोड करणे आवश्यक आहे.',
  },
  // Pharmacist rejection codes
  PACKAGING_COMPROMISED: {
    hi: 'फार्मासिस्ट समीक्षा में पैकेजिंग क्षतिग्रस्त या खुली पाई गई।',
    mr: 'फार्मासिस्ट तपासणीत पॅकेजिंग खराब किंवा उघडलेले आढळले.',
  },
  BATCH_UNVERIFIABLE: {
    hi: 'फ़ोटो में बैच संख्या स्पष्ट रूप से सत्यापित नहीं हो सकी।',
    mr: 'फोटोमध्ये बॅच क्रमांक स्पष्टपणे पडताळता आला नाही.',
  },
  EXPIRY_INVALID_OR_UNREADABLE: {
    hi: 'समाप्ति तिथि अमान्य या फ़ोटो में अस्पष्ट थी।',
    mr: 'कालबाह्यता तारीख अवैध किंवा फोटोमध्ये अस्पष्ट होती.',
  },
  STORAGE_UNRELIABLE: {
    hi: 'घोषित भंडारण विवरण सुरक्षा मानकों पर खरा नहीं उतरा।',
    mr: 'घोषित साठवणूक तपशील सुरक्षा निकषांनुसार विश्वासार्ह नव्हता.',
  },
  SUSPECTED_COUNTERFEIT_OR_TAMPERED: {
    hi: 'पैकेजिंग में छेड़छाड़ या संदिग्ध प्रमाणिकता के कारण अस्वीकृत।',
    mr: 'पॅकेजिंगमध्ये छेडछाड किंवा संशयास्पद मूळ असल्यामुळे नाकारले.',
  },
  POLICY_INELIGIBLE: {
    hi: 'दवा दान नीति के अंतर्गत यह मद पात्र नहीं है।',
    mr: 'औषध दान धोरणानुसार ही वस्तू पात्र नाही.',
  },
  // Handover receipt codes
  PACKAGING_DAMAGED: {
    hi: 'भौतिक प्राप्ति के समय पैकेजिंग क्षतिग्रस्त पाई गई।',
    mr: 'प्रत्यक्ष पावतीच्या वेळी पॅकेजिंग खराब झालेले आढळले.',
  },
  BATCH_MISMATCH: {
    hi: 'भौतिक पैकेट का बैच नंबर दर्ज रिकॉर्ड से मेल नहीं खाया।',
    mr: 'प्रत्यक्ष पाकिटावरील बॅच क्रमांक नोंदीशी जुळला नाही.',
  },
  EXPIRED_AT_RECEIPT: {
    hi: 'भौतिक हैंडओवर के समय तक दवा की अवधि समाप्त हो चुकी थी।',
    mr: 'हस्तांतरणाच्या वेळी औषधाची मुदत संपलेली होती.',
  },
  DETAILS_MISMATCH: {
    hi: 'भौतिक दवा सूची के विवरण से मेल नहीं खाती थी।',
    mr: 'प्रत्यक्ष औषध सूचीतील तपशीलाशी जुळले नाही.',
  },
  QUANTITY_MISMATCH: {
    hi: 'भौतिक मात्रा अपेक्षित संख्या से भिन्न पाई गई।',
    mr: 'प्रत्यक्ष प्रमाण अपेक्षित संख्येपेक्षा वेगळे आढळले.',
  },
  OTHER: {
    hi: 'फार्मासिस्ट/प्राप्ति गुणवत्ता जांच में सुरक्षा चिंता दर्ज की गई।',
    mr: 'फार्मासिस्ट किंवा पावती तपासणीत गुणवत्ता/सुरक्षा त्रुटी नोंदवली.',
  },
};

const ACTION_LABELS = {
  call_112: { en: 'Call 112 (Emergency)', hi: '112 पर कॉल करें (आपातकाल)', mr: '112 वर कॉल करा (तात्काळ)' },
  open_latest_donation: { en: 'Open my latest donation', hi: 'मेरा नवीनतम दान खोलें', mr: 'माझी ताजी देणगी उघडा' },
  generate_qr: { en: 'Generate handover QR page', hi: 'हैंडओवर QR पेज खोलें', mr: 'हस्तांतरण QR पृष्ठ उघडा' },
  find_nearby_ngos: { en: 'Find nearby NGOs', hi: 'नज़दीकी NGO खोजें', mr: 'जवळचे NGO शोधा' },
  open_donate: { en: 'Donate again', hi: 'फिर से दान करें', mr: 'पुन्हा दान करा' },
  open_disposal: { en: 'Dispose safely guide', hi: 'सुरक्षित निपटान केंद्र देखें', mr: 'सुरक्षित विल्हेवाट मार्गदर्शन पहा' },
  contact_admin: { en: 'Contact admin / Report a problem', hi: 'एडमिन से संपर्क / समस्या दर्ज करें', mr: 'प्रशासकाशी संपर्क / समस्या नोंदवा' },
  ngo_find: { en: 'Browse Find Medicines', hi: 'दवाइयाँ खोजें खोलें', mr: 'औषधे शोधा उघडा' },
  ngo_scan: { en: 'Open Handover QR Scanner', hi: 'हैंडओवर QR स्कैनर खोलें', mr: 'हस्तांतरण QR स्कॅनर उघडा' },
  ngo_inventory: { en: 'Open NGO Inventory', hi: 'NGO इन्वेंटरी खोलें', mr: 'NGO साठा उघडा' },
  pharma_queue: { en: 'Open Verification Queue', hi: 'सत्यापन कतार खोलें', mr: 'पडताळणी रांग उघडा' },
};

const DONATION_STATUS_TEXT = {
  en: {
    draft: 'Draft: complete all steps and submit your donation for pharmacist review.',
    submitted: 'Submitted: waiting in queue for a licensed pharmacist to claim and review.',
    under_verification: 'Under verification: a pharmacist is reviewing your declared details and photos.',
    more_info_required: 'More information requested: open your donation to review the pharmacist question and update details.',
    approved: 'Approved: your medicines passed verification and can now be offered to nearby verified NGOs.',
    matched: 'Matched: an NGO claim is accepted; proceed to schedule pickup and open your Handover QR Pass.',
    handed_over: 'Handed over: physical transfer has taken place or completed.',
    completed: 'Completed: medicines were verified and received in the custody ledger.',
    screening_rejected: 'Automated screening rejected all items: see rejection reasons or dispose safely.',
    rejected: 'Rejected by pharmacist: review stored reasons below and dispose safely if needed.',
    cancelled: 'Cancelled donation.',
  },
  hi: {
    draft: 'ड्राफ़्ट: सभी चरण पूरे करें और फार्मासिस्ट समीक्षा के लिए सबमिट करें।',
    submitted: 'सबमिट किया गया: फार्मासिस्ट समीक्षा की प्रतीक्षा में।',
    under_verification: 'सत्यापन जारी: फार्मासिस्ट आपके विवरण और फ़ोटो की जांच कर रहे हैं।',
    more_info_required: 'अधिक जानकारी आवश्यक: अपना दान खोलकर फार्मासिस्ट का प्रश्न देखें और उत्तर दें।',
    approved: 'स्वीकृत: आपकी दवाएँ सत्यापित हैं और अब नज़दीकी NGO को प्रस्तावित की जा सकती हैं।',
    matched: 'मैच हो गया: NGO दावा स्वीकार हो चुका है; पिकअप तय करें और हैंडओवर QR पास खोलें।',
    handed_over: 'हैंडओवर किया गया: भौतिक हस्तांतरण दर्ज हो चुका है।',
    completed: 'पूर्ण: दवाएँ सत्यापित होकर प्राप्त की जा चुकी हैं।',
    screening_rejected: 'स्वचालित जांच में सभी मद अस्वीकृत: नीचे कारण देखें या सुरक्षित निपटान करें।',
    rejected: 'फार्मासिस्ट द्वारा अस्वीकृत: कारण नीचे देखें।',
    cancelled: 'रद्द किया गया दान।',
  },
  mr: {
    draft: 'मसुदा: सर्व टप्पे पूर्ण करून फार्मासिस्ट पडताळणीसाठी सबमिट करा.',
    submitted: 'सबमिट केले: फार्मासिस्ट पडताळणीच्या प्रतीक्षेत आहे.',
    under_verification: 'पडताळणी सुरू: फार्मासिस्ट तुमची माहिती आणि फोटो तपासत आहेत.',
    more_info_required: 'अधिक माहिती आवश्यक: देणगी उघडून फार्मासिस्टचा प्रश्न पहा आणि उत्तर द्या.',
    approved: 'मंजूर: तुमची औषधे तपासली आहेत आणि आता जवळच्या NGO ला देऊ शकता.',
    matched: 'मॅच झाले: NGO विनंती स्वीकारली आहे; पिकअप ठरवा आणि हस्तांतरण QR पास उघडा.',
    handed_over: 'हस्तांतरित: प्रत्यक्ष हस्तांतरण नोंदवले गेले आहे.',
    completed: 'पूर्ण: औषधे पडताळून प्राप्त केली गेली आहेत.',
    screening_rejected: 'स्वयंचलित तपासणीत सर्व आयटम नाकारले: कारणे पहा किंवा सुरक्षित विल्हेवाट लावा.',
    rejected: 'फार्मासिस्टकडून नाकारले: खाली कारणे पहा.',
    cancelled: 'रद्द केलेली देणगी.',
  },
};

const KNOWN_REASON_MAPS = {
  ...AUTO_SCREENING_REJECTION_REASONS,
  ...REJECTION_REASON_LABELS,
  ...RECEIPT_REJECTION_LABELS,
};

export function pickLang(obj, lang = 'en') {
  if (!obj || typeof obj !== 'object') return '';
  return obj[lang] || obj.en || '';
}

function getTodayIstDateKey(now = new Date()) {
  return DateTime.fromJSDate(now, { zone: TIMEZONE }).toFormat('yyyy-MM-dd');
}

function explainReasonCode(code, lang = 'en', fallbackText = '') {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (lang !== 'en' && REASON_TRANSLATIONS[cleanCode]?.[lang]) {
    return REASON_TRANSLATIONS[cleanCode][lang];
  }
  if (KNOWN_REASON_MAPS[cleanCode]) {
    return KNOWN_REASON_MAPS[cleanCode];
  }
  return fallbackText || (lang === 'hi' ? 'सुरक्षा या गुणवत्ता नियम से संबंधित कारण।' : lang === 'mr' ? 'सुरक्षा किंवा गुणवत्ता नियमाशी संबंधित कारण.' : 'Quality or eligibility policy check failed.');
}

function makeAction(id, route, extras = {}, lang = 'en') {
  return {
    id,
    route,
    label: pickLang(ACTION_LABELS[id], lang) || id,
    ...extras,
  };
}

function defaultContactAdminRoute(role) {
  if (role === ROLES.NGO) return '/ngo/handovers';
  if (role === ROLES.PHARMACIST) return '/pharmacist/verification';
  if (role === ROLES.ADMIN) return '/admin/safety';
  return '/donor/donations';
}

async function getDonorLatestReferences(userId) {
  const [latestDonation, scheduledTransfer] = await Promise.all([
    Donation.findOne({ donorId: userId, status: { $ne: DONATION_STATUS.CANCELLED } })
      .sort({ createdAt: -1 })
      .select('_id donationCode status')
      .lean(),
    Transfer.findOne({ donorId: userId, status: { $in: [TRANSFER_STATUS.SCHEDULED, TRANSFER_STATUS.PARTIALLY_COMPLETED] } })
      .sort({ updatedAt: -1 })
      .select('_id transferCode status donationId')
      .lean(),
  ]);
  return { latestDonation, scheduledTransfer };
}

async function buildRejectionAnswer({ user, context, lang }) {
  const ownerFilter = { donorId: user._id };
  if (context?.donationId) {
    ownerFilter._id = context.donationId;
  }

  // Only inspect donations strictly owned by req.user._id
  const donations = await Donation.find(ownerFilter)
    .sort({ updatedAt: -1 })
    .limit(5)
    .select('_id donationCode status updatedAt')
    .lean();

  const donationIds = donations.map((d) => d._id);
  const donationMap = new Map(donations.map((d) => [d._id.toString(), d]));

  const [flaggedItems, verifications, transfers] =
    donationIds.length > 0
      ? await Promise.all([
          Medicine.find({
            donorId: user._id,
            donationId: { $in: donationIds },
            $or: [
              { status: { $in: ['rejected', 'more_info_required', 'expired'] } },
              { 'screening.status': 'rejected' },
            ],
          })
            .select('_id donationId name status screening rejectionSource rejectionReasonText verificationState')
            .lean(),
          Verification.find({
            donationId: { $in: donationIds },
            decision: { $in: ['rejected', 'more_info_requested'] },
          })
            .sort({ verifiedAt: -1 })
            .select('medicineId decision reasonCode reason question requestedTypes')
            .lean(),
          Transfer.find({
            donorId: user._id,
            donationId: { $in: donationIds },
            'items.status': TRANSFER_ITEM_STATUS.REJECTED,
          })
            .select('_id transferCode donationId items')
            .lean(),
        ])
      : [[], [], []];

  const verifByMed = new Map();
  for (const v of verifications) {
    const key = v.medicineId?.toString();
    if (key && !verifByMed.has(key)) verifByMed.set(key, v);
  }

  const receiptRejByMed = new Map();
  const receiptOnlyItems = [];
  const flaggedIdSet = new Set(flaggedItems.map((m) => m._id.toString()));
  for (const tr of transfers) {
    for (const item of tr.items || []) {
      if (item.status === TRANSFER_ITEM_STATUS.REJECTED && item.medicineId) {
        const medKey = item.medicineId.toString();
        receiptRejByMed.set(medKey, {
          transferCode: tr.transferCode,
          reasonCode: item.reasonCode || 'OTHER',
          note: item.note || '',
        });
        if (!flaggedIdSet.has(medKey)) {
          flaggedIdSet.add(medKey);
          receiptOnlyItems.push({
            _id: item.medicineId,
            donationId: tr.donationId,
            name: item.snapshot?.name || 'Medicine item',
            status: 'rejected',
            screening: null,
          });
        }
      }
    }
  }
  const combinedItems = [...flaggedItems, ...receiptOnlyItems];

  const answerBlocks = [];
  let hasMoreInfo = false;

  for (const item of combinedItems) {
    const don = donationMap.get(item.donationId?.toString());
    const reasons = [];

    // 1. Stored Auto-Screening codes
    for (const r of item.screening?.reasons || []) {
      if (r?.code) {
        reasons.push({
          code: r.code,
          stage: 'auto_screening',
          explanation: explainReasonCode(r.code, lang, r.message),
        });
      }
    }

    // 2. Stored Pharmacist Verification reason code
    const ver = verifByMed.get(item._id.toString());
    if (ver) {
      if (ver.decision === 'more_info_requested') hasMoreInfo = true;
      const vCode = ver.reasonCode || (ver.decision === 'more_info_requested' ? 'MORE_INFO_REQUESTED' : 'OTHER');
      reasons.push({
        code: vCode,
        stage: 'pharmacist',
        explanation:
          explainReasonCode(vCode, lang, ver.reason || ver.question) +
          (ver.reason ? ` — ${ver.reason}` : ver.question ? ` — ${ver.question}` : ''),
      });
    } else if (item.status === 'rejected' && item.rejectionReasonText && reasons.length === 0) {
      reasons.push({
        code: item.rejectionSource === 'auto_screening' ? 'SCREENING_RULE' : 'OTHER',
        stage: item.rejectionSource || 'pharmacist',
        explanation: item.rejectionReasonText,
      });
    }

    // 3. Stored Receipt Rejection reason code
    const rcpt = receiptRejByMed.get(item._id.toString());
    if (rcpt) {
      reasons.push({
        code: rcpt.reasonCode,
        stage: 'receipt',
        explanation:
          explainReasonCode(rcpt.reasonCode, lang) +
          (rcpt.note ? ` — ${rcpt.note}` : ''),
      });
    }

    if (item.status === 'more_info_required') hasMoreInfo = true;

    if (reasons.length > 0 || item.status === 'expired') {
      if (reasons.length === 0 && item.status === 'expired') {
        reasons.push({
          code: 'EXPIRED',
          stage: 'expiry',
          explanation: explainReasonCode('EXPIRED', lang),
        });
      }
      answerBlocks.push({
        type: 'item_reason',
        donationCode: don?.donationCode || '',
        medicineName: item.name,
        itemStatus: item.status,
        reasons,
      });
    }
  }

  const refs = await getDonorLatestReferences(user._id);
  const actions = [];
  if (refs.latestDonation?._id) {
    actions.push(makeAction('open_latest_donation', `/donor/donations/${refs.latestDonation._id}`, {}, lang));
  }
  if (hasMoreInfo && refs.latestDonation?._id) {
    actions.push(makeAction('open_donate', `/donor/donate/${refs.latestDonation._id}`, {}, lang));
  } else {
    actions.push(makeAction('open_donate', '/donor/donate', {}, lang));
  }
  actions.push(makeAction('open_disposal', '/disposal', {}, lang));

  if (answerBlocks.length === 0) {
    return {
      answerBlocks: [
        {
          type: 'text',
          title: pickLang(
            {
              en: 'No rejected items found on your account',
              hi: 'आपके खाते में कोई अस्वीकृत मद नहीं मिली',
              mr: 'तुमच्या खात्यात कोणतेही नाकारलेले औषध सापडले नाही',
            },
            lang
          ),
          body: pickLang(
            {
              en: 'None of your recent donations show screening, pharmacist, or receipt rejections. Open your donations list or check eligible items to donate again.',
              hi: 'आपके हाल के दान में कोई अस्वीकृति दर्ज नहीं है। आप अपने दान देख सकते हैं या नया दान शुरू कर सकते हैं।',
              mr: 'तुमच्या अलीकडील देणग्यांमध्ये कोणताही नकार आढळला नाही. तुम्ही तुमच्या देणग्या पाहू शकता किंवा नवीन दान सुरू करू शकता.',
            },
            lang
          ),
        },
      ],
      actions,
    };
  }

  answerBlocks.unshift({
    type: 'text',
    title: pickLang(
      {
        en: 'Rejection & review details for your medicines',
        hi: 'आपकी दवाइयों की अस्वीकृति का कारण',
        mr: 'तुमच्या औषधांच्या नकाराचे कारण',
      },
      lang
    ),
    body: pickLang(
      {
        en: hasMoreInfo
          ? 'Some items need clearer photos or details, or were rejected by safety rules. Next step: update clarification items or safely dispose of ineligible ones.'
          : 'Safety/quality reasons stored for your items are listed below. You can donate eligible sealed packs or use Safe Disposal Points for ineligible medicines.',
        hi: 'आपकी मदों के लिए दर्ज कारण नीचे दिए गए हैं। पात्र सीलबंद दवाएँ दोबारा दान करें या अनुपयुक्त दवाओं का सुरक्षित निपटान करें।',
        mr: 'तुमच्या वस्तूंसाठी नोंदवलेली कारणे खालीलप्रमाणे आहेत. पात्र सीलबंद औषधे पुन्हा दान करा किंवा अपात्र औषधांची सुरक्षित विल्हेवाट लावा.',
      },
      lang
    ),
  });

  return { answerBlocks, actions };
}

async function buildStatusAnswer({ user, context, lang }) {
  const filter = { donorId: user._id };
  if (context?.donationId) {
    filter._id = context.donationId;
  }

  const donation = await Donation.findOne(filter)
    .sort({ createdAt: -1 })
    .select('_id donationCode status createdAt updatedAt')
    .lean();

  if (!donation) {
    return {
      answerBlocks: [
        {
          type: 'text',
          title: pickLang(
            {
              en: 'No donations found yet',
              hi: 'अभी तक कोई दान दर्ज नहीं है',
              mr: 'अद्याप कोणतीही देणगी नोंदवलेली नाही',
            },
            lang
          ),
          body: pickLang(
            {
              en: 'You do not have any submitted or draft donations yet. Start a new donation anytime.',
              hi: 'आपके खाते में अभी कोई दान नहीं है। आप कभी भी नया दान शुरू कर सकते हैं।',
              mr: 'तुमच्या खात्यात अद्याप देणगी नाही. तुम्ही कधीही नवीन दान सुरू करू शकता.',
            },
            lang
          ),
        },
      ],
      actions: [makeAction('open_donate', '/donor/donate', {}, lang)],
    };
  }

  const [activeClaim, latestTransfer] = await Promise.all([
    Claim.findOne({
      donorId: user._id,
      donationId: donation._id,
      status: { $in: [CLAIM_STATUS.PENDING, CLAIM_STATUS.ACCEPTED] },
    })
      .sort({ createdAt: -1 })
      .select('status initiatedBy claimCode')
      .lean(),
    Transfer.findOne({
      donorId: user._id,
      donationId: donation._id,
    })
      .sort({ updatedAt: -1 })
      .select('_id transferCode status')
      .lean(),
  ]);

  const statusExplanation =
    DONATION_STATUS_TEXT[lang]?.[donation.status] ||
    DONATION_STATUS_TEXT.en[donation.status] ||
    donation.status;

  const blocks = [
    {
      type: 'status',
      donationCode: donation.donationCode,
      status: donation.status,
      claimStatus: activeClaim?.status || null,
      transferCode: latestTransfer?.transferCode || null,
      transferStatus: latestTransfer?.status || null,
      title: `${donation.donationCode} — ${donation.status.replace(/_/g, ' ')}`,
      body: statusExplanation,
    },
  ];

  const actions = [makeAction('open_latest_donation', `/donor/donations/${donation._id}`, {}, lang)];
  if (
    latestTransfer &&
    [TRANSFER_STATUS.SCHEDULED, TRANSFER_STATUS.PARTIALLY_COMPLETED].includes(latestTransfer.status)
  ) {
    actions.push(makeAction('generate_qr', `/donor/handovers/${latestTransfer._id}`, {}, lang));
  }
  if (donation.status === DONATION_STATUS.APPROVED) {
    actions.push(makeAction('find_nearby_ngos', '/donor/nearby', {}, lang));
  }
  if (donation.status === DONATION_STATUS.DRAFT) {
    actions.push(makeAction('open_donate', `/donor/donate/${donation._id}`, {}, lang));
  }

  return { answerBlocks: blocks, actions };
}

function buildStaticFaqAnswer(intentObj, user, refs, lang) {
  const blocks = [
    {
      type: 'text',
      title: pickLang(intentObj.title, lang),
      body: pickLang(intentObj.summary, lang),
      steps: Array.isArray(intentObj.steps?.[lang] || intentObj.steps?.en)
        ? intentObj.steps[lang] || intentObj.steps.en
        : [],
    },
  ];

  const actions = [];
  for (const act of intentObj.actions || []) {
    actions.push(makeAction(act.id, act.route, {}, lang));
  }
  if (user.role === ROLES.DONOR && refs.latestDonation?._id && !actions.some((a) => a.id === 'open_latest_donation')) {
    actions.push(makeAction('open_latest_donation', `/donor/donations/${refs.latestDonation._id}`, {}, lang));
  }
  if (user.role === ROLES.DONOR && refs.scheduledTransfer?._id && !actions.some((a) => a.id === 'generate_qr')) {
    actions.push(makeAction('generate_qr', `/donor/handovers/${refs.scheduledTransfer._id}`, {}, lang));
  }

  return { answerBlocks: blocks, actions };
}

async function incrementHelpStat(intentId, role, field = 'askCount') {
  try {
    const inc = { [field]: 1 };
    const set = field === 'askCount' ? { lastAskedAt: new Date() } : {};
    await HelpStat.updateOne(
      { intentId, role, dateKey: getTodayIstDateKey() },
      { $inc: inc, ...(Object.keys(set).length > 0 ? { $set: set } : {}) },
      { upsert: true }
    );
  } catch (err) {
    logger.warn({ reason: err?.message || 'help_stat_failed', intentId }, 'HelpStat increment failed');
  }
}

/**
 * Resolves a deterministic help query strictly for the authenticated user without storing or logging query text.
 */
export async function askHelpAssistant({ user, text, context = {} } = {}) {
  const lang = ['en', 'hi', 'mr'].includes(context?.language)
    ? context.language
    : ['en', 'hi', 'mr'].includes(user?.language)
      ? user.language
      : 'en';

  const matched = matchHelpIntent({
    text,
    role: user?.role || ROLES.DONOR,
    language: lang,
    intentsData: HELP_INTENTS_DATA,
  });

  const disclaimer = pickLang(HELP_INTENTS_DATA.disclaimer, lang);
  let answerBlocks = [];
  let actions = [];
  let feedbackAllowed = true;

  if (matched.intent === 'safety_emergency') {
    feedbackAllowed = false;
    answerBlocks = [
      {
        type: 'emergency',
        title: pickLang(
          {
            en: 'Medical Emergency — Call 112',
            hi: 'चिकित्सीय आपातकाल — तुरंत 112 पर कॉल करें',
            mr: 'वैद्यकीय आणीबाणी — ताबडतोड 112 वर कॉल करा',
          },
          lang
        ),
        body: pickLang(
          {
            en: 'If someone is in immediate danger, unconscious, having trouble breathing, or experiencing an overdose/poisoning, Call 112 (or local emergency services) immediately. MediBridge cannot provide emergency medical care.',
            hi: 'यदि किसी व्यक्ति को गंभीर स्वास्थ्य संकट, बेहोशी, सांस लेने में कठिनाई या ओवरडोज़/जहर की स्थिति है, तो तुरंत 112 पर कॉल करें। मेडीब्रिज आपातकालीन चिकित्सीय सेवा नहीं देता है।',
            mr: 'एखाद्या व्यक्तीला तात्काळ धोका, बेशुद्धी, श्वासोच्छ्वासाचा त्रास किंवा ओव्हरडोस झाल्यास ताबडतोड 112 वर कॉल करा. मेडीब्रिज आपत्कालीन वैद्यकीय सेवा देत नाही.',
          },
          lang
        ),
      },
    ];
    actions = [makeAction('call_112', null, { type: 'tel', href: 'tel:112' }, lang)];
  } else if (matched.intent === 'safety_medical_redirect') {
    answerBlocks = [
      {
        type: 'medical_redirect',
        title: pickLang(
          {
            en: 'Ask a licensed pharmacist or doctor',
            hi: 'लाइसेंस प्राप्त फार्मासिस्ट या डॉक्टर से पूछें',
            mr: 'परवानाधारक फार्मासिस्ट किंवा डॉक्टरांचा सल्ला घ्या',
          },
          lang
        ),
        body: pickLang(
          {
            en: 'This is an automated help guide, not medical advice. MediBridge never provides dosages, safety-to-take judgements, diagnoses, or legal advice. Please consult a qualified doctor or pharmacist. For emergencies, call 112.',
            hi: 'यह एक स्वचालित सहायता मार्गदर्शिका है, चिकित्सीय सलाह नहीं। मेडीब्रिज खुराक, दवा सुरक्षित होने का निर्णय, निदान या कानूनी सलाह नहीं देता। कृपया डॉक्टर या फार्मासिस्ट से सलाह लें। आपातकाल में 112 पर कॉल करें।',
            mr: 'ही एक स्वयंचलित मदत मार्गदर्शिका आहे, वैद्यकीय सल्ला नाही. मेडीब्रिज डोस, औषध सुरक्षित आहे का याचा निर्णय, निदान किंवा कायदेशीर सल्ला देत नाही. कृपया डॉक्टर किंवा फार्मासिस्टना विचारा. आणीबाणीत 112 वर कॉल करा.',
          },
          lang
        ),
      },
    ];
    actions = [makeAction('call_112', null, { type: 'tel', href: 'tel:112' }, lang)];
  } else if (matched.intent === 'why_rejected') {
    const res = await buildRejectionAnswer({ user, context, lang });
    answerBlocks = res.answerBlocks;
    actions = res.actions;
  } else if (matched.intent === 'status_check') {
    const res = await buildStatusAnswer({ user, context, lang });
    answerBlocks = res.answerBlocks;
    actions = res.actions;
  } else if (matched.intent.startsWith('faq_')) {
    const intentObj = (HELP_INTENTS_DATA.intents || []).find((i) => i.id === matched.intent);
    const refs =
      user?.role === ROLES.DONOR
        ? await getDonorLatestReferences(user._id)
        : { latestDonation: null, scheduledTransfer: null };
    if (intentObj) {
      const res = buildStaticFaqAnswer(intentObj, user, refs, lang);
      answerBlocks = res.answerBlocks;
      actions = res.actions;
    }
  } else {
    feedbackAllowed = false;
    answerBlocks = [
      {
        type: 'fallback',
        title: pickLang(
          {
            en: "I didn't find an exact match",
            hi: 'सटीक उत्तर नहीं मिला',
            mr: 'नेमके उत्तर सापडले नाही',
          },
          lang
        ),
        body: pickLang(
          {
            en: 'Choose a help topic below or contact an admin / report a problem from your dashboard.',
            hi: 'नीचे दिए गए विषयों में से चुनें या अपने डैशबोर्ड से एडमिन से संपर्क करें / समस्या दर्ज करें।',
            mr: 'खालील मदत विषयांमधून निवडा किंवा तुमच्या डॅशबोर्डवरून प्रशासकाशी संपर्क साधा / समस्या नोंदवा.',
          },
          lang
        ),
      },
    ];
    actions = [makeAction('contact_admin', defaultContactAdminRoute(user?.role), {}, lang)];
  }

  // Record ONLY intentId + role count (never raw message text or userId)
  await incrementHelpStat(matched.intent, user?.role || ROLES.DONOR, 'askCount');

  return {
    intent: matched.intent,
    confidence: matched.confidence,
    disclaimer,
    feedbackAllowed,
    answerBlocks,
    actions,
    topSuggestions: matched.topSuggestions,
  };
}

/**
 * Records anonymous helpfulness vote (`helpfulYes` or `helpfulNo`) keyed strictly by intentId.
 */
export async function recordHelpFeedback({ user, intentId, helpful }) {
  const validIds = new Set([
    'unknown',
    'safety_emergency',
    'safety_medical_redirect',
    ...(HELP_INTENTS_DATA.intents || []).map((i) => i.id),
  ]);
  const cleanId = validIds.has(intentId) ? intentId : 'unknown';
  await incrementHelpStat(
    cleanId,
    user?.role || ROLES.DONOR,
    helpful ? 'helpfulYes' : 'helpfulNo'
  );
  return { recorded: true, intentId: cleanId };
}

/**
 * Counts-only admin overview across Help Assistant topics (`days` rolling IST window).
 * Returns zero message text and zero user identifiers.
 */
export async function getAdminHelpStats({ days = 30 } = {}) {
  const startKey = nowIST().minus({ days: Math.max(1, days) - 1 }).toFormat('yyyy-MM-dd');
  const rows = await HelpStat.aggregate([
    { $match: { dateKey: { $gte: startKey } } },
    {
      $group: {
        _id: '$intentId',
        askCount: { $sum: '$askCount' },
        helpfulYes: { $sum: '$helpfulYes' },
        helpfulNo: { $sum: '$helpfulNo' },
        lastAskedAt: { $max: '$lastAskedAt' },
      },
    },
    { $sort: { askCount: -1, _id: 1 } },
  ]);

  let totalAsks = 0;
  let unansweredCount = 0;
  let totalYes = 0;
  let totalNo = 0;

  const topIntents = rows.map((r) => {
    const askCount = r.askCount || 0;
    const yes = r.helpfulYes || 0;
    const no = r.helpfulNo || 0;
    const votes = yes + no;
    totalAsks += askCount;
    if (r._id === 'unknown') unansweredCount += askCount;
    totalYes += yes;
    totalNo += no;
    return {
      intentId: r._id,
      askCount,
      helpfulYes: yes,
      helpfulNo: no,
      helpfulRatioPct: votes > 0 ? Math.round((yes / votes) * 100) : null,
      lastAskedAt: r.lastAskedAt || null,
    };
  });

  const helpfulTotal = totalYes + totalNo;
  return {
    windowDays: days,
    totalAsks,
    unansweredCount,
    helpfulYes: totalYes,
    helpfulNo: totalNo,
    helpfulTotal,
    helpfulRatioPct: helpfulTotal > 0 ? Math.round((totalYes / helpfulTotal) * 100) : null,
    topIntents: topIntents.slice(0, 15),
  };
}
