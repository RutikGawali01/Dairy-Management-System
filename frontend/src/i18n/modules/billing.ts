import type { Language } from '../translations';

export interface BillingTranslations {
  title: string;
  subtitle: string;
  newSettlement: string;
  settlementHistory: string;
  billingPeriodTitle: string;
  paymentCycle: string;
  cycle10Days: string;
  cycle15Days: string;
  cycleMonthly: string;
  cycleCustom: string;
  startDate: string;
  endDate: string;
  selectFarmer: string;
  searchFarmerPlaceholder: string;
  getFarmerHistory: string;
  loadingHistory: string;
  calculateBillPreview: string;
  calculatingPreview: string;
  finalizeSettlement: string;
  finalizing: string;
  reset: string;
  settlementCompletedTitle: string;
  settlementRef: string;
  backToHistory: string;
  settlementDetails: string;
  farmerInfo: string;
  farmerCode: string;
  mobile: string;
  billingPeriod: string;
  cycleType: string;
  settlementSummary: string;
  finalizationInfo: string;
  settledBy: string;
  settledAt: string;
  paymentMode: string;
  grossMilkValue: string;
  feedDeduction: string;
  advanceDeduction: string;
  netPayable: string;
  totalLitres: string;
  previousFeedPending: string;
  remainingFeedBalance: string;
  previousAdvancePending: string;
  remainingAdvanceBalance: string;
  milkCollectionHistory: string;
  feedDeductionHistory: string;
  advanceHistory: string;
  noSettlementsFound: string;
  loadingSettlements: string;
  printBill: string;
  viewDetails: string;
  entriesCount: string;
  totalCollected: string;
  totalFeedCredit: string;
  totalAdvancePending: string;
}

