import type { Language } from '../translations';

export interface LandingShowcaseTranslations {
  seeHowItWorks: string;
  workspaceLiveOverview: string;
  realProductionDashboard: string;
  heroPreviewAlt: string;

  featuresBadge: string;
  featuresTitle: string;
  featuresSubtitle: string;
  problemSolvedLabel: string;
  howSolvesLabel: string;

  milkTag: string;
  milkTitle: string;
  milkProblem: string;
  milkSolution: string;
  milkAlt: string;

  ratesTag: string;
  ratesTitle: string;
  ratesProblem: string;
  ratesSolution: string;
  ratesAlt: string;

  farmersTag: string;
  farmersTitle: string;
  farmersProblem: string;
  farmersSolution: string;
  farmersAlt: string;

  feedTag: string;
  feedTitle: string;
  feedProblem: string;
  feedSolution: string;
  feedAlt: string;

  billingTag: string;
  billingTitle: string;
  billingProblem: string;
  billingSolution: string;
  billingAlt: string;

  assistantTag: string;
  assistantTitle: string;
  assistantProblem: string;
  assistantSolution: string;
  assistantAlt: string;

  workflowBadge: string;
  workflowTitle: string;
  workflowSubtitle: string;
  solvesPrefix: string;
  stepLabel: string;
  actualDashboardView: string;

  step1Title: string;
  step1Subtitle: string;
  step1Problem: string;
  step1Point1: string;
  step1Point2: string;
  step1Point3: string;
  step1Alt: string;

  step2Title: string;
  step2Subtitle: string;
  step2Problem: string;
  step2Point1: string;
  step2Point2: string;
  step2Point3: string;
  step2Alt: string;

  step3Title: string;
  step3Subtitle: string;
  step3Problem: string;
  step3Point1: string;
  step3Point2: string;
  step3Point3: string;
  step3Alt: string;

  galleryTitle: string;
  screenOverviewLabel: string;
  screenOverviewCaption: string;
  screenMilkLabel: string;
  screenMilkCaption: string;
  screenRatesLabel: string;
  screenRatesCaption: string;
  screenFarmersLabel: string;
  screenFarmersCaption: string;
  screenFeedLabel: string;
  screenFeedCaption: string;
  screenAdvancesLabel: string;
  screenAdvancesCaption: string;
  screenBillingLabel: string;
  screenBillingCaption: string;
  screenAssistantLabel: string;
  screenAssistantCaption: string;

  bottomCtaTitle: string;
  bottomCtaSubtitle: string;
}

