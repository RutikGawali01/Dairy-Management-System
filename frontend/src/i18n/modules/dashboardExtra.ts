import type { Language } from '../translations';

export interface SettingsTranslations {
  ownerAccountTitle: string;
  ownerNameLabel: string;
  primaryMobileLabel: string;
  mobileHelpText: string;
  dairyLocationTitle: string;
  dairyNameLabel: string;
  gstinLabel: string;
  villageLabel: string;
  talukaLabel: string;
  districtStateLabel: string;
  districtPlaceholder: string;
  statePlaceholder: string;
  dairyOpsTitle: string;
  pricingModelLabel: string;
  supportedMilkLabel: string;
  collectionShiftLabel: string;
  billingCycleLabel: string;
  shiftTimingsTitle: string;
  shiftTimingsHelp: string;
  morningStart: string;
  morningEnd: string;
  eveningStart: string;
  eveningEnd: string;
  saveSettings: string;
  savingChanges: string;
  navAssistant: string;
  askAi: string;
  askAiTitle: string;
  profileRequiredError: string;
}

export const settingsTranslations: Record<Language, SettingsTranslations> = {
  en: {
    ownerAccountTitle: 'Owner & Account Details',
    ownerNameLabel: 'Owner Name *',
    primaryMobileLabel: 'Primary Mobile Number *',
    mobileHelpText: 'Used for authentication and SMS notifications.',
    dairyLocationTitle: 'Dairy Location & Registry',
    dairyNameLabel: 'Dairy / Center Name *',
    gstinLabel: 'GSTIN / Tax ID (Optional)',
    villageLabel: 'Village / Town',
    talukaLabel: 'Taluka / Sub-district',
    districtStateLabel: 'District & State',
    districtPlaceholder: 'District',
    statePlaceholder: 'State',
    dairyOpsTitle: 'Dairy Operations & Billing Cycle',
    pricingModelLabel: 'Pricing Model',
    supportedMilkLabel: 'Supported Milk Type',
    collectionShiftLabel: 'Collection Shift',
    billingCycleLabel: 'Billing Cycle',
    shiftTimingsTitle: 'Shift Timings (Auto-Selection)',
    shiftTimingsHelp: 'Milk collection shift is automatically selected from these hours and locked from manual edits.',
    morningStart: 'Morning Shift Start',
    morningEnd: 'Morning Shift End',
    eveningStart: 'Evening Shift Start',
    eveningEnd: 'Evening Shift End',
    saveSettings: 'Save Settings',
    savingChanges: 'Saving Changes...',
    navAssistant: 'AI Assistant',
    askAi: 'Ask AI',
    askAiTitle: 'Ask AI Assistant',
    profileRequiredError: 'Owner name, mobile number, and dairy name are required.',
  },
  hi: {
    ownerAccountTitle: 'मालिक और खाता विवरण',
    ownerNameLabel: 'मालिक का नाम *',
    primaryMobileLabel: 'प्राथमिक मोबाइल नंबर *',
    mobileHelpText: 'प्रमाणीकरण और SMS सूचनाओं के लिए उपयोग किया जाता है।',
    dairyLocationTitle: 'डेयरी स्थान और पंजीकरण',
    dairyNameLabel: 'डेयरी / केंद्र का नाम *',
    gstinLabel: 'GSTIN / टैक्स आईडी (वैकल्पिक)',
    villageLabel: 'गाँव / शहर',
    talukaLabel: 'तहसील / तालुका',
    districtStateLabel: 'जिला और राज्य',
    districtPlaceholder: 'जिला',
    statePlaceholder: 'राज्य',
    dairyOpsTitle: 'डेयरी संचालन और बिलिंग चक्र',
    pricingModelLabel: 'मूल्य निर्धारण मॉडल',
    supportedMilkLabel: 'समर्थित दूध प्रकार',
    collectionShiftLabel: 'संग्रह शिफ्ट',
    billingCycleLabel: 'बिलिंग चक्र',
    shiftTimingsTitle: 'शिफ्ट समय (स्वतः चयन)',
    shiftTimingsHelp: 'दूध संग्रह शिफ्ट इन घंटों से स्वतः चुनी जाती है और मैन्युअल संपादन से लॉक रहती है।',
    morningStart: 'सुबह शिफ्ट प्रारंभ',
    morningEnd: 'सुबह शिफ्ट समाप्ति',
    eveningStart: 'शाम शिफ्ट प्रारंभ',
    eveningEnd: 'शाम शिफ्ट समाप्ति',
    saveSettings: 'सेटिंग्स सहेजें',
    savingChanges: 'परिवर्तन सहेजे जा रहे हैं...',
    navAssistant: 'AI असिस्टेंट',
    askAi: 'AI पूछें',
    askAiTitle: 'AI असिस्टेंट से पूछें',
    profileRequiredError: 'मालिक का नाम, मोबाइल नंबर और डेयरी का नाम आवश्यक है।',
  },
  mr: {
    ownerAccountTitle: 'मालक आणि खाते तपशील',
    ownerNameLabel: 'मालकाचे नाव *',
    primaryMobileLabel: 'प्राथमिक मोबाईल नंबर *',
    mobileHelpText: 'लॉगिन आणि SMS सूचनांसाठी वापरला जातो.',
    dairyLocationTitle: 'डेअरी पत्ता आणि नोंदणी',
    dairyNameLabel: 'डेअरी / संकलन केंद्राचे नाव *',
    gstinLabel: 'GSTIN / कर क्रमांक (ऐच्छिक)',
    villageLabel: 'गाव / शहर',
    talukaLabel: 'तालुका',
    districtStateLabel: 'जिल्हा आणि राज्य',
    districtPlaceholder: 'जिल्हा',
    statePlaceholder: 'राज्य',
    dairyOpsTitle: 'डेअरी कामकाज आणि बिलिंग चक्र',
    pricingModelLabel: 'दर आकारणी पद्धत',
    supportedMilkLabel: 'दूध प्रकार',
    collectionShiftLabel: 'संकलन सत्र (शिफ्ट)',
    billingCycleLabel: 'बिलिंग चक्र',
    shiftTimingsTitle: 'सत्र वेळा (स्वयं-निवड)',
    shiftTimingsHelp: 'या वेळांनुसार दूध संकलन सत्र आपोआप निवडले जाते आणि बदलता येत नाही.',
    morningStart: 'सकाळ सत्र सुरुवात',
    morningEnd: 'सकाळ सत्र शेवट',
    eveningStart: 'सायंकाळ सत्र सुरुवात',
    eveningEnd: 'सायंकाळ सत्र शेवट',
    saveSettings: 'सेटिंग्ज जतन करा',
    savingChanges: 'बदल जतन होत आहेत...',
    navAssistant: 'AI असिस्टंट',
    askAi: 'AI विचारा',
    askAiTitle: 'AI असिस्टंटला विचारा',
    profileRequiredError: 'मालकाचे नाव, मोबाईल नंबर आणि डेअरीचे नाव आवश्यक आहे.',
  },
};