export const billingTranslations: Record<Language, BillingTranslations> = {
  en: {
    title: 'Billing Settlement',
    subtitle: 'Select a payment cycle and farmer, preview bills, or inspect finalized settlement history.',
    newSettlement: 'New Settlement',
    settlementHistory: 'Settlement History',
    billingPeriodTitle: '1. Select Payment Cycle & Period',
    paymentCycle: 'Payment Cycle',
    cycle10Days: '10 Days',
    cycle15Days: '15 Days',
    cycleMonthly: 'Monthly',
    cycleCustom: 'Custom',
    startDate: 'Start Date',
    endDate: 'End Date',
    selectFarmer: '2. Select Farmer',
    searchFarmerPlaceholder: 'Search farmer by code or name...',
    getFarmerHistory: 'Get Farmer History',
    loadingHistory: 'Loading History...',
    calculateBillPreview: 'Calculate Bill Preview',
    calculatingPreview: 'Calculating Preview...',
    finalizeSettlement: 'Finalize Settlement',
    finalizing: 'Finalizing Settlement...',
    reset: 'Reset',
    settlementCompletedTitle: 'Bill Settlement Finalized Successfully',
    settlementRef: 'Settlement Reference:',
    backToHistory: 'Back to Settlement History',
    settlementDetails: 'Settlement Details',
    farmerInfo: 'FARMER INFORMATION',
    farmerCode: 'Farmer Code:',
    mobile: 'Mobile:',
    billingPeriod: 'BILLING PERIOD',
    cycleType: 'Cycle Type:',
    settlementSummary: 'Settlement Summary',
    finalizationInfo: 'Finalization Information',
    settledBy: 'Settled By',
    settledAt: 'Settled At',
    paymentMode: 'Payment Mode',
    grossMilkValue: 'Gross Milk Value',
    feedDeduction: 'Feed Deduction',
    advanceDeduction: 'Advance Deduction',
    netPayable: 'Net Payable',
    totalLitres: 'Total Litres',
    previousFeedPending: 'Previous Feed Pending',
    remainingFeedBalance: 'Remaining Feed Balance',
    previousAdvancePending: 'Previous Advance Pending',
    remainingAdvanceBalance: 'Remaining Advance Balance',
    milkCollectionHistory: 'Milk Collection History',
    feedDeductionHistory: 'Feed Credit History',
    advanceHistory: 'Advance History',
    noSettlementsFound: 'No finalized settlements found.',
    loadingSettlements: 'Loading settlement history...',
    printBill: 'Print Bill',
    viewDetails: 'View Details',
    entriesCount: 'entries',
    totalCollected: 'Total Milk Value',
    totalFeedCredit: 'Outstanding Feed Credit',
    totalAdvancePending: 'Pending Advances',
  },
  hi: {
    title: 'बिल निपटान (सेटलमेंट)',
    subtitle: 'भुगतान चक्र और किसान चुनें, बिल प्रीव्यू देखें, या अंतिम सेटलमेंट इतिहास जांचें।',
    newSettlement: 'नया सेटलमेंट',
    settlementHistory: 'सेटलमेंट इतिहास',
    billingPeriodTitle: '1. भुगतान चक्र और अवधि चुनें',
    paymentCycle: 'भुगतान चक्र',
    cycle10Days: '10 दिन',
    cycle15Days: '15 दिन',
    cycleMonthly: 'मासिक',
    cycleCustom: 'कस्टम',
    startDate: 'प्रारंभ तिथि',
    endDate: 'अंतिम तिथि',
    selectFarmer: '2. किसान चुनें',
    searchFarmerPlaceholder: 'कोड या नाम से किसान खोजें...',
    getFarmerHistory: 'किसान इतिहास देखें',
    loadingHistory: 'इतिहास लोड हो रहा है...',
    calculateBillPreview: 'बिल प्रीव्यू की गणना करें',
    calculatingPreview: 'प्रीव्यू गणना हो रही है...',
    finalizeSettlement: 'सेटलमेंट फाइनल करें',
    finalizing: 'सेटलमेंट फाइनल हो रहा है...',
    reset: 'रीसेट करें',
    settlementCompletedTitle: 'बिल सेटलमेंट सफलतापूर्वक फाइनल हो गया',
    settlementRef: 'सेटलमेंट संदर्भ:',
    backToHistory: 'सेटलमेंट इतिहास पर वापस जाएं',
    settlementDetails: 'सेटलमेंट विवरण',
    farmerInfo: 'किसान जानकारी',
    farmerCode: 'किसान कोड:',
    mobile: 'मोबाइल:',
    billingPeriod: 'बिलिंग अवधि',
    cycleType: 'चक्र प्रकार:',
    settlementSummary: 'सेटलमेंट सारांश',
    finalizationInfo: 'अंतिम पुष्टि जानकारी',
    settledBy: 'निपटानकर्ता',
    settledAt: 'निपटान समय',
    paymentMode: 'भुगतान माध्यम',
    grossMilkValue: 'कुल दूध राशि',
    feedDeduction: 'पशु आहार कटौती',
    advanceDeduction: 'एडवांस कटौती',
    netPayable: 'शुद्ध देय राशि',
    totalLitres: 'कुल लीटर',
    previousFeedPending: 'पिछला पशु आहार बकाया',
    remainingFeedBalance: 'शेष पशु आहार बकाया',
    previousAdvancePending: 'पिछला एडवांस बकाया',
    remainingAdvanceBalance: 'शेष एडवांस बकाया',
    milkCollectionHistory: 'दूध संग्रह इतिहास',
    feedDeductionHistory: 'पशु आहार उधार इतिहास',
    advanceHistory: 'एडवांस इतिहास',
    noSettlementsFound: 'कोई अंतिम सेटलमेंट नहीं मिला।',
    loadingSettlements: 'सेटलमेंट इतिहास लोड हो रहा है...',
    printBill: 'बिल प्रिंट करें',
    viewDetails: 'विवरण देखें',
    entriesCount: 'प्रविष्टियाँ',
    totalCollected: 'कुल दूध मूल्य',
    totalFeedCredit: 'बकाया पशु आहार उधार',
    totalAdvancePending: 'बकाया एडवांस',
  },
  mr: {
    title: 'बिल सेटलमेंट (हिशोब)',
    subtitle: 'पेमेंट सायकल आणि शेतकरी निवडा, बिलाचा प्रीव्ह्यू पहा किंवा पूर्ण झालेल्या बिलांचा इतिहास पहा.',
    newSettlement: 'नवीन सेटलमेंट',
    settlementHistory: 'सेटलमेंट इतिहास',
    billingPeriodTitle: '१. पेमेंट सायकल आणि कालावधी निवडा',
    paymentCycle: 'पेमेंट सायकल',
    cycle10Days: '१० दिवस',
    cycle15Days: '१५ दिवस',
    cycleMonthly: 'मासिक',
    cycleCustom: 'कस्टम',
    startDate: 'सुरुवात दिनांक',
    endDate: 'शेवट दिनांक',
    selectFarmer: '२. शेतकरी निवडा',
    searchFarmerPlaceholder: 'कोड किंवा नावाने शेतकरी शोधा...',
    getFarmerHistory: 'शेतकरी इतिहास पहा',
    loadingHistory: 'इतिहास लोड होत आहे...',
    calculateBillPreview: 'बिल प्रीव्ह्यू काढा',
    calculatingPreview: 'बिल मोजणी सुरू आहे...',
    finalizeSettlement: 'बिल सेटलमेंट पक्के करा',
    finalizing: 'बिल पक्के होत आहे...',
    reset: 'रीसेट करा',
    settlementCompletedTitle: 'बिल सेटलमेंट यशस्वीरित्या पूर्ण झाले',
    settlementRef: 'सेटलमेंट संदर्भ:',
    backToHistory: 'सेटलमेंट इतिहासावर परत जा',
    settlementDetails: 'सेटलमेंट तपशील',
    farmerInfo: 'शेतकरी माहिती',
    farmerCode: 'शेतकरी कोड:',
    mobile: 'मोबाईल:',
    billingPeriod: 'बिल कालावधी',
    cycleType: 'सायकल प्रकार:',
    settlementSummary: 'सेटलमेंट सारांश',
    finalizationInfo: 'अंतिम नोंद माहिती',
    settledBy: 'सेटलमेंट करणारे',
    settledAt: 'सेटलमेंट वेळ',
    paymentMode: 'पेमेंट पद्धत',
    grossMilkValue: 'एकूण दूध रक्कम',
    feedDeduction: 'पशुखाद्य कपात',
    advanceDeduction: 'अॅडव्हान्स कपात',
    netPayable: 'निव्वळ देय रक्कम',
    totalLitres: 'एकूण लिटर',
    previousFeedPending: 'मागील पशुखाद्य बाकी',
    remainingFeedBalance: 'उर्वरित पशुखाद्य बाकी',
    previousAdvancePending: 'मागील अॅडव्हान्स बाकी',
    remainingAdvanceBalance: 'उर्वरित अॅडव्हान्स बाकी',
    milkCollectionHistory: 'दूध संकलन इतिहास',
    feedDeductionHistory: 'पशुखाद्य उधारी इतिहास',
    advanceHistory: 'अॅडव्हान्स इतिहास',
    noSettlementsFound: 'कोणतेही पूर्ण झालेले सेटलमेंट आढळले नाही.',
    loadingSettlements: 'सेटलमेंट इतिहास लोड होत आहे...',
    printBill: 'बिल प्रिंट करा',
    viewDetails: 'तपशील पहा',
    entriesCount: 'नोंदी',
    totalCollected: 'एकूण दूध रक्कम',
    totalFeedCredit: 'थकीत पशुखाद्य उधारी',
    totalAdvancePending: 'थकीत अॅडव्हान्स',
  },
};

