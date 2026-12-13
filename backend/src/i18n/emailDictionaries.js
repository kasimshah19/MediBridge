/**
 * Localized email template dictionaries for English ('en'), Hindi ('hi'), and Marathi ('mr').
 * Terminology strictly follows docs/i18n/GLOSSARY.md.
 */
const DICTIONARIES = {
  en: {
    htmlLang: 'en',
    greeting: (name) => `Hello ${name || 'User'},`,
    footerTitle: 'MediBridge Healthcare Platform • Regulated Medicine Exchange Network',
    footerDisclaimer:
      'This is an automated transactional message regarding your MediBridge account. No marketing tracking pixels or third-party cookies are used.',

    passwordReset: {
      badge: 'Security Verification',
      heading: 'Password Reset Request',
      subject: 'MediBridge - Password Reset Request',
      body1:
        'We received a request to reset your password for your MediBridge account. Click the button below to choose a new password:',
      body2:
        'This password reset link will expire in <strong>15 minutes</strong>. If you did not request a password reset, you can safely ignore this email.',
      button: 'Reset My Password',
    },

    orgVerified: {
      badge: '✓ Verification Approved',
      heading: (name) => `Congratulations, ${name || 'Partner'}!`,
      subject: (orgName) => `MediBridge - Organization Verified (${orgName})`,
      body1: (orgName) =>
        `Your organization <strong>${orgName}</strong> has been officially verified on the MediBridge platform.`,
      body2:
        'You can now request medicines, match with verified donations within your service radius, and manage redistributions securely.',
      button: 'Access NGO Dashboard',
    },

    orgRejected: {
      badge: 'Action Required',
      heading: (orgName) => `Verification Update for ${orgName}`,
      subject: (orgName) => `MediBridge - Action Required: Organization Verification (${orgName})`,
      noteLabel: 'Administrator Note:',
      defaultNote: 'Please review your uploaded documents and details.',
      body1:
        'Thank you for submitting your organization documents. During the administrative review, our compliance team noted that further adjustments or documentation are required before approval.',
      body2:
        'You can review the feedback, update your information, and resubmit directly through your portal:',
      button: 'Edit & Resubmit Application',
    },

    userApproved: {
      badge: '✓ Credentials Approved',
      heading: (name) => `Welcome to MediBridge, ${name}!`,
      subject: 'MediBridge - Account Approved',
      body1: 'Your license credentials have been reviewed and approved by the system administration.',
      body2: 'Your account is now fully active with complete verification privileges.',
      button: 'Open Workspace',
    },

    userRejected: {
      badge: 'Application Update',
      heading: 'Application Status Update',
      subject: 'MediBridge - Application Status Update',
      noteLabel: 'Administrator Note:',
      defaultNote: 'Credentials could not be verified.',
      body1: (role) =>
        `Your registration as a ${role} was reviewed by administration. Please inspect the administrator feedback above.`,
      body2: 'If you have questions, please reach out to MediBridge support.',
    },

    expiryAlert: {
      badgeExpired: 'EXPIRED',
      badgeWarning: 'EXPIRING SOON',
      heading: 'Medicine Shelf-Life Update',
      subjectExpired: (count) =>
        `MediBridge Alert - ${count} Medicine${count === 1 ? '' : 's'} Expired`,
      subjectWarning: (count) =>
        `MediBridge Alert - ${count} Medicine${count === 1 ? '' : 's'} Expiring in 30 Days`,
      bodyExpired: (count) =>
        `${count} of your medicine${count === 1 ? '' : 's'} reached expiry and ${count === 1 ? 'has' : 'have'} been retired from the donation network.`,
      bodyWarning: (count) =>
        `${count} of your medicine${count === 1 ? '' : 's'} will expire within the next 30 days.`,
      body2: 'You can check status and details in your Expiry Tracker dashboard.',
      button: 'View Expiry Tracker',
    },

    verificationDecision: {
      badge: 'Verification Complete',
      heading: 'Pharmacist Review Complete',
      subject: (donationCode) => `MediBridge - Verification Results for Donation ${donationCode}`,
      approvedLabel: 'Approved medicines:',
      rejectedLabel: 'Rejected medicines:',
      body1: (donationCode) =>
        `A licensed pharmacist has completed the medical verification for donation <strong>${donationCode}</strong>.`,
      body2: 'Click below to inspect the details, reasons, and next steps:',
      button: 'View Donation Status',
    },

    verificationMoreInfo: {
      badge: 'Action Required',
      heading: 'Pharmacist Clarification Needed',
      subject: (medicineName, donationCode) =>
        `MediBridge - Clarification Requested for ${medicineName} (${donationCode})`,
      questionLabel: 'Pharmacist Question:',
      body1: (medicineName, donationCode) =>
        `During the verification of <strong>${medicineName}</strong> in donation <strong>${donationCode}</strong>, the reviewing pharmacist requested additional information.`,
      body2: 'Please log in to your dashboard to answer the question or provide clearer photos.',
      button: 'Respond to Pharmacist',
    },

    accountStatusChanged: {
      updatedTitle: 'Account Status Updated',
      updatedMsg: 'Your account status has been updated.',
      suspendedTitle: 'Account Suspended',
      suspendedMsg: (reason) =>
        `Your MediBridge account has been temporarily suspended by an administrator.${reason ? ` Reason: ${reason}` : ''}`,
      blockedTitle: 'Account Access Terminated',
      blockedMsg: (reason) =>
        `Your MediBridge account has been permanently blocked.${reason ? ` Reason: ${reason}` : ''}`,
      reactivatedTitle: 'Account Reactivated',
      reactivatedMsg:
        'Your MediBridge account has been reactivated. You may now sign in and resume full platform activities.',
      body2: 'If you believe this is in error or have questions, please reach out to MediBridge support.',
    },
  },

  hi: {
    htmlLang: 'hi',
    greeting: (name) => `नमस्ते ${name || 'उपयोगकर्ता'},`,
    footerTitle: 'MediBridge स्वास्थ्य मंच • विनियमित दवा साझाकरण नेटवर्क',
    footerDisclaimer:
      'यह आपके MediBridge खाते से जुड़ा एक स्वचालित लेन-देन संदेश है। इसमें किसी मार्केटिंग ट्रैकिंग पिक्सेल या तृतीय-पक्ष कुकी का उपयोग नहीं किया जाता है।',

    passwordReset: {
      badge: 'सुरक्षा सत्यापन',
      heading: 'पासवर्ड रीसेट अनुरोध',
      subject: 'MediBridge - पासवर्ड रीसेट अनुरोध',
      body1:
        'हमें आपके MediBridge खाते का पासवर्ड बदलने का अनुरोध प्राप्त हुआ है। नया पासवर्ड सेट करने के लिए नीचे दिए गए बटन पर क्लिक करें:',
      body2:
        'यह पासवर्ड रीसेट लिंक <strong>15 मिनट</strong> में समाप्त हो जाएगा। यदि आपने यह अनुरोध नहीं किया है, तो कृपया इस ईमेल को अनदेखा करें।',
      button: 'नया पासवर्ड सेट करें',
    },

    orgVerified: {
      badge: '✓ सत्यापन स्वीकृत',
      heading: (name) => `बधाई हो, ${name || 'सहयोगी'}!`,
      subject: (orgName) => `MediBridge - संस्था सत्यापित (${orgName})`,
      body1: (orgName) =>
        `आपकी संस्था <strong>${orgName}</strong> को MediBridge मंच पर आधिकारिक रूप से सत्यापित कर दिया गया है।`,
      body2:
        'अब आप अपने सेवा क्षेत्र में दवाइयों की आवश्यकता पोस्ट कर सकते हैं, सत्यापित दान से मिलान कर सकते हैं और सुरक्षित रूप से वितरण प्रबंधित कर सकते हैं।',
      button: 'NGO डैशबोर्ड खोलें',
    },

    orgRejected: {
      badge: 'कार्रवाई आवश्यक',
      heading: (orgName) => `${orgName} के लिए सत्यापन अपडेट`,
      subject: (orgName) => `MediBridge - कार्रवाई आवश्यक: संस्था सत्यापन (${orgName})`,
      noteLabel: 'एडमिन टिप्पणी:',
      defaultNote: 'कृपया अपने अपलोड किए गए दस्तावेज़ और विवरण जांचें।',
      body1:
        'संस्था के दस्तावेज़ जमा करने के लिए धन्यवाद। समीक्षा के दौरान हमारी टीम ने पाया कि स्वीकृति से पहले कुछ विवरण या दस्तावेज़ अपडेट करना आवश्यक है।',
      body2:
        'आप नीचे दिए गए पोर्टल से टिप्पणी देख सकते हैं और संशोधित आवेदन फिर से जमा कर सकते हैं:',
      button: 'आवेदन संशोधित करें',
    },

    userApproved: {
      badge: '✓ लाइसेंस स्वीकृत',
      heading: (name) => `MediBridge में आपका स्वागत है, ${name}!`,
      subject: 'MediBridge - खाता स्वीकृत',
      body1: 'प्रशासन द्वारा आपके फार्मासिस्ट लाइसेंस विवरण की समीक्षा और स्वीकृति पूरी हो गई है।',
      body2: 'अब आपका खाता सभी सत्यापन कार्यों के लिए सक्रिय है।',
      button: 'कार्यक्षेत्र खोलें',
    },

    userRejected: {
      badge: 'आवेदन अपडेट',
      heading: 'आवेदन स्थिति सूचना',
      subject: 'MediBridge - आवेदन स्थिति सूचना',
      noteLabel: 'एडमिन टिप्पणी:',
      defaultNote: 'प्रदान किए गए विवरण सत्यापित नहीं हो सके।',
      body1: (role) =>
        `${role} के रूप में आपके पंजीकरण की समीक्षा की गई। कृपया ऊपर दी गई टिप्पणी देखें।`,
      body2: 'यदि आपको सहायता चाहिए, तो कृपया MediBridge सहायता टीम से संपर्क करें।',
    },

    expiryAlert: {
      badgeExpired: 'समाप्त (EXPIRED)',
      badgeWarning: 'शीघ्र समाप्ति चेतावनी',
      heading: 'दवा उपयोग अवधि अपडेट',
      subjectExpired: (count) => `MediBridge सूचना - ${count} दवाइयों की समाप्ति तिथि पूरी`,
      subjectWarning: (count) => `MediBridge सूचना - ${count} दवाइयाँ 30 दिनों में समाप्त होंगी`,
      bodyExpired: (count) =>
        `आपकी ${count} दवाइयों की समाप्ति तिथि (Expiry) पूरी हो चुकी है और उन्हें सक्रिय सूची से हटा दिया गया है।`,
      bodyWarning: (count) =>
        `आपकी ${count} दवाइयाँ अगले 30 दिनों के भीतर समाप्त होने वाली हैं।`,
      body2: 'आप अपने Expiry ट्रैकर में पूरा विवरण देख सकते हैं।',
      button: 'Expiry ट्रैकर देखें',
    },

    verificationDecision: {
      badge: 'सत्यापन पूर्ण',
      heading: 'फार्मासिस्ट समीक्षा पूर्ण हुई',
      subject: (donationCode) => `MediBridge - दान ${donationCode} का सत्यापन परिणाम`,
      approvedLabel: 'स्वीकृत दवाइयाँ:',
      rejectedLabel: 'अस्वीकृत दवाइयाँ:',
      body1: (donationCode) =>
        `लाइसेंस प्राप्त फार्मासिस्ट ने आपके दान <strong>${donationCode}</strong> की जांच पूरी कर ली है।`,
      body2: 'विस्तृत परिणाम, कारण और अगले चरण देखने के लिए नीचे क्लिक करें:',
      button: 'दान की स्थिति देखें',
    },

    verificationMoreInfo: {
      badge: 'स्पष्टीकरण आवश्यक',
      heading: 'फार्मासिस्ट ने अतिरिक्त जानकारी मांगी है',
      subject: (medicineName, donationCode) =>
        `MediBridge - ${medicineName} (${donationCode}) के लिए स्पष्टीकरण अनुरोध`,
      questionLabel: 'फार्मासिस्ट का प्रश्न:',
      body1: (medicineName, donationCode) =>
        `दान <strong>${donationCode}</strong> में <strong>${medicineName}</strong> के सत्यापन के दौरान फार्मासिस्ट ने अतिरिक्त जानकारी मांगी है।`,
      body2: 'कृपया अपने डैशबोर्ड में लॉग इन कर उत्तर दें या स्पष्ट फोटो अपलोड करें।',
      button: 'फार्मासिस्ट को उत्तर दें',
    },

    accountStatusChanged: {
      updatedTitle: 'खाता स्थिति अपडेट',
      updatedMsg: 'आपके खाते की स्थिति अपडेट की गई है।',
      suspendedTitle: 'खाता अस्थायी रूप से निलंबित',
      suspendedMsg: (reason) =>
        `प्रशासक द्वारा आपका MediBridge खाता अस्थायी रूप से निलंबित किया गया है।${reason ? ` कारण: ${reason}` : ''}`,
      blockedTitle: 'खाता पहुंच अवरुद्ध',
      blockedMsg: (reason) =>
        `आपका MediBridge खाता स्थायी रूप से अवरुद्ध किया गया है।${reason ? ` कारण: ${reason}` : ''}`,
      reactivatedTitle: 'खाता पुनः सक्रिय',
      reactivatedMsg:
        'आपका MediBridge खाता फिर से सक्रिय कर दिया गया है। अब आप साइन इन कर सकते हैं।',
      body2: 'यदि आपको लगता है कि यह त्रुटि से हुआ है, तो कृपया MediBridge सहायता से संपर्क करें।',
    },
  },

  mr: {
    htmlLang: 'mr',
    greeting: (name) => `नमस्कार ${name || 'वापरकर्ता'},`,
    footerTitle: 'MediBridge आरोग्य मंच • नियंत्रित औषध वितरण नेटवर्क',
    footerDisclaimer:
      'हा तुमच्या MediBridge खात्याशी संबंधित स्वयंचलित व्यवहार संदेश आहे. यामध्ये कोणतेही मार्केटिंग ट्रॅकिंग पिक्सेल किंवा तृतीय-पक्ष कुकीज वापरलेल्या नाहीत.',

    passwordReset: {
      badge: 'सुरक्षा पडताळणी',
      heading: 'पासवर्ड रीसेट विनंती',
      subject: 'MediBridge - पासवर्ड रीसेट विनंती',
      body1:
        'तुमच्या MediBridge खात्याचा पासवर्ड बदलण्याची विनंती प्राप्त झाली आहे. नवीन पासवर्ड सेट करण्यासाठी खालील बटणावर क्लिक करा:',
      body2:
        'ही पासवर्ड रीसेट लिंक <strong>15 मिनिटांत</strong> कालबाह्य होईल. तुम्ही ही विनंती केली नसल्यास, कृपया हा ईमेल दुर्लक्षित करा.',
      button: 'पासवर्ड रीसेट करा',
    },

    orgVerified: {
      badge: '✓ पडताळणी मंजूर',
      heading: (name) => `अभिनंदन, ${name || 'सहकारी'}!`,
      subject: (orgName) => `MediBridge - संस्था प्रमाणित झाली (${orgName})`,
      body1: (orgName) =>
        `तुमची संस्था <strong>${orgName}</strong> MediBridge मंचावर अधिकृतपणे प्रमाणित झाली आहे.`,
      body2:
        'आता तुम्ही तुमच्या सेवा क्षेत्रात औषधांची गरज नोंदवू शकता, प्रमाणित देणगीशी जुळवणी करू शकता आणि सुरक्षित हस्तांतरण व्यवस्थापित करू शकता.',
      button: 'NGO डॅशबोर्ड उघडा',
    },

    orgRejected: {
      badge: 'कृती आवश्यक',
      heading: (orgName) => `${orgName} साठी पडताळणी अद्यतन`,
      subject: (orgName) => `MediBridge - कृती आवश्यक: संस्था पडताळणी (${orgName})`,
      noteLabel: 'प्रशासक सूचना:',
      defaultNote: 'कृपया तुमची कागदपत्रे आणि माहिती तपासा.',
      body1:
        'तुमच्या संस्थेची कागदपत्रे सादर केल्याबद्दल धन्यवाद. पुनरावलोकनादरम्यान मंजुरीपूर्वी काही माहिती किंवा कागदपत्रे अद्ययावत करणे आवश्यक असल्याचे आढळले.',
      body2: 'तुम्ही खालील पोर्टलद्वारे सूचना पाहून अर्ज पुन्हा सादर करू शकता:',
      button: 'अर्ज दुरुस्त करा व पुन्हा पाठवा',
    },

    userApproved: {
      badge: '✓ परवाना मंजूर',
      heading: (name) => `MediBridge वर स्वागत आहे, ${name}!`,
      subject: 'MediBridge - खाते मंजूर',
      body1: 'प्रशासनाने तुमच्या फार्मासिस्ट परवाना तपशीलाची पडताळणी करून मंजुरी दिली आहे.',
      body2: 'आता तुमचे खाते सर्व पडताळणी कामांसाठी पूर्णपणे सक्रिय आहे.',
      button: 'कार्यक्षेत्र उघडा',
    },

    userRejected: {
      badge: 'अर्ज अद्यतन',
      heading: 'अर्ज स्थिती सूचना',
      subject: 'MediBridge - अर्ज स्थिती सूचना',
      noteLabel: 'प्रशासक सूचना:',
      defaultNote: 'दिलेला तपशील प्रमाणित होऊ शकला नाही.',
      body1: (role) =>
        `${role} म्हणून तुमच्या नोंदणीची तपासणी करण्यात आली. कृपया वरील प्रशासक सूचना पहा.`,
      body2: 'अधिक मदतीसाठी कृपया MediBridge सहाय्यक टीमशी संपर्क साधा.',
    },

    expiryAlert: {
      badgeExpired: 'मुदत संपलेली',
      badgeWarning: 'मुदत संपत आहे',
      heading: 'औषध मुदत सूचना',
      subjectExpired: (count) => `MediBridge सूचना - ${count} औषधांची मुदत संपली`,
      subjectWarning: (count) => `MediBridge सूचना - ${count} औषधे 30 दिवसांत मुदतबाह्य होतील`,
      bodyExpired: (count) =>
        `तुमच्या ${count} औषधांची मुदत (Expiry) संपली आहे आणि ती सक्रिय वितरण यादीतून काढली आहेत.`,
      bodyWarning: (count) =>
        `तुमची ${count} औषधे पुढील 30 दिवसांत मुदतबाह्य होणार आहेत.`,
      body2: 'तुम्ही Expiry ट्रॅकर डॅशबोर्डवर संपूर्ण तपशील पाहू शकता.',
      button: 'Expiry ट्रॅकर पहा',
    },

    verificationDecision: {
      badge: 'पडताळणी पूर्ण',
      heading: 'फार्मासिस्ट तपासणी पूर्ण',
      subject: (donationCode) => `MediBridge - देणगी ${donationCode} पडताळणी निकाल`,
      approvedLabel: 'मंजूर औषधे:',
      rejectedLabel: 'नाकारलेली औषधे:',
      body1: (donationCode) =>
        `परवानाधारक फार्मासिस्टने तुमच्या देणगी <strong>${donationCode}</strong> ची वैद्यकीय पडताळणी पूर्ण केली आहे.`,
      body2: 'तपशील, कारणे आणि पुढील टप्पे पाहण्यासाठी खाली क्लिक करा:',
      button: 'देणगी स्थिती पहा',
    },

    verificationMoreInfo: {
      badge: 'स्पष्टीकरण आवश्यक',
      heading: 'फार्मासिस्टने अधिक माहिती मागितली आहे',
      subject: (medicineName, donationCode) =>
        `MediBridge - ${medicineName} (${donationCode}) साठी स्पष्टीकरण विनंती`,
      questionLabel: 'फार्मासिस्टचा प्रश्न:',
      body1: (medicineName, donationCode) =>
        `देणगी <strong>${donationCode}</strong> मधील <strong>${medicineName}</strong> च्या पडताळणीदरम्यान फार्मासिस्टने अतिरिक्त माहिती मागितली आहे.`,
      body2: 'कृपया तुमच्या डॅशबोर्डवर लॉग इन करून उत्तर द्या किंवा स्पष्ट फोटो अपलोड करा.',
      button: 'फार्मासिस्टला उत्तर द्या',
    },

    accountStatusChanged: {
      updatedTitle: 'खाते स्थिती अद्यतन',
      updatedMsg: 'तुमच्या खात्याची स्थिती अद्यतनित केली आहे.',
      suspendedTitle: 'खाते तात्पुरते निलंबित',
      suspendedMsg: (reason) =>
        `प्रशासकाने तुमचे MediBridge खाते तात्पुरते निलंबित केले आहे.${reason ? ` कारण: ${reason}` : ''}`,
      blockedTitle: 'खाते प्रवेश बंद',
      blockedMsg: (reason) =>
        `तुमचे MediBridge खाते कायमस्वरूपी बंद करण्यात आले आहे.${reason ? ` कारण: ${reason}` : ''}`,
      reactivatedTitle: 'खाते पुन्हा सक्रिय',
      reactivatedMsg:
        'तुमचे MediBridge खाते पुन्हा सक्रिय केले आहे. तुम्ही आता साइन इन करू शकता.',
      body2: 'हे चुकीने घडले असल्यास कृपया MediBridge समर्थनाशी संपर्क साधा.',
    },
  },
};

export function getEmailDictionary(lang = 'en') {
  return DICTIONARIES[lang] || DICTIONARIES.en;
}

export default DICTIONARIES;
