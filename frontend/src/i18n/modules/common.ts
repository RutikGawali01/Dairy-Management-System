import type { Language } from '../translations';

export interface CommonTranslations {
  save: string;
  saving: string;
  cancel: string;
  close: string;
  delete: string;
  edit: string;
  back: string;
  retry: string;
  refresh: string;
  search: string;
  loading: string;
  actions: string;
  confirm: string;
  clear: string;
  submit: string;
  discard: string;
  print: string;
  download: string;
  upload: string;
  all: string;
  active: string;
  inactive: string;
  status: string;
  date: string;
  notes: string;
  total: string;
  page: string;
  of: string;
  previous: string;
  next: string;
  perPage: string;
  showing: string;
  noData: string;
  exportCsv: string;
  bulkImport: string;
  cow: string;
  buffalo: string;
  mix: string;
  morning: string;
  evening: string;
  optional: string;
  more: string;
  requiredFieldsError: string;
  unknownError: string;
}

export const commonTranslations: Record<Language, CommonTranslations> = {
  en: {
    save: 'Save',
    saving: 'Saving...',
    cancel: 'Cancel',
    close: 'Close',
    delete: 'Delete',
    edit: 'Edit',
    back: 'Back',
    retry: 'Retry',
    refresh: 'Refresh',
    search: 'Search',
    loading: 'Loading...',
    actions: 'Actions',
    confirm: 'Confirm',
    clear: 'Clear',
    submit: 'Submit',
    discard: 'Discard',
    print: 'Print',
    download: 'Download',
    upload: 'Upload',
    all: 'All',
    active: 'Active',
    inactive: 'Inactive',
    status: 'Status',
    date: 'Date',
    notes: 'Notes',
    total: 'Total',
    page: 'Page',
    of: 'of',
    previous: 'Previous',
    next: 'Next',
    perPage: 'per page',
    showing: 'Showing',
    noData: 'No data available',
    exportCsv: 'Export CSV',
    bulkImport: 'Bulk Import',
    cow: 'COW',
    buffalo: 'BUFFALO',
    mix: 'MIX',
    morning: 'MORNING',
    evening: 'EVENING',
    optional: 'Optional',
    more: 'More',
    requiredFieldsError: 'Please fill in all required fields.',
    unknownError: 'Unknown error',
  },
  hi: {
    save: 'सहेजें',
    saving: 'सहेजा जा रहा है...',
    cancel: 'रद्द करें',
    close: 'बंद करें',
    delete: 'हटाएं',
    edit: 'संपादित करें',
    back: 'वापस',
    retry: 'पुनः प्रयास करें',
    refresh: 'रीफ्रेश करें',
    search: 'खोजें',
    loading: 'लोड हो रहा है...',
    actions: 'कार्रवाई',
    confirm: 'पुष्टि करें',
    clear: 'साफ़ करें',
    submit: 'जमा करें',
    discard: 'हटाएं',
    print: 'प्रिंट करें',
    download: 'डाउनलोड',
    upload: 'अपलोड',
    all: 'सभी',
    active: 'सक्रिय',
    inactive: 'निष्क्रिय',
    status: 'स्थिति',
    date: 'तारीख',
    notes: 'टिप्पणी',
    total: 'कुल',
    page: 'पृष्ठ',
    of: 'में से',
    previous: 'पिछला',
    next: 'अगला',
    perPage: 'प्रति पृष्ठ',
    showing: 'दिखा रहा है',
    noData: 'कोई डेटा उपलब्ध नहीं है',
    exportCsv: 'CSV निर्यात करें',
    bulkImport: 'बल्क इम्पोर्ट',
    cow: 'गाय',
    buffalo: 'भैंस',
    mix: 'मिक्स',
    morning: 'सुबह',
    evening: 'शाम',
    optional: 'वैकल्पिक',
    more: 'अधिक',
    requiredFieldsError: 'कृपया सभी आवश्यक फ़ील्ड भरें।',
    unknownError: 'अज्ञात त्रुटि',
  },
  mr: {
    save: 'जतन करा',
    saving: 'जतन होत आहे...',
    cancel: 'रद्द करा',
    close: 'बंद करा',
    delete: 'हटवा',
    edit: 'संपादित करा',
    back: 'मागे',
    retry: 'पुन्हा प्रयत्न करा',
    refresh: 'रिफ्रेश करा',
    search: 'शोधा',
    loading: 'लोड होत आहे...',
    actions: 'कृती',
    confirm: 'निश्चित करा',
    clear: 'साफ करा',
    submit: 'सबमिट करा',
    discard: 'रद्द करा',
    print: 'प्रिंट करा',
    download: 'डाउनलोड',
    upload: 'अपलोड',
    all: 'सर्व',
    active: 'सक्रिय',
    inactive: 'निष्क्रिय',
    status: 'स्थिती',
    date: 'दिनांक',
    notes: 'टीप',
    total: 'एकूण',
    page: 'पान',
    of: 'पैकी',
    previous: 'मागील',
    next: 'पुढील',
    perPage: 'प्रति पान',
    showing: 'दाखवत आहे',
    noData: 'माहिती उपलब्ध नाही',
    exportCsv: 'CSV निर्यात करा',
    bulkImport: 'बल्क इम्पोर्ट',
    cow: 'गाय',
    buffalo: 'म्हैस',
    mix: 'मिक्स',
    morning: 'सकाळ',
    evening: 'सायंकाळ',
    optional: 'ऐच्छिक',
    more: 'अधिक',
    requiredFieldsError: 'कृपया सर्व आवश्यक माहिती भरा.',
    unknownError: 'अज्ञात त्रुटी',
  },
};

