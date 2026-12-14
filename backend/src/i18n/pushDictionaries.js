import { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES } from '../config/constants.js';

const PUSH_MESSAGES = {
  en: {
    title: 'MediBridge: you have an update',
    categories: {
      match: 'A donation or request needs your response.',
      handover: 'There is a handover update on your account.',
      verification: 'A verification update is waiting for your review.',
      expiry: 'Please review an upcoming medicine expiry alert.',
      safety: 'Important account or safety notice from MediBridge.',
      system: 'Open MediBridge to view your latest notification.',
    },
  },
  hi: {
    title: 'MediBridge: आपके लिए एक नया अपडेट है',
    categories: {
      match: 'किसी दान या अनुरोध पर आपकी प्रतिक्रिया की प्रतीक्षा है।',
      handover: 'आपके खाते पर हैंडओवर से जुड़ा नया अपडेट है।',
      verification: 'सत्यापन से जुड़ा एक नया अपडेट उपलब्ध है।',
      expiry: 'कृपया दवा समाप्ति की चेतावनी की जाँच करें।',
      safety: 'MediBridge की ओर से महत्वपूर्ण सुरक्षा सूचना।',
      system: 'अपनी नवीनतम सूचना देखने के लिए MediBridge खोलें।',
    },
  },
  mr: {
    title: 'MediBridge: तुमच्यासाठी नवीन अपडेट आहे',
    categories: {
      match: 'एका देणगी किंवा विनंतीवर तुमचा प्रतिसाद हवा आहे.',
      handover: 'तुमच्या खात्यावर हस्तांतरणाबाबत अपडेट आहे.',
      verification: 'पडताळणीबाबत नवीन अपडेट उपलब्ध आहे.',
      expiry: 'कृपया औषध कालबाह्यता सूचना तपासा.',
      safety: 'MediBridge कडून महत्त्वाची सुरक्षा सूचना.',
      system: 'तुमची नवीन सूचना पाहण्यासाठी MediBridge उघडा.',
    },
  },
};

export function resolvePushLanguage(lang) {
  return SUPPORTED_LANGUAGES.includes(lang) ? lang : DEFAULT_LANGUAGE;
}

export function getPrivacySafePushCopy(lang = DEFAULT_LANGUAGE, category = 'system') {
  const safeLang = resolvePushLanguage(lang);
  const dict = PUSH_MESSAGES[safeLang] || PUSH_MESSAGES.en;
  const body = dict.categories[category] || dict.categories.system;
  return {
    title: dict.title,
    body,
  };
}