export const landingShowcaseTranslations: Record<Language, LandingShowcaseTranslations> = {
  en: {
    seeHowItWorks: 'See How It Works',
    workspaceLiveOverview: 'DairyFlow Owner Workspace — Live Overview',
    realProductionDashboard: 'Real Production Dashboard',
    heroPreviewAlt: 'DairyFlow Overview Dashboard showing daily milk collection metrics, revenue summary, and quick actions',

    featuresBadge: 'Built for Indian Dairy Operations',
    featuresTitle: 'Every Dairy Bottleneck, Solved in One Place',
    featuresSubtitle: 'See the exact operational problem each DairyFlow module eliminates — with real screens from the live workspace.',
    problemSolvedLabel: 'Problem Solved',
    howSolvesLabel: 'How DairyFlow Solves It',

    milkTag: 'Milk Collection',
    milkTitle: 'Fast Shift-Based Milk Entry',
    milkProblem: 'Manual paper registers cause calculation mistakes, slow queues at the collection window, and disputed receipts.',
    milkSolution: 'Look up farmers by code, select Morning/Evening shift, enter Liters + FAT/SNF, and auto-calculate rate & total with full correction audit history.',
    milkAlt: 'DairyFlow Milk Entry Registry showing shift collection, farmer code lookup, and rate calculation',

    ratesTag: 'Rate Slab Sheets',
    ratesTitle: 'Excel Matrix & Base + Differential Charts',
    ratesProblem: 'Updating Cow and Buffalo FAT/SNF rate slabs across dozens of entries leads to pricing errors and under/over-payments.',
    ratesSolution: 'Import Excel FAT/SNF matrices or configure Base + Differential formulas with live rate previews and clear Cow/Buffalo chart tabs.',
    ratesAlt: 'DairyFlow Rate Slab Sheets showing Cow and Buffalo FAT/SNF rate tables',

    farmersTag: 'Farmer & Advances',
    farmersTitle: 'Farmer Accounts & Advance Ledger',
    farmersProblem: 'Scattered notebooks make it hard to track farmer bank details, active status, and pending cash advances.',
    farmersSolution: 'Keep every farmer profile, Cow/Buffalo preference, CSV export, and partial or full advance repayment balance in one searchable ledger.',
    farmersAlt: 'DairyFlow Advance Ledger showing farmer balances and repayment tracking',

    feedTag: 'Feed Inventory',
    feedTitle: 'Dealer Purchases & Credit Feed Sales',
    feedProblem: 'Unrecorded feed bags issued on credit result in lost stock and forgotten deductions on billing day.',
    feedSolution: 'Track dealer stock batches, unit pricing, and farmer cash or credit feed sales with automatic stock checks.',
    feedAlt: 'DairyFlow Feeds and Sales module showing inventory stock and farmer feed transactions',

    billingTag: 'Billing & Settlement',
    billingTitle: '10-Day Cycle Settlement Engine',
    billingProblem: 'Reconciling 10 days of milk, feed credit, and advances manually takes hours and risks double-deductions.',
    billingSolution: 'Preview exact gross milk value, feed-first and advance-second deductions, and carry-forward balances before atomic finalization.',
    billingAlt: 'DairyFlow Settle Billing screen showing period breakdown, deductions, and net payable',

    assistantTag: 'AI Voice & Chat',
    assistantTitle: 'Multilingual Dairy AI Assistant',
    assistantProblem: 'Owners and operators struggle to dig through reports during busy hours or prefer Hindi/Marathi voice queries.',
    assistantSolution: 'Ask questions by text or voice in English, Hindi, or Marathi with read-only dairy analytics, audio playback, and strict tenant isolation.',
    assistantAlt: 'DairyFlow AI Assistant interface with multilingual chat and voice support',

    workflowBadge: '3-Step Dairy Workflow',
    workflowTitle: 'How DairyFlow Works From Morning Shift to Final Settlement',
    workflowSubtitle: 'Click any step below to inspect the exact workflow and live dashboard screen.',
    solvesPrefix: 'Solves:',
    stepLabel: 'Step',
    actualDashboardView: 'Actual Dashboard View',

    step1Title: 'Configure Rate Charts & Farmers',
    step1Subtitle: 'Set your pricing rules and farmer directory once.',
    step1Problem: 'Eliminates manual rate lookup charts and missing farmer account details.',
    step1Point1: 'Upload Excel FAT/SNF rate matrices or use Base + Differential rules for Cow & Buffalo milk.',
    step1Point2: 'Add farmers with unique codes, contact numbers, and payment details.',
    step1Point3: 'Monitor overall dairy KPIs from the live Overview dashboard.',
    step1Alt: 'Step 1: DairyFlow Rate Slab Sheets configuration',

    step2Title: 'Record Daily Milk, Feed & Advances',
    step2Subtitle: 'Run Morning & Evening shifts in seconds per farmer.',
    step2Problem: 'Replaces paper registers and prevents forgotten feed or cash advance slips.',
    step2Point1: 'Enter farmer code, Liters, FAT, and SNF for instant rate and amount calculation.',
    step2Point2: 'Issue cattle feed bags on cash or credit directly against farmer accounts.',
    step2Point3: 'Track cash advances and partial repayments transparently.',
    step2Alt: 'Step 2: DairyFlow Daily Milk Entry Registry',

    step3Title: 'Settle 10-Day Bills & Ask AI',
    step3Subtitle: 'Close cycles accurately and query insights anytime.',
    step3Problem: 'Turns hours of manual settlement math into one verified click.',
    step3Point1: 'Generate bill previews with automatic feed-first and advance-second deductions.',
    step3Point2: 'Finalize settlements atomically with carry-forward balances and payment history.',
    step3Point3: 'Ask the AI Assistant in English, Hindi, or Marathi for instant dairy summaries.',
    step3Alt: 'Step 3: DairyFlow 10-Day Billing and Settlement screen',

    galleryTitle: 'Explore Every Dashboard Screen',
    screenOverviewLabel: 'Overview',
    screenOverviewCaption: 'Live dairy collection totals, FAT/SNF averages, and shift analytics.',
    screenMilkLabel: 'Milk Entry',
    screenMilkCaption: 'Morning & Evening shift registry with instant FAT/SNF rate calculation.',
    screenRatesLabel: 'Rate Charts',
    screenRatesCaption: 'Cow & Buffalo FAT/SNF slab matrices and differential rules.',
    screenFarmersLabel: 'Farmers',
    screenFarmersCaption: 'Searchable farmer directory with codes, milk type, and balances.',
    screenFeedLabel: 'Feed & Sales',
    screenFeedCaption: 'Dealer stock management and farmer credit feed sales.',
    screenAdvancesLabel: 'Advances',
    screenAdvancesCaption: 'Cash advance ledger with repayment tracking.',
    screenBillingLabel: 'Billing',
    screenBillingCaption: '10-day settlement preview, deductions, and finalized history.',
    screenAssistantLabel: 'AI Assistant',
    screenAssistantCaption: 'Multilingual chat & voice assistant powered by read-only dairy tools.',

    bottomCtaTitle: 'Ready to digitize your dairy center?',
    bottomCtaSubtitle: 'Start recording morning & evening milk shifts, feed sales, and 10-day settlements in minutes.',
  },
  hi: {
    seeHowItWorks: 'देखें यह कैसे काम करता है',
    workspaceLiveOverview: 'डेयरीफ्लो ओनर वर्कस्पेस — लाइव ओवरव्यू',
    realProductionDashboard: 'वास्तविक प्रोडक्शन डैशबोर्ड',
    heroPreviewAlt: 'दैनिक दूध संग्रह, राजस्व सारांश और त्वरित क्रियाओं को दर्शाने वाला डेयरीफ्लो डैशबोर्ड',

    featuresBadge: 'भारतीय डेयरी संचालन के लिए निर्मित',
    featuresTitle: 'डेयरी की हर समस्या, एक ही जगह हल',
    featuresSubtitle: 'देखें कि डेयरीफ्लो का प्रत्येक मॉड्यूल किस वास्तविक समस्या को दूर करता है — लाइव वर्कस्पेस स्क्रीन के साथ।',
    problemSolvedLabel: 'हल की गई समस्या',
    howSolvesLabel: 'डेयरीफ्लो इसे कैसे हल करता है',

    milkTag: 'दूध संग्रह',
    milkTitle: 'तेज़ शिफ्ट-आधारित दूध प्रविष्टि',
    milkProblem: 'हाथ से लिखे रजिस्टर में गणना की गलतियाँ होती हैं, संग्रह केंद्र पर कतारें लगती हैं और रसीदों पर विवाद होता है।',
    milkSolution: 'किसान कोड से खोजें, सुबह/शाम की शिफ्ट चुनें, लीटर + FAT/SNF दर्ज करें और ऑडिट इतिहास के साथ स्वतः दर व कुल राशि पाएं।',
    milkAlt: 'शिफ्ट संग्रह, किसान कोड खोज और दर गणना दिखाने वाला डेयरीफ्लो मिल्क एंट्री रजिस्टर',

    ratesTag: 'दर स्लैब शीट',
    ratesTitle: 'एक्सेल मैट्रिक्स और बेस + डिफरेंशियल चार्ट',
    ratesProblem: 'गाय और भैंस के FAT/SNF स्लैब बार-बार बदलने से कीमत में त्रुटियां और गलत भुगतान का जोखिम रहता है।',
    ratesSolution: 'एक्सेल FAT/SNF मैट्रिक्स अपलोड करें या बेस + डिफरेंशियल नियम सेट करें, लाइव दर प्रीव्यू और गाय/भैंस टैब के साथ।',
    ratesAlt: 'गाय और भैंस के FAT/SNF दर चार्ट दिखाने वाली डेयरीफ्लो रेट स्लैब शीट',

    farmersTag: 'किसान और अग्रिम',
    farmersTitle: 'किसान खाते और अग्रिम लेजर',
    farmersProblem: 'अलग-अलग कॉपियों में किसान बैंक विवरण, सक्रिय स्थिति और बकाया नकद अग्रिम ट्रैक करना कठिन होता है।',
    farmersSolution: 'हर किसान की प्रोफ़ाइल, दूध का प्रकार, CSV निर्यात और आंशिक या पूर्ण अग्रिम वापसी शेष एक खोजने योग्य लेजर में रखें।',
    farmersAlt: 'किसान शेष और भुगतान ट्रैकिंग दिखाने वाला डेयरीफ्लो एडवांस लेजर',

    feedTag: 'पशु आहार स्टॉक',
    feedTitle: 'डीलर खरीद और उधार फीड बिक्री',
    feedProblem: 'उधार पर दिए गए पशु आहार के बोरों की अनदेखी से स्टॉक नुकसान और बिल के समय कटौती छूट जाती है।',
    feedSolution: 'डीलर स्टॉक बैच, यूनिट कीमत और किसानों को नकद या उधार फीड बिक्री को स्वचालित स्टॉक जांच के साथ ट्रैक करें।',
    feedAlt: 'स्टॉक और किसान फीड लेनदेन दिखाने वाला डेयरीफ्लो फीड्स एवं सेल्स मॉड्यूल',

    billingTag: 'बिलिंग और निपटान',
    billingTitle: '10-दिवसीय चक्र निपटान इंजन',
    billingProblem: '10 दिनों के दूध, फीड उधार और अग्रिम का मैन्युअल मिलान करने में घंटों लगते हैं और दोहरी कटौती का खतरा रहता है।',
    billingSolution: 'अंतिम पुष्टि से पहले सटीक कुल दूध राशि, पहले फीड फिर अग्रिम कटौती और कैरी-फॉरवर्ड शेष का प्रीव्यू देखें।',
    billingAlt: 'अवधि विवरण, कटौतियाँ और शुद्ध देय राशि दिखाने वाली डेयरीफ्लो बिलिंग स्क्रीन',

    assistantTag: 'AI वॉयस और चैट',
    assistantTitle: 'बहुभाषी डेयरी AI असिस्टेंट',
    assistantProblem: 'व्यस्त समय में मालिकों और ऑपरेटरों को रिपोर्ट ढूँढने में कठिनाई होती है या वे हिंदी/मराठी में बोलकर पूछना चाहते हैं।',
    assistantSolution: 'अंग्रेजी, हिंदी या मराठी में लिखकर या बोलकर सवाल पूछें — रीड-ओनली डेयरी एनालिटिक्स और ऑडियो प्लेबैक के साथ।',
    assistantAlt: 'बहुभाषी चैट और वॉयस सपोर्ट वाला डेयरीफ्लो AI असिस्टेंट',

    workflowBadge: '3-चरणीय डेयरी कार्यप्रवाह',
    workflowTitle: 'सुबह की शिफ्ट से अंतिम बिल निपटान तक डेयरीफ्लो कैसे काम करता है',
    workflowSubtitle: 'सटीक कार्यप्रवाह और लाइव डैशबोर्ड स्क्रीन देखने के लिए नीचे किसी भी चरण पर क्लिक करें।',
    solvesPrefix: 'समाधान:',
    stepLabel: 'चरण',
    actualDashboardView: 'वास्तविक डैशबोर्ड दृश्य',

    step1Title: 'दर चार्ट और किसान सेटअप करें',
    step1Subtitle: 'अपनी मूल्य निर्धारण नीति और किसान निर्देशिका एक बार सेट करें।',
    step1Problem: 'मैन्युअल रेट चार्ट देखने और अधूरे किसान खाता विवरण की समस्या दूर करता है।',
    step1Point1: 'गाय और भैंस के दूध के लिए एक्सेल FAT/SNF मैट्रिक्स अपलोड करें या बेस + डिफरेंशियल नियम उपयोग करें।',
    step1Point2: 'यूनिक कोड, मोबाइल नंबर और भुगतान विवरण के साथ किसानों को जोड़ें।',
    step1Point3: 'लाइव ओवरव्यू डैशबोर्ड से डेयरी के मुख्य आँकड़े देखें।',
    step1Alt: 'चरण 1: डेयरीफ्लो दर स्लैब कॉन्फ़िगरेशन',

    step2Title: 'दैनिक दूध, आहार और अग्रिम दर्ज करें',
    step2Subtitle: 'प्रति किसान कुछ ही सेकंड में सुबह और शाम की शिफ्ट चलाएं।',
    step2Problem: 'कागज़ी रजिस्टर की जगह लेता है और फीड या नकद अग्रिम की पर्चियाँ खोने से बचाता है।',
    step2Point1: 'तत्काल दर और राशि गणना के लिए किसान कोड, लीटर, FAT और SNF दर्ज करें।',
    step2Point2: 'किसान खातों पर सीधे नकद या उधार में पशु आहार के बोरे जारी करें।',
    step2Point3: 'नकद अग्रिम और आंशिक भुगतान को पारदर्शी रूप से ट्रैक करें।',
    step2Alt: 'चरण 2: डेयरीफ्लो दैनिक दूध प्रविष्टि रजिस्टर',

    step3Title: '10-दिन के बिल निपटाएं और AI से पूछें',
    step3Subtitle: 'सटीकता से चक्र बंद करें और कभी भी जानकारी प्राप्त करें।',
    step3Problem: 'घंटों की मैन्युअल बिल गणना को एक सत्यापित क्लिक में बदल देता है।',
    step3Point1: 'स्वचालित फीड-प्रथम और अग्रिम-द्वितीय कटौती के साथ बिल प्रीव्यू तैयार करें।',
    step3Point2: 'कैरी-फॉरवर्ड शेष और भुगतान इतिहास के साथ सुरक्षित रूप से निपटान पूरा करें।',
    step3Point3: 'तत्काल डेयरी सारांश के लिए अंग्रेजी, हिंदी या मराठी में AI असिस्टेंट से पूछें।',
    step3Alt: 'चरण 3: डेयरीफ्लो 10-दिवसीय बिलिंग और निपटान स्क्रीन',

    galleryTitle: 'प्रत्येक डैशबोर्ड स्क्रीन देखें',
    screenOverviewLabel: 'ओवरव्यू',
    screenOverviewCaption: 'लाइव दूध संग्रह कुल, FAT/SNF औसत और शिफ्ट विश्लेषण।',
    screenMilkLabel: 'दूध प्रविष्टि',
    screenMilkCaption: 'तत्काल FAT/SNF दर गणना के साथ सुबह और शाम की शिफ्ट प्रविष्टि।',
    screenRatesLabel: 'दर चार्ट',
    screenRatesCaption: 'गाय और भैंस के FAT/SNF स्लैब मैट्रिक्स और नियम।',
    screenFarmersLabel: 'किसान',
    screenFarmersCaption: 'कोड, दूध प्रकार और शेष राशि के साथ खोजने योग्य किसान सूची।',
    screenFeedLabel: 'फीड और बिक्री',
    screenFeedCaption: 'डीलर स्टॉक प्रबंधन और किसान उधार फीड बिक्री।',
    screenAdvancesLabel: 'अग्रिम',
    screenAdvancesCaption: 'भुगतान ट्रैकिंग के साथ नकद अग्रिम लेजर।',
    screenBillingLabel: 'बिलिंग',
    screenBillingCaption: '10-दिन का निपटान प्रीव्यू, कटौतियाँ और अंतिम इतिहास।',
    screenAssistantLabel: 'AI असिस्टेंट',
    screenAssistantCaption: 'रीड-ओनली डेयरी टूल्स द्वारा संचालित बहुभाषी चैट और वॉयस असिस्टेंट।',

    bottomCtaTitle: 'क्या आप अपने डेयरी केंद्र को डिजिटल बनाने के लिए तैयार हैं?',
    bottomCtaSubtitle: 'मिनटों में सुबह और शाम की दूध शिफ्ट, फीड बिक्री और 10-दिन के बिल दर्ज करना शुरू करें।',
  },
  mr: {
    seeHowItWorks: 'हे कसे काम करते ते पहा',
    workspaceLiveOverview: 'डेयरीफ्लो ओनर वर्कस्पेस — लाइव्ह आढावा',
    realProductionDashboard: 'प्रत्यक्ष प्रोडक्शन डॅशबोर्ड',
    heroPreviewAlt: 'दैनंदिन दूध संकलन, महसूल सारांश आणि जलद कृती दर्शवणारा डेयरीफ्लो डॅशबोर्ड',

    featuresBadge: 'भारतीय डेअरी व्यवसायासाठी खास निर्मित',
    featuresTitle: 'डेअरीतील प्रत्येक अडचण, एकाच ठिकाणी सोडवा',
    featuresSubtitle: 'डेयरीफ्लोमधील प्रत्येक मॉड्यूल नेमकी कोणती समस्या सोडवते ते पहा — प्रत्यक्ष वर्कस्पेस स्क्रीनसह.',
    problemSolvedLabel: 'सुटलेली समस्या',
    howSolvesLabel: 'डेयरीफ्लो हे कसे सोडवते',

    milkTag: 'दूध संकलन',
    milkTitle: 'वेगवान शिफ्ट-आधारित दूध नोंदणी',
    milkProblem: 'हाताने लिहिलेल्या वह्यांमध्ये हिशोबाच्या चुका होतात, संकलन केंद्रावर रांगा लागतात आणि पावतीवरून वाद होतात.',
    milkSolution: 'शेतकरी कोडने शोधा, सकाळ/संध्याकाळ शिफ्ट निवडा, लिटर + FAT/SNF टाका आणि दुरुस्तीच्या नोंदीसह आपोआप दर व एकूण रक्कम मिळवा.',
    milkAlt: 'शिफ्ट संकलन, शेतकरी कोड शोध आणि दर गणना दर्शवणारी डेयरीफ्लो दूध नोंदणी',

    ratesTag: 'दर स्लॅब पत्रके',
    ratesTitle: 'एक्सेल मॅट्रिक्स आणि बेस + डिफरन्शियल तक्ते',
    ratesProblem: 'गाय व म्हैस दुधाचे FAT/SNF दर वारंवार बदलताना किमतीत चुका आणि कमी-जास्त पेमेंटचा धोका असतो.',
    ratesSolution: 'एक्सेल FAT/SNF मॅट्रिक्स अपलोड करा किंवा बेस + डिफरन्शियल नियम सेट करा, थेट दर प्रिव्ह्यू आणि स्वतंत्र गाय/म्हैस टॅबसह.',
    ratesAlt: 'गाय आणि म्हैस FAT/SNF दर तक्ते दर्शवणारी डेयरीफ्लो दर स्लॅब स्क्रीन',

    farmersTag: 'शेतकरी आणि उचल',
    farmersTitle: 'शेतकरी खाती आणि उचल (Advance) लेजर',
    farmersProblem: 'वेगवेगळ्या वह्यांमध्ये शेतकऱ्यांचे बँक तपशील, सक्रिय स्थिती आणि बाकी उचल शोधणे कठीण होते.',
    farmersSolution: 'प्रत्येक शेतकऱ्याची माहिती, दुधाचा प्रकार, CSV एक्सपोर्ट आणि उचल परतफेड शिल्लक एकाच शोधता येणाऱ्या लेजरमध्ये ठेवा.',
    farmersAlt: 'शेतकरी शिल्लक आणि परतफेड नोंद दर्शवणारे डेयरीफ्लो अ‍ॅडव्हान्स लेजर',

    feedTag: 'पशूखाद्य साठा',
    feedTitle: 'डीलर खरेदी आणि उधारीवर खाद्य विक्री',
    feedProblem: 'उधारीवर दिलेल्या खाद्याच्या पोत्यांची नोंद चुकल्यास साठ्यात तूट येते आणि बिलाच्या वेळी वजावट राहून जाते.',
    feedSolution: 'डीलर स्टॉक बॅचेस, प्रति पोते दर आणि शेतकऱ्यांना रोख किंवा उधारीवर खाद्य विक्री आपोआप साठा तपासणीसह नोंदवा.',
    feedAlt: 'पशूखाद्य साठा आणि शेतकरी विक्री व्यवहार दर्शवणारे डेयरीफ्लो फीड्स व सेल्स मॉड्यूल',

    billingTag: 'बिलिंग आणि सेटलमेंट',
    billingTitle: '१०-दिवसीय चक्र सेटलमेंट इंजिन',
    billingProblem: '१० दिवसांचे दूध, खाद्य उधारी आणि उचल हाताने जुळवायला तासन्‌तास लागतात आणि दुहेरी वजावटीची भीती असते.',
    billingSolution: 'अंतिम बिल निश्चित करण्यापूर्वी एकूण दूध रक्कम, प्रथम खाद्य व नंतर उचल वजावट आणि पुढील शिल्लक (Carry-forward) तपासा.',
    billingAlt: 'कालावधी तपशील, वजावटी आणि निव्वळ देय रक्कम दर्शवणारी डेयरीफ्लो बिलिंग स्क्रीन',

    assistantTag: 'AI व्हॉइस आणि चॅट',
    assistantTitle: 'बहुभाषिक डेअरी AI असिस्टंट',
    assistantProblem: 'गर्दीच्या वेळी मालकांना व ऑपरेटर्सना रिपोर्ट शोधणे अवघड जाते किंवा त्यांना मराठी/हिंदीतून बोलून माहिती हवी असते.',
    assistantSolution: 'इंग्रजी, हिंदी किंवा मराठीत टाइप करून किंवा बोलून प्रश्न विचारा — सुरक्षित रीड-ओन्ली डेअरी माहिती आणि ऑडिओ प्लेबॅकसह.',
    assistantAlt: 'बहुभाषिक चॅट आणि व्हॉइस सपोर्ट असलेला डेयरीफ्लो AI असिस्टंट',

    workflowBadge: '३-टप्प्यांची डेअरी कार्यपद्धती',
    workflowTitle: 'सकाळच्या शिफ्टपासून अंतिम बिलापर्यंत डेयरीफ्लो कसे काम करते',
    workflowSubtitle: 'प्रत्येक टप्प्याची कार्यपद्धती आणि प्रत्यक्ष डॅशबोर्ड स्क्रीन पाहण्यासाठी खाली क्लिक करा.',
    solvesPrefix: 'सोडवलेली अडचण:',
    stepLabel: 'टप्पा',
    actualDashboardView: 'प्रत्यक्ष डॅशबोर्ड दृश्य',

    step1Title: 'दरपत्रक आणि शेतकरी सेटअप करा',
    step1Subtitle: 'तुमचे दर नियम आणि शेतकरी यादी एकदाच सेट करा.',
    step1Problem: 'हाताने दरपत्रक तपासणे आणि अपूर्ण शेतकरी खाते तपशीलांची अडचण दूर करते.',
    step1Point1: 'गाय व म्हैस दुधासाठी एक्सेल FAT/SNF मॅट्रिक्स अपलोड करा किंवा बेस + डिफरन्शियल नियम वापरा.',
    step1Point2: 'युनिक कोड, मोबाईल नंबर आणि पेमेंट तपशिलांसह शेतकरी जोडा.',
    step1Point3: 'लाइव्ह ओव्हरव्ह्यू डॅशबोर्डवरून डेअरीचे मुख्य आकडे पहा.',
    step1Alt: 'टप्पा १: डेयरीफ्लो दर स्लॅब सेटअप',

    step2Title: 'दररोजचे दूध, खाद्य आणि उचल नोंदवा',
    step2Subtitle: 'प्रत्येक शेतकऱ्यासाठी काही सेकंदांत सकाळ व संध्याकाळ शिफ्ट पूर्ण करा.',
    step2Problem: 'कागदी वह्यांची जागा घेते आणि खाद्य किंवा उचल स्लिप हरवण्यापासून वाचवते.',
    step2Point1: 'झटपट दर आणि रक्कम मिळवण्यासाठी शेतकरी कोड, लिटर, FAT आणि SNF प्रविष्ट करा.',
    step2Point2: 'शेतकऱ्यांच्या खात्यावर रोख किंवा उधारीवर पशूखाद्याची पोती नोंदवा.',
    step2Point3: 'रोख उचल आणि आंशिक परतफेड पारदर्शकपणे ट्रॅक करा.',
    step2Alt: 'टप्पा २: डेयरीफ्लो दैनिक दूध नोंदणी',

    step3Title: '१०-दिवसांची बिले पूर्ण करा आणि AI ला विचारा',
    step3Subtitle: 'अचूकपणे बिल चक्र बंद करा आणि कधीही माहिती मिळवा.',
    step3Problem: 'तासन्‌तासांचा हाताने करायचा बिल हिशोब एका अचूक क्लिकमध्ये पूर्ण करते.',
    step3Point1: 'आपोआप खाद्य-प्रथम आणि उचल-द्वितीय वजावटीसह बिल प्रिव्ह्यू तयार करा.',
    step3Point2: 'पुढील शिल्लक आणि पेमेंट इतिहासासह सुरक्षितपणे बिल सेटलमेंट पूर्ण करा.',
    step3Point3: 'झटपट डेअरी सारांशासाठी इंग्रजी, हिंदी किंवा मराठीत AI असिस्टंटला विचारा.',
    step3Alt: 'टप्पा ३: डेयरीफ्लो १०-दिवसीय बिलिंग आणि सेटलमेंट स्क्रीन',

    galleryTitle: 'प्रत्येक डॅशबोर्ड स्क्रीन पहा',
    screenOverviewLabel: 'आढावा',
    screenOverviewCaption: 'लाइव्ह दूध संकलन एकूण, FAT/SNF सरासरी आणि शिफ्ट विश्लेषण.',
    screenMilkLabel: 'दूध नोंदणी',
    screenMilkCaption: 'झटपट FAT/SNF दर गणनेसह सकाळ व संध्याकाळ शिफ्ट नोंदणी.',
    screenRatesLabel: 'दरपत्रके',
    screenRatesCaption: 'गाय व म्हैस FAT/SNF स्लॅब मॅट्रिक्स आणि नियम.',
    screenFarmersLabel: 'शेतकरी',
    screenFarmersCaption: 'कोड, दुधाचा प्रकार आणि शिल्लक रकमेसह शोधता येणारी शेतकरी यादी.',
    screenFeedLabel: 'खाद्य व विक्री',
    screenFeedCaption: 'डीलर साठा व्यवस्थापन आणि शेतकरी उधारी खाद्य विक्री.',
    screenAdvancesLabel: 'उचल',
    screenAdvancesCaption: 'परतफेड नोंदीसह रोख उचल लेजर.',
    screenBillingLabel: 'बिलिंग',
    screenBillingCaption: '१०-दिवसांचा सेटलमेंट प्रिव्ह्यू, वजावटी आणि अंतिम इतिहास.',
    screenAssistantLabel: 'AI असिस्टंट',
    screenAssistantCaption: 'रीड-ओन्ली डेअरी टूल्सवर आधारित बहुभाषिक चॅट आणि व्हॉइस असिस्टंट.',

    bottomCtaTitle: 'तुमचे डेअरी केंद्र डिजिटल करण्यासाठी तयार आहात का?',
    bottomCtaSubtitle: 'काही मिनिटांत सकाळ-संध्याकाळ दूध संकलन, खाद्य विक्री आणि १०-दिवसांची बिले सुरू करा.',
  },
};

