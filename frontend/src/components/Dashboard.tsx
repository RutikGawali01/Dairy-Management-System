import { lazy, Suspense, useState, useEffect, useMemo, useRef } from 'react';
import { SearchableSelect } from './SearchableSelect';
import {
  useUIStore,
  useAuthStore,
  useDashboardStore,
  useFarmerStore,
  useMilkStore,
  useFeedStore,
  useAdvanceStore,
  useProfileStore,
  useBillingStore,
  useTranslation,
} from '../store';
import type { Advance } from '../store';
import type { MilkEntry } from '../store/collection/useMilkCollectionStore';
import { Decimal } from 'decimal.js';
const RateChartModule = lazy(() =>
  import('../modules/rateChart/RateChartModule').then((m) => ({ default: m.RateChartModule }))
);
const BillingSettlementScreen = lazy(() =>
  import('../modules/billing/screens/BillingSettlementScreen').then((m) => ({
    default: m.BillingSettlementScreen,
  }))
);
const AssistantScreen = lazy(() =>
  import('../modules/assistant/screens/AssistantScreen').then((m) => ({
    default: m.AssistantScreen,
  }))
);
const SmsFailuresScreen = lazy(() =>
  import('../modules/notifications/components/SmsFailuresScreen').then((m) => ({
    default: m.SmsFailuresScreen,
  }))
);
const NotificationSettingsSection = lazy(() =>
  import('../modules/notifications/components/NotificationSettingsSection').then((m) => ({
    default: m.NotificationSettingsSection,
  }))
);
const CustomerNotificationConsentSection = lazy(() =>
  import('../modules/notifications/components/CustomerNotificationConsentSection').then((m) => ({
    default: m.CustomerNotificationConsentSection,
  }))
);
import { useLiveRateCalculator } from '../modules/rateChart/hooks/useLiveRateCalculator';
import { CalculationSnapshotModal } from './CalculationSnapshotModal';
import LanguageSelector from './LanguageSelector';
import TableSkeleton from './TableSkeleton';
import ReceiptModal, { type ReceiptType } from './ReceiptModal';
import BulkImportModal from './BulkImportModal';
import { PaginationControls, paginateItems, getResponsivePageSize } from './PaginationControls';
import { exportMilkCollectionsCsv, exportFarmersCsv } from '../utils/csvExport';
import { DEFAULT_SHIFT_TIMINGS, resolveAutoShift, formatTime12h } from '../utils/shiftTime';
import {
  Milk,
  Users,
  ShoppingBag,
  Coins,
  LayoutDashboard,
  LogOut,
  Home,
  Plus,
  AlertTriangle,
  CheckCircle,
  DollarSign,
  UserPlus,
  HandCoins,
  History as HistoryIcon,
  LayoutGrid,
  X,
  Search,
  Settings,
  Building2,
  Save,
  Printer,
  Upload,
  Download,
  Calculator,
  FileText,
  Clock,
  Lock,
  Package,
  Sparkles,
} from 'lucide-react';

const formatAutoDecimal = (raw: string, prev: string): string => {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return '';
  if (raw.length < prev.length) {
    return cleaned.endsWith('.') ? cleaned.slice(0, -1) : cleaned;
  }
  if (cleaned.includes('.')) {
    const [intPart, ...rest] = cleaned.split('.');
    const decPart = rest.join('').slice(0, 2);
    return decPart.length > 0 ? `${intPart}.${decPart}` : `${intPart}.`;
  }
  return cleaned.length === 1 ? cleaned : `${cleaned.slice(0, -1)}.${cleaned.slice(-1)}`;
};

export default function Dashboard() {
  const setView = useUIStore((state) => state.setView);
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const { t } = useTranslation();

  const dashboardStats = useDashboardStore((state) => state.dashboardStats);
  const fetchDashboard = useDashboardStore((state) => state.fetchDashboard);
  const adminError = useDashboardStore((state) => state.error);

  const farmers = useFarmerStore((state) => state.farmers);
  const fetchFarmers = useFarmerStore((state) => state.fetchFarmers);
  const addFarmer = useFarmerStore((state) => state.createFarmer);
  const updateFarmer = useFarmerStore((state) => state.updateFarmer);
  const toggleFarmerStatus = useFarmerStore((state) => state.toggleFarmerStatus);
  const farmerStatus = useFarmerStore((state) => state.status);
  const farmerError = useFarmerStore((state) => state.error);

  const collections = useMilkStore((state) => state.collections);
  const history = useMilkStore((state) => state.history);
  const pendingQueue = useMilkStore((state) => state.pendingQueue);
  const fetchCollections = useMilkStore((state) => state.fetchCollections);
  const fetchHistory = useMilkStore((state) => state.fetchHistory);
  const addCollectionEntry = useMilkStore((state) => state.createCollectionEntry);
  const enqueueCollectionEntry = useMilkStore((state) => state.enqueueCollectionEntry);
  const retryQueuedEntry = useMilkStore((state) => state.retryQueuedEntry);
  const dismissFailedEntry = useMilkStore((state) => state.dismissFailedEntry);
  const milkStatus = useMilkStore((state) => state.status);
  const milkError = useMilkStore((state) => state.error);

  const dealers = useFeedStore((state) => state.dealers);
  const purchases = useFeedStore((state) => state.purchases);
  const sales = useFeedStore((state) => state.sales);
  const fetchDealers = useFeedStore((state) => state.fetchDealers);
  const fetchPurchases = useFeedStore((state) => state.fetchPurchases);
  const fetchSales = useFeedStore((state) => state.fetchSales);
  const addDealer = useFeedStore((state) => state.createDealer);
  const updateDealer = useFeedStore((state) => state.updateDealer);
  const toggleDealerStatus = useFeedStore((state) => state.toggleDealerStatus);
  const recordPurchase = useFeedStore((state) => state.createPurchase);
  const recordSale = useFeedStore((state) => state.createSale);
  const feedStatus = useFeedStore((state) => state.status);
  const feedError = useFeedStore((state) => state.error);

  const advances = useAdvanceStore((state) => state.advances);
  const fetchAdvances = useAdvanceStore((state) => state.fetchAdvances);
  const createAdvance = useAdvanceStore((state) => state.createAdvance);
  const addRepayment = useAdvanceStore((state) => state.createRepayment);
  const getAdvanceById = useAdvanceStore((state) => state.getAdvanceById);
  const fetchCustomerAdvances = useAdvanceStore((state) => state.fetchCustomerAdvances);
  const customerSummary = useAdvanceStore((state) => state.customerSummary);
  const advStatus = useAdvanceStore((state) => state.status);
  const advLoading = advStatus === 'loading';
  const advError = useAdvanceStore((state) => state.error);

  const profile = useProfileStore((state) => state.profile);
  const fetchProfile = useProfileStore((state) => state.fetchProfile);
  const updateProfile = useProfileStore((state) => state.updateProfile);
  const isUpdatingProfile = useProfileStore((state) => state.status === 'loading');
  const profileError = useProfileStore((state) => state.error);

  const fetchSettlements = useBillingStore((state) => state.fetchSettlements);
  const createSettlement = useBillingStore((state) => state.createSettlement);
  const billingStatus = useBillingStore((state) => state.status);
  const isSettlingBill = billingStatus === 'loading';
  const billingError = useBillingStore((state) => state.error);

  const fetchError = adminError || farmerError || milkError || feedError || advError || profileError || billingError;

  // Mobile/tablet "More" bottom-sheet navigation state
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);

  // Internal routing in Dashboard
  const [dbTab, setDbTab] = useState<'overview' | 'milk' | 'rates' | 'farmers' | 'feed' | 'billing' | 'advances' | 'assistant' | 'smsFailures' | 'settings'>('overview');

  // Initial core bootstrap
  useEffect(() => {
    if (user) {
      fetchDashboard();
      fetchFarmers();
      fetchProfile();
      fetchCollections();
    }
  }, [user]);

  // Refresh dashboard stats every 60 seconds
  useEffect(() => {
    if (!user) return;
    const interval = setInterval(() => fetchDashboard(), 60000);
    return () => clearInterval(interval);
  }, [user]);

  // Targeted Data Refetching on Tab Switch
  useEffect(() => {
    if (!user) return;
    switch (dbTab) {
      case 'overview':
        fetchDashboard();
        fetchFarmers();
        fetchCollections();
        break;
      case 'milk':
        fetchFarmers();
        fetchCollections();
        break;
      case 'farmers':
        fetchFarmers();
        break;
      case 'feed':
        fetchDealers();
        fetchPurchases();
        fetchSales();
        fetchFarmers();
        break;
      case 'billing':
        fetchSettlements();
        fetchFarmers();
        break;
      case 'advances':
        fetchAdvances();
        fetchFarmers();
        break;
      case 'settings':
        fetchProfile();
        break;
    }
  }, [dbTab, user]);

  // Modal control states
  const [farmerModalOpen, setFarmerModalOpen] = useState(false);
  const [dealerModalOpen, setDealerModalOpen] = useState(false);
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const inFlightActionsRef = useRef<Set<string>>(new Set());
  const [isSubmittingFeedSale, setIsSubmittingFeedSale] = useState(false);
  const [isSubmittingDealer, setIsSubmittingDealer] = useState(false);
  const [isSubmittingPurchase, setIsSubmittingPurchase] = useState(false);
  const [togglingFarmerId, setTogglingFarmerId] = useState<string | null>(null);
  const [togglingDealerId, setTogglingDealerId] = useState<string | null>(null);

  // Rate Chart & Historical Collection Modals
  const [snapshotEntry, setSnapshotEntry] = useState<MilkEntry | null>(null);

  // Receipt Modal State
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [receiptType, setReceiptType] = useState<ReceiptType>('milk');
  const [receiptData, setReceiptData] = useState<any>(null);

  const openMilkReceipt = (entry: MilkEntry) => {
    const farmer = farmers.find((f) => f.id === entry.customerId || f.code === entry.customerCode);
    setReceiptType('milk');
    setReceiptData({
      customerCode: entry.customerCode,
      customerName: entry.customerName,
      mobile: farmer?.mobile,
      date: entry.date,
      shift: entry.shift,
      milkType: entry.milkType,
      quantity: entry.quantity,
      fat: entry.fat,
      snf: entry.snf,
      rate: entry.rate,
      totalAmount: entry.totalAmount,
    });
    setReceiptModalOpen(true);
  };

  const openFeedReceipt = (sale: any) => {
    const farmer = farmers.find((f) => f.id === sale.customerId || f.code === sale.customer?.code);
    setReceiptType('feed');
    setReceiptData({
      customerCode: sale.customer?.code,
      customerName: sale.customer?.name || 'Customer',
      mobile: farmer?.mobile || sale.customer?.mobile,
      date: sale.saleDate ? sale.saleDate.split('T')[0] : new Date().toLocaleDateString(),
      feedName: sale.foodPurchase?.foodName || 'Cattle Feed',
      quantity: sale.quantity,
      totalAmount: sale.totalAmount,
      isCash: sale.isCashPayment,
      pendingBalance: sale.pendingAmount,
    });
    setReceiptModalOpen(true);
  };
  // Bulk Import Modal State
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [advanceModalOpen, setAdvanceModalOpen] = useState(false);
  const [repaymentModalOpen, setRepaymentModalOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [selectedAdvance, setSelectedAdvance] = useState<Advance | null>(null);

  // 1. ADD FARMER FORM STATE
  const [fCode, setFCode] = useState('');
  const [fName, setFName] = useState('');
  const [fMobile, setFMobile] = useState('');
  const [fAddress, setFAddress] = useState('');
  const [fMilkType, setFMilkType] = useState<'COW' | 'BUFFALO'>('COW');
  const [fBankName, setFBankName] = useState('');
  const [fAccountNo, setFAccountNo] = useState('');
  const [fIfscCode, setFIfscCode] = useState('');
  const [farmerSuccessMsg, setFarmerSuccessMsg] = useState('');
  const [farmerErrorMsg, setFarmerErrorMsg] = useState('');
  const [isSubmittingFarmer, setIsSubmittingFarmer] = useState(false);
  const [editFarmerId, setEditFarmerId] = useState<string | null>(null);

  // 2. ADD DEALER STATE
  const [dName, setDName] = useState('');
  const [dPhone, setDPhone] = useState('');
  const [dAddress, setDAddress] = useState('');
  const [dCode, setDCode] = useState('');
  const [editDealerId, setEditDealerId] = useState<string | null>(null);

  // 3. RECORD BULK PURCHASE STATE
  const [pDealerId, setPDealerId] = useState('');
  const [pFoodName, setPFoodName] = useState('');
  const [pQty, setPQty] = useState('');
  const [pBuyRate, setPBuyRate] = useState('');
  const [pSellRate, setPSellRate] = useState('');
  const [pPaid, setPPaid] = useState('');
  const [pDate, setPDate] = useState(new Date().toISOString().split('T')[0]);

  // 4. MILK ENTRY FORM STATE
  const [selectedFarmerCode, setSelectedFarmerCode] = useState('');
  const [farmerCodeInput, setFarmerCodeInput] = useState('');
  const [milkQty, setMilkQty] = useState('');
  const [milkFat, setMilkFat] = useState('');
  const [milkSnf, setMilkSnf] = useState('');
  const farmerCodeInputRef = useRef<HTMLInputElement>(null);
  const milkQtyInputRef = useRef<HTMLInputElement>(null);
  const milkFatInputRef = useRef<HTMLInputElement>(null);
  const milkSnfInputRef = useRef<HTMLInputElement>(null);
  const milkSaveBtnRef = useRef<HTMLButtonElement>(null);

  const handleMilkArrowNav = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLButtonElement>,
    targets: {
      left?: React.RefObject<HTMLElement | null>;
      right?: React.RefObject<HTMLElement | null>;
      up?: React.RefObject<HTMLElement | null>;
      down?: React.RefObject<HTMLElement | null>;
    }
  ) => {
    const el = e.currentTarget;
    const isInput = el instanceof HTMLInputElement;

    if (e.key === 'ArrowUp' && targets.up?.current) {
      e.preventDefault();
      targets.up.current.focus();
      return;
    }
    if (e.key === 'ArrowDown' && targets.down?.current) {
      e.preventDefault();
      targets.down.current.focus();
      return;
    }
    if (e.key === 'ArrowLeft' && targets.left?.current) {
      if (!isInput || (el.selectionStart === 0 && el.selectionEnd === 0)) {
        e.preventDefault();
        targets.left.current.focus();
      }
      return;
    }
    if (e.key === 'ArrowRight' && targets.right?.current) {
      if (!isInput || (el.selectionStart === el.value.length && el.selectionEnd === el.value.length)) {
        e.preventDefault();
        targets.right.current.focus();
      }
    }
  };
  const [currentClock, setCurrentClock] = useState(() => new Date());
  const activeAdminConfig = profile || user;
  const isFatOnlyMode = activeAdminConfig?.collectionType === 'FAT_BASED';
  const configuredCollectionShift = activeAdminConfig?.collectionShift || 'BOTH';
  const autoShiftInfo = resolveAutoShift(activeAdminConfig, currentClock);
  const milkShift = autoShiftInfo.shift;
  const [milkSuccessMsg, setMilkSuccessMsg] = useState('');
  const [milkErrorMsg, setMilkErrorMsg] = useState('');
  const [milkStartDate, setMilkStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [milkEndDate, setMilkEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [milkShiftFilter, setMilkShiftFilter] = useState<'CURRENT' | 'ALL'>('CURRENT');

  // 5. FEED SALE FORM STATE
  const [saleFarmerId, setSaleFarmerId] = useState('');
  const [salePurchaseId, setSalePurchaseId] = useState('');
  const [saleQty, setSaleQty] = useState('1');
  const [salePaidAmount, setSalePaidAmount] = useState('0');
  const [saleCredit, setSaleCredit] = useState(true);

  // 6. BILLING (persisted via billing store)
  const [billingFarmerId, setBillingFarmerId] = useState('');
  const [billingAdvanceDeduction, setBillingAdvanceDeduction] = useState('');
  const [billingStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().split('T')[0];
  });
  const [billingEndDate] = useState(new Date().toISOString().split('T')[0]);

  // 7. SETTINGS / PROFILE FORM STATE
  const [profOwnerName, setProfOwnerName] = useState(user?.ownerName || '');
  const [profMobile, setProfMobile] = useState(user?.mobile || '');
  const [profDairyName, setProfDairyName] = useState(user?.dairyName || '');
  const [profVillage, setProfVillage] = useState(user?.village || '');
  const [profTaluka, setProfTaluka] = useState(user?.taluka || '');
  const [profDistrict, setProfDistrict] = useState(user?.district || '');
  const [profState, setProfState] = useState(user?.state || '');
  const [profCollectionType, setProfCollectionType] = useState<'FAT_BASED' | 'FAT_SNF_BASED'>(user?.collectionType || 'FAT_SNF_BASED');
  const [profMilkType, setProfMilkType] = useState<'COW' | 'BUFFALO'>(user?.milkType || 'COW');
  const [profCollectionShift, setProfCollectionShift] = useState<'MORNING' | 'EVENING' | 'BOTH'>(user?.collectionShift || 'BOTH');
  const [profMorningShiftStart, setProfMorningShiftStart] = useState(user?.morningShiftStart || DEFAULT_SHIFT_TIMINGS.morningShiftStart);
  const [profMorningShiftEnd, setProfMorningShiftEnd] = useState(user?.morningShiftEnd || DEFAULT_SHIFT_TIMINGS.morningShiftEnd);
  const [profEveningShiftStart, setProfEveningShiftStart] = useState(user?.eveningShiftStart || DEFAULT_SHIFT_TIMINGS.eveningShiftStart);
  const [profEveningShiftEnd, setProfEveningShiftEnd] = useState(user?.eveningShiftEnd || DEFAULT_SHIFT_TIMINGS.eveningShiftEnd);
  const [profPaymentPeriod, setProfPaymentPeriod] = useState<'DAILY' | 'WEEKLY' | 'TEN_DAY' | 'BIWEEKLY' | 'MONTHLY'>(user?.paymentPeriod || 'WEEKLY');
  const [profGstin, setProfGstin] = useState(user?.gstin || '');
  const [profileSuccessMsg, setProfileSuccessMsg] = useState('');
  const [profileFormError, setProfileFormError] = useState('');

  // Keep currentClock updated so shift auto-selection reacts when crossing shift boundaries
  useEffect(() => {
    const timer = setInterval(() => setCurrentClock(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Auto-focus farmer code input when navigating to Milk Entry tab
  useEffect(() => {
    if (dbTab === 'milk') {
      const timer = setTimeout(() => {
        farmerCodeInputRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [dbTab]);

  // Sync profile form when profile/user loads or changes
  useEffect(() => {
    const src = profile || user;
    if (src) {
      if (src.ownerName) setProfOwnerName(src.ownerName);
      if (src.mobile) setProfMobile(src.mobile);
      if (src.dairyName) setProfDairyName(src.dairyName);
      if (src.village) setProfVillage(src.village);
      if (src.taluka) setProfTaluka(src.taluka);
      if (src.district) setProfDistrict(src.district);
      if (src.state) setProfState(src.state);
      if (src.collectionType) setProfCollectionType(src.collectionType);
      if (src.milkType) setProfMilkType(src.milkType);
      if (src.collectionShift) setProfCollectionShift(src.collectionShift);
      if (src.morningShiftStart) setProfMorningShiftStart(src.morningShiftStart);
      if (src.morningShiftEnd) setProfMorningShiftEnd(src.morningShiftEnd);
      if (src.eveningShiftStart) setProfEveningShiftStart(src.eveningShiftStart);
      if (src.eveningShiftEnd) setProfEveningShiftEnd(src.eveningShiftEnd);
      if (src.paymentPeriod) setProfPaymentPeriod(src.paymentPeriod);
      if ((src as any).gstin) setProfGstin((src as any).gstin);
    }
  }, [profile, user]);

  // Fetch milk history whenever date range, farmer, or user session changes
  useEffect(() => {
    if (user) {
      fetchHistory(billingStartDate, billingEndDate, billingFarmerId || undefined);
      if (billingFarmerId) {
        fetchCustomerAdvances(billingFarmerId);
      }
    }
  }, [user, billingStartDate, billingEndDate, billingFarmerId]);

  // Auto-dismiss profile notification toasts after 4 seconds
  useEffect(() => {
    if (!profileSuccessMsg) return;
    const timer = setTimeout(() => setProfileSuccessMsg(''), 4000);
    return () => clearTimeout(timer);
  }, [profileSuccessMsg]);

  // 8. ADVANCE FORM & FILTER STATES
  const [advSearchQuery, setAdvSearchQuery] = useState('');
  const [advStatusFilter, setAdvStatusFilter] = useState<'ALL' | 'ACTIVE' | 'PARTIALLY_RECOVERED' | 'CLOSED'>('ALL');
  const [advCustomerId, setAdvCustomerId] = useState('');
  const [advAmount, setAdvAmount] = useState('');

  // 9. TABLE PAGINATION & FEED SUB-TAB STATES
  const [feedSubTab, setFeedSubTab] = useState<'sales' | 'purchases' | 'dealers'>('sales');
  const [purchasesPage, setPurchasesPage] = useState(1);
  const [purchasesPageSize, setPurchasesPageSize] = useState(() => getResponsivePageSize(10, 5));
  const [overviewMilkPage, setOverviewMilkPage] = useState(1);
  const [overviewMilkPageSize, setOverviewMilkPageSize] = useState(() => getResponsivePageSize(10, 5));
  const [milkPage, setMilkPage] = useState(1);
  const [milkPageSize, setMilkPageSize] = useState(() => getResponsivePageSize(10, 5));
  const [farmersPage, setFarmersPage] = useState(1);
  const [farmersPageSize, setFarmersPageSize] = useState(() => getResponsivePageSize(10, 5));
  const [salesPage, setSalesPage] = useState(1);
  const [salesPageSize, setSalesPageSize] = useState(() => getResponsivePageSize(10, 5));
  const [dealersPage, setDealersPage] = useState(1);
  const [dealersPageSize, setDealersPageSize] = useState(() => getResponsivePageSize(10, 5));
  const [outOfStockPage, setOutOfStockPage] = useState(1);
  const [outOfStockPageSize, setOutOfStockPageSize] = useState(() => getResponsivePageSize(10, 5));
  const [advancesPage, setAdvancesPage] = useState(1);
  const [advancesPageSize, setAdvancesPageSize] = useState(() => getResponsivePageSize(10, 5));
  const [advDate, setAdvDate] = useState(new Date().toISOString().split('T')[0]);
  const [advNotes, setAdvNotes] = useState('');

  const [repayAmount, setRepayAmount] = useState('');
  const [repayNotes, setRepayNotes] = useState('');

  // Search farmers filter
  const [searchQuery, setSearchQuery] = useState('');

  // Auto-dismiss notification toasts after 4-5 seconds
  useEffect(() => {
    if (!milkSuccessMsg) return;
    const timer = setTimeout(() => setMilkSuccessMsg(''), 4000);
    return () => clearTimeout(timer);
  }, [milkSuccessMsg]);

  useEffect(() => {
    if (!milkErrorMsg) return;
    const timer = setTimeout(() => setMilkErrorMsg(''), 5000);
    return () => clearTimeout(timer);
  }, [milkErrorMsg]);

  useEffect(() => {
    if (!farmerSuccessMsg) return;
    const timer = setTimeout(() => setFarmerSuccessMsg(''), 4000);
    return () => clearTimeout(timer);
  }, [farmerSuccessMsg]);

  useEffect(() => {
    if (!farmerErrorMsg) return;
    const timer = setTimeout(() => setFarmerErrorMsg(''), 5000);
    return () => clearTimeout(timer);
  }, [farmerErrorMsg]);

  // ── Derived state ──────────────────────────────────────────────────────────

  const filteredAdvances = advances.filter(a => {
    const farmer = farmers.find(f => f.id === a.customerId);
    const farmerCodeStr = farmer ? String(farmer.code) : ((a.customer as any)?.code !== undefined ? String((a.customer as any).code) : '');

    const query = advSearchQuery.trim().toLowerCase();
    const matchesSearch = !query ||
      a.advanceNumber.toLowerCase().includes(query) ||
      (a.customer?.name && a.customer.name.toLowerCase().includes(query)) ||
      (a.customer?.mobile && a.customer.mobile.includes(query)) ||
      (farmerCodeStr && farmerCodeStr.toLowerCase().includes(query)) ||
      (a.notes && a.notes.toLowerCase().includes(query));

    const matchesStatus = advStatusFilter === 'ALL' || a.status === advStatusFilter;
    return matchesSearch && matchesStatus;
  });

  const totalAdvanceIssued = advances.reduce(
    (sum, a) => sum.plus(new Decimal(a.originalAmount || 0)),
    new Decimal(0)
  ).toNumber();
  const totalRecoveredAmt = advances.reduce(
    (sum, a) => sum.plus(new Decimal(a.recoveredAmount || 0)),
    new Decimal(0)
  ).toNumber();
  const totalPendingBal = advances.reduce(
    (sum, a) => sum.plus(new Decimal(a.pendingAmount || 0)),
    new Decimal(0)
  ).toNumber();

  const activeFarmersByCode = useMemo(() => {
    const map = new Map<string, (typeof farmers)[number]>();
    for (const f of farmers) {
      if (f.isActive) {
        map.set(String(f.code), f);
      }
    }
    return map;
  }, [farmers]);

  const foundFarmer = selectedFarmerCode
    ? activeFarmersByCode.get(String(selectedFarmerCode)) ?? farmers.find(f => f.code === Number(selectedFarmerCode))
    : undefined;

  const liveCalc = useLiveRateCalculator({
    milkType: (foundFarmer?.milkType as any) || 'COW',
    fat: milkFat,
    snf: milkSnf,
    quantity: milkQty,
    isFatOnly: isFatOnlyMode,
  });

  const liveRate = parseFloat(liveCalc.rate) || 0;
  const liveTotalPayout = parseFloat(liveCalc.totalAmount) || 0;

  // Overview metrics — from DB dashboard endpoint
  const todayLiters = dashboardStats?.todayMilkCollection ?? 0;
  const todayValue = dashboardStats?.todayAmount ?? 0;
  const totalCustomers = dashboardStats?.totalCustomers ?? farmers.length;

  // Today's collections list (for overview table)
  // Backend `/milk/today` already filters for today's entries
  const todayCollections = collections;

  // Billing (calculated from fetched history entries, strictly excluding reversed collections)
  const targetBillingFarmer = farmers.find(f => f.id === billingFarmerId);
  const billingCollections = history.filter(c =>
    !c.isReversed &&
    (!billingFarmerId || c.customerId === billingFarmerId) &&
    (!billingStartDate || c.date >= billingStartDate) &&
    (!billingEndDate || c.date <= billingEndDate)
  );
  const billingTotalQty = billingCollections.reduce(
    (sum, c) => sum.plus(new Decimal(c.quantity || 0)),
    new Decimal(0)
  ).toNumber();
  const billingTotalGross = billingCollections.reduce(
    (sum, c) => sum.plus(new Decimal(c.totalAmount || 0)),
    new Decimal(0)
  ).toNumber();
  const avgFat = billingCollections.length
    ? Number((billingCollections.reduce((sum, c) => sum + c.fat, 0) / billingCollections.length).toFixed(2))
    : 0;
  const avgSnf = billingCollections.length
    ? Number((billingCollections.reduce((sum, c) => sum + c.snf, 0) / billingCollections.length).toFixed(2))
    : 0;
  const maxBillingDeductible = Math.min(billingTotalGross, customerSummary?.summary?.totalPending || 0);
  const billingDeductionAmt = Math.min(maxBillingDeductible, Math.max(0, Number(billingAdvanceDeduction) || 0));
  const billingNetPayable = new Decimal(billingTotalGross)
    .minus(new Decimal(billingDeductionAmt))
    .clamp(0, Infinity)
    .toDecimalPlaces(2)
    .toNumber();

  const filteredFarmers = farmers.filter(f =>
    f.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    f.code.toString().includes(searchQuery) ||
    f.mobile.includes(searchQuery)
  );

  const todayDateStr = new Date().toISOString().split('T')[0];
  const rawDisplayCollections = (milkStartDate === todayDateStr && milkEndDate === todayDateStr) ? collections : history;
  const displayCollections =
    configuredCollectionShift !== 'BOTH'
      ? rawDisplayCollections.filter((c) => c.shift === configuredCollectionShift)
      : milkShiftFilter === 'CURRENT'
        ? rawDisplayCollections.filter((c) => c.shift === milkShift)
        : rawDisplayCollections;

  // Filter out reversed entries from volume/amount totals & averages
  const activeDisplayCollections = displayCollections.filter(c => !c.isReversed);
  const milkTotalLitres = activeDisplayCollections.reduce(
    (sum, c) => sum.plus(new Decimal(c.quantity || 0)),
    new Decimal(0)
  ).toNumber();
  const milkTotalAmount = activeDisplayCollections.reduce(
    (sum, c) => sum.plus(new Decimal(c.totalAmount || 0)),
    new Decimal(0)
  ).toNumber();
  const milkAvgFat = activeDisplayCollections.length
    ? (activeDisplayCollections.reduce((sum, c) => sum + c.fat, 0) / activeDisplayCollections.length).toFixed(1)
    : '0.0';
  const milkAvgSnf = activeDisplayCollections.length
    ? (activeDisplayCollections.reduce((sum, c) => sum + c.snf, 0) / activeDisplayCollections.length).toFixed(1)
    : '0.0';

  const availablePurchases = purchases.filter(p => p.remainingQuantity > 0);
  const outOfStockPurchases = purchases.filter(p => p.remainingQuantity <= 0);

  // Memoized options for SearchableSelect inputs
  const farmerOptionsForMilkEntry = useMemo(() => {
    return farmers.map(f => ({
      value: String(f.code),
      code: f.code,
      label: f.name,
      subLabel: f.milkType ? `${f.milkType} MILK` : '',
      searchTerms: `${f.mobile || ''}`
    }));
  }, [farmers]);

  const farmerOptionsForId = useMemo(() => {
    return farmers.map(f => ({
      value: f.id,
      code: f.code,
      label: f.name,
      subLabel: f.mobile ? `📱 ${f.mobile}` : '',
      searchTerms: `${f.milkType || ''}`
    }));
  }, [farmers]);

  const feedBatchOptions = useMemo(() => {
    return availablePurchases.map(p => ({
      value: p.id,
      label: p.foodName,
      subLabel: `${t('landing', 'stockLeft')}: ${p.remainingQuantity} bags | ₹${p.sellRate}/bag`,
      searchTerms: p.foodName
    }));
  }, [availablePurchases, t]);

  const dealerOptions = useMemo(() => {
    return dealers.map(d => ({
      value: d.id,
      code: d.code,
      label: d.name,
      subLabel: d.phone ? `📱 ${d.phone}` : (d.address || ''),
      searchTerms: `${d.address || ''}`
    }));
  }, [dealers]);

  const navItems = [
    { id: 'overview', label: t('dashboard', 'navOverview'), icon: LayoutDashboard },
    { id: 'milk', label: t('dashboard', 'navMilkRegistry'), icon: Milk },
    { id: 'rates', label: t('dashboard', 'navRates') || 'Rate Charts', icon: Calculator },
    { id: 'farmers', label: t('dashboard', 'navFarmers'), icon: Users },
    { id: 'feed', label: t('dashboard', 'navFeeds'), icon: ShoppingBag },
    { id: 'advances', label: t('dashboard', 'navAdvances'), icon: HandCoins },
    { id: 'billing', label: t('dashboard', 'navBilling'), icon: Coins },
    { id: 'assistant', label: t('settings', 'navAssistant'), icon: Sparkles },
    { id: 'smsFailures', label: 'SMS Failures', icon: AlertTriangle },
    { id: 'settings', label: t('dashboard', 'navSettings'), icon: Settings },
  ];

  const primaryMobileTabIds = new Set(['milk', 'rates', 'feed', 'advances']);
  const primaryMobileNavItems = [
    navItems.find((i) => i.id === 'milk')!,
    navItems.find((i) => i.id === 'rates')!,
    navItems.find((i) => i.id === 'feed')!,
    navItems.find((i) => i.id === 'advances')!,
  ];
  const moreMobileNavItems = navItems.filter((i) => !primaryMobileTabIds.has(i.id));
  const isMoreTabActive = !primaryMobileTabIds.has(dbTab);

  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMoreMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMoreMenuOpen]);

  // ── Handlers ───────────────────────────────────────────────────────────────

  const handleAddFarmerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingFarmer) return;

    setFarmerErrorMsg('');
    setFarmerSuccessMsg('');

    const trimmedCode = fCode.trim();
    const trimmedName = fName.trim();
    const trimmedMobile = fMobile.replace(/\D/g, '');

    if (!trimmedCode) {
      setFarmerErrorMsg(t('customer', 'codeRequired'));
      return;
    }
    if (trimmedCode.length < 1 || trimmedCode.length > 20) {
      setFarmerErrorMsg(t('customer', 'codeMin'));
      return;
    }

    if (!editFarmerId) {
      const codeNum = parseInt(trimmedCode, 10);
      const codeExists = farmers.some(
        (f) => String(f.code) === trimmedCode || (!isNaN(codeNum) && f.code === codeNum)
      );

      if (codeExists) {
        setFarmerErrorMsg(t('customer', 'duplicateCodeToast'));
        return;
      }
    }

    if (!trimmedName) {
      setFarmerErrorMsg(t('customer', 'nameRequired'));
      return;
    }

    // 2. Mobile field MUST always have exactly 10 digits
    if (!trimmedMobile || trimmedMobile.length !== 10) {
      setFarmerErrorMsg(t('customer', 'mobileInvalid'));
      return;
    }

    setIsSubmittingFarmer(true);
    try {
      let res;
      if (editFarmerId) {
        res = await updateFarmer(editFarmerId, {
          fullName: trimmedName,
          mobile: trimmedMobile,
          address: fAddress.trim(),
          milkType: fMilkType,
          bankName: fBankName.trim(),
          accountNo: fAccountNo.trim(),
          ifscCode: fIfscCode.trim(),
        });
      } else {
        res = await addFarmer({
          customerCode: trimmedCode,
          fullName: trimmedName,
          mobile: trimmedMobile,
          address: fAddress.trim(),
          milkType: fMilkType,
        });
      }

      if (res.success) {
        setFarmerModalOpen(false);
        setEditFarmerId(null);
        setFCode(''); setFName(''); setFMobile(''); setFAddress('');
        setFBankName(''); setFAccountNo(''); setFIfscCode('');
        setFarmerErrorMsg('');
        setFarmerSuccessMsg(t('customer', 'successToast'));
        fetchDashboard();
      } else {
        setFarmerSuccessMsg('');
        if (res.error?.toLowerCase().includes('already exists') || res.error?.toLowerCase().includes('code')) {
          setFarmerErrorMsg(t('customer', 'duplicateCodeToast'));
        } else {
          setFarmerErrorMsg(res.error || t('customer', 'errorToast'));
        }
      }
    } finally {
      setIsSubmittingFarmer(false);
    }
  };

  const handleEditFarmerClick = (farmer: any) => {
    setEditFarmerId(farmer.id);
    setFCode(String(farmer.code));
    setFName(farmer.name);
    setFMobile(farmer.mobile);
    setFAddress(farmer.address || '');
    setFMilkType(farmer.milkType);
    setFBankName(farmer.bankName || '');
    setFAccountNo(farmer.accountNo || '');
    setFIfscCode(farmer.ifscCode || '');
    setFarmerErrorMsg('');
    setFarmerSuccessMsg('');
    setFarmerModalOpen(true);
  };

  const handleToggleFarmer = async (id: string, currentStatus: boolean) => {
    const lockKey = `toggleFarmer:${id}`;
    if (inFlightActionsRef.current.has(lockKey)) return;
    inFlightActionsRef.current.add(lockKey);
    setTogglingFarmerId(id);
    try {
      const success = await toggleFarmerStatus(id);
      if (success) {
        setFarmerSuccessMsg(`Farmer ${currentStatus ? 'deactivated' : 'activated'} successfully.`);
      } else {
        setFarmerErrorMsg(`Failed to ${currentStatus ? 'deactivate' : 'activate'} farmer.`);
      }
    } finally {
      inFlightActionsRef.current.delete(lockKey);
      setTogglingFarmerId(null);
    }
  };

  const handleAddDealerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightActionsRef.current.has('dealerSubmit')) return;
    if (!dName || !dCode) { alert('Dealer Name and Code are required'); return; }
    inFlightActionsRef.current.add('dealerSubmit');
    setIsSubmittingDealer(true);
    try {
      let success;
      if (editDealerId) {
        success = await updateDealer(editDealerId, { name: dName, phone: dPhone, address: dAddress, code: dCode });
      } else {
        success = await addDealer({ name: dName, phone: dPhone, address: dAddress, code: dCode });
      }
      if (success) {
        setDealerModalOpen(false);
        setEditDealerId(null);
        setDName(''); setDPhone(''); setDAddress(''); setDCode('');
      } else {
        const err = useFeedStore.getState().error;
        alert(err || `Failed to ${editDealerId ? 'update' : 'create'} dealer.`);
      }
    } finally {
      inFlightActionsRef.current.delete('dealerSubmit');
      setIsSubmittingDealer(false);
    }
  };

  const handleEditDealerClick = (dealer: any) => {
    setEditDealerId(dealer.id);
    setDCode(dealer.code);
    setDName(dealer.name);
    setDPhone(dealer.phone);
    setDAddress(dealer.address || '');
    setDealerModalOpen(true);
  };

  const handleToggleDealer = async (id: string) => {
    const lockKey = `toggleDealer:${id}`;
    if (inFlightActionsRef.current.has(lockKey)) return;
    inFlightActionsRef.current.add(lockKey);
    setTogglingDealerId(id);
    try {
      const success = await toggleDealerStatus(id);
      if (!success) {
        const err = useFeedStore.getState().error;
        alert(err || 'Failed to toggle dealer status.');
      }
    } finally {
      inFlightActionsRef.current.delete(lockKey);
      setTogglingDealerId(null);
    }
  };

  const handleRecordPurchaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightActionsRef.current.has('purchaseSubmit')) return;
    if (!pDealerId) { alert('Please select a wholesale dealer'); return; }
    inFlightActionsRef.current.add('purchaseSubmit');
    setIsSubmittingPurchase(true);
    try {
      const success = await recordPurchase({
        dealerId: pDealerId,
        foodName: pFoodName,
        quantity: Number(pQty),
        buyRate: Number(pBuyRate),
        sellRate: Number(pSellRate),
        amountPaid: Number(pPaid),
        purchaseDate: new Date(pDate).toISOString(),
      });
      if (success) {
        setPurchaseModalOpen(false);
        setPDealerId(''); setPFoodName(''); setPQty(''); setPBuyRate(''); setPSellRate(''); setPPaid('');
      } else {
        const err = useFeedStore.getState().error;
        alert(err || 'Failed to record purchase.');
      }
    } finally {
      inFlightActionsRef.current.delete('purchaseSubmit');
      setIsSubmittingPurchase(false);
    }
  };

  const handleMilkEntrySubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    setMilkSuccessMsg('');
    setMilkErrorMsg('');
    if (!autoShiftInfo.isWithinWindow) {
      setMilkErrorMsg('Milk entry is closed outside configured shift hours. Please wait for the next shift or update Shift Timings in Settings.');
      return;
    }
    if (!foundFarmer) { setMilkErrorMsg(t('dashboard', 'selectFarmer')); return; }

    const qty = Number(milkQty);
    const fat = Number(milkFat);
    const snf = Number(milkSnf);

    if (isNaN(qty) || qty <= 0) {
      setMilkErrorMsg(t('dashboard', 'invalidPositiveQty'));
      return;
    }
    if (isNaN(fat) || fat <= 0) {
      setMilkErrorMsg(t('dashboard', 'invalidPositiveFat') || 'FAT must be greater than 0');
      return;
    }

    if (liveCalc.isUnavailable || liveCalc.error || !liveCalc.result) {
      setMilkErrorMsg(liveCalc.error || 'No active Rate Chart found for this milk type and date. Please activate a rate chart first.');
      return;
    }

    // Local check against existing collections in memory before triggering API
    const todayStr = new Date().toISOString().split('T')[0];
    const shiftExists = collections.some(
      (c) => !c.isReversed && c.customerId === foundFarmer.id && c.shift === milkShift && (c.date === todayStr || !c.date)
    );

    if (shiftExists) {
      setMilkSuccessMsg('');
      setMilkErrorMsg(`Entry for ${milkShift} shift already exists on this date for ${foundFarmer.name}.`);
      return;
    }

    const payload = {
      customerCode: foundFarmer.code,
      customerName: foundFarmer.name,
      customerId: foundFarmer.id,
      milkType: foundFarmer.milkType,
      quantity: qty,
      fat: fat || 0,
      ...(isFatOnlyMode ? {} : { snf: snf || 0 }),
      shift: milkShift,
      date: todayStr,
      rate: liveRate,
      totalAmount: liveTotalPayout,
      calculationSnapshot: liveCalc.result
        ? {
            rateChartId: liveCalc.result.rateChartId,
            rateChartName: liveCalc.result.rateChartName,
            calculationMethod: liveCalc.result.method,
            appliedRate: liveCalc.result.rate,
            formulaDescription: liveCalc.result.details?.formulaDescription,
            calculationTimestamp: new Date().toISOString(),
          }
        : null,
    };

    enqueueCollectionEntry(payload);

    setMilkErrorMsg('');
    setMilkSuccessMsg(`Saved entry for ${foundFarmer.name} (₹${liveTotalPayout.toFixed(2)}) — syncing in background.`);
    setSelectedFarmerCode('');
    setFarmerCodeInput('');
    setMilkQty('');
    setMilkFat('');
    setMilkSnf('');
    setTimeout(() => farmerCodeInputRef.current?.focus(), 20);
  };

  const handleFeedSaleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightActionsRef.current.has('feedSaleSubmit')) return;
    const farmer = farmers.find(f => f.id === saleFarmerId);
    if (!farmer) { alert('Select a farmer'); return; }
    if (!salePurchaseId) { alert('Select a feed batch to sell from'); return; }
    inFlightActionsRef.current.add('feedSaleSubmit');
    setIsSubmittingFeedSale(true);
    try {
      const success = await recordSale({
        customerId: farmer.id,
        foodPurchaseId: salePurchaseId,
        quantity: Number(saleQty),
        amountPaid: saleCredit ? 0 : Number(salePaidAmount),
        isCashPayment: !saleCredit,
        saleDate: new Date().toISOString(),
      });
      if (success) {
        setSaleFarmerId(''); setSalePurchaseId(''); setSaleQty('1');
      }
    } finally {
      inFlightActionsRef.current.delete('feedSaleSubmit');
      setIsSubmittingFeedSale(false);
    }
  };

  const handleBillSettlement = async () => {
    if (inFlightActionsRef.current.has('billSettlement')) return;
    if (!targetBillingFarmer || billingCollections.length === 0) {
      alert('No collections to settle for this period.');
      return;
    }
    const deduction = Number(billingAdvanceDeduction) || 0;
    if (deduction < 0) {
      alert('Advance deduction cannot be negative.');
      return;
    }
    if (deduction > billingTotalGross) {
      alert(`Advance deduction (₹${deduction}) cannot exceed gross milk amount (₹${billingTotalGross.toFixed(2)}).`);
      return;
    }
    const pendingAdv = customerSummary?.summary?.totalPending || 0;
    if (deduction > pendingAdv) {
      alert(`Advance deduction (₹${deduction}) cannot exceed farmer's pending advance balance (₹${pendingAdv.toFixed(2)}).`);
      return;
    }

    inFlightActionsRef.current.add('billSettlement');
    try {
      const success = await createSettlement({
        customerId: targetBillingFarmer.id,
        startDate: billingStartDate,
        endDate: billingEndDate,
        totalAmount: billingTotalGross,
        netPayable: billingNetPayable,
        advanceDeductionAmount: deduction,
        litres: billingTotalQty,
        avgFat,
        avgSnf,
        milkEntryIds: billingCollections.map((c) => c.id),
        remarks: `Settlement for ${targetBillingFarmer.name} (${billingStartDate} to ${billingEndDate})`,
      });

      if (success) {
        alert(`Bill settled successfully for ₹${billingNetPayable}!`);
        setBillingFarmerId('');
        setBillingAdvanceDeduction('');
        fetchSettlements();
      } else {
        alert(billingError || 'Failed to settle bill');
      }
    } finally {
      inFlightActionsRef.current.delete('billSettlement');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightActionsRef.current.has('saveProfile')) return;
    setProfileFormError('');
    setProfileSuccessMsg('');

    if (!profOwnerName.trim() || !profMobile.trim() || !profDairyName.trim()) {
      setProfileFormError(t('settings', 'profileRequiredError'));
      return;
    }

    inFlightActionsRef.current.add('saveProfile');
    try {
      const ok = await updateProfile({
        ownerName: profOwnerName.trim(),
        mobile: profMobile.trim(),
        dairyName: profDairyName.trim(),
        village: profVillage.trim(),
        taluka: profTaluka.trim(),
        district: profDistrict.trim(),
        state: profState.trim(),
        collectionType: profCollectionType,
        milkType: profMilkType,
        collectionShift: profCollectionShift,
        morningShiftStart: profMorningShiftStart,
        morningShiftEnd: profMorningShiftEnd,
        eveningShiftStart: profEveningShiftStart,
        eveningShiftEnd: profEveningShiftEnd,
        paymentPeriod: profPaymentPeriod,
        gstin: profGstin.trim() || undefined,
      });

      if (ok) {
        setProfileSuccessMsg('Profile and dairy settings updated successfully!');
        fetchDashboard();
      } else {
        setProfileFormError(profileError || 'Failed to update profile.');
      }
    } finally {
      inFlightActionsRef.current.delete('saveProfile');
    }
  };

  const handleCreateAdvanceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightActionsRef.current.has('createAdvance')) return;
    if (!advCustomerId || !advAmount || Number(advAmount) <= 0) {
      alert('Please select a farmer and enter a valid positive amount.');
      return;
    }
    inFlightActionsRef.current.add('createAdvance');
    try {
      const success = await createAdvance({
        customerId: advCustomerId,
        amount: Number(advAmount),
        givenDate: advDate,
        notes: advNotes,
      });
      if (success) {
        setAdvanceModalOpen(false);
        setAdvCustomerId(''); setAdvAmount(''); setAdvNotes('');
        fetchFarmers();
      }
    } finally {
      inFlightActionsRef.current.delete('createAdvance');
    }
  };

  const handleRepaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightActionsRef.current.has('repayAdvance')) return;
    if (!selectedAdvance) return;
    const amountNum = Number(repayAmount);
    if (!amountNum || amountNum <= 0) {
      alert('Please enter a valid repayment amount.');
      return;
    }
    if (amountNum > selectedAdvance.pendingAmount) {
      alert(`Repayment amount cannot exceed pending balance of ₹${selectedAdvance.pendingAmount.toFixed(2)}`);
      return;
    }
    inFlightActionsRef.current.add('repayAdvance');
    try {
      const success = await addRepayment(selectedAdvance.id, {
        amount: amountNum,
        notes: repayNotes,
      });
      if (success) {
        setRepaymentModalOpen(false);
        setSelectedAdvance(null);
        setRepayAmount(''); setRepayNotes('');
        fetchFarmers();
      }
    } finally {
      inFlightActionsRef.current.delete('repayAdvance');
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#fafbfc] text-[#091e42] relative">

      {/* ── DESKTOP SIDEBAR ── */}
      <aside className="hidden lg:flex w-64 h-full bg-[#091e42] flex-col justify-between p-4 shrink-0 text-white shadow-xl z-20">
        <div className="space-y-6">
          {/* Brand */}
          <div className="flex items-center gap-2.5 font-display text-lg font-bold px-2 py-2">
            <img
              src="/dairyflow-logo.png"
              alt="DairyFlow logo"
              className="w-8 h-8 rounded-lg shadow-md object-cover"
            />
            <span>Dairy<span className="text-blue-300">Flow</span></span>
          </div>

          {/* Dairy info */}
          <div className="bg-[#172b4d] rounded-xl p-3 border border-blue-900/30">
            <span className="text-[10px] text-blue-300 font-bold block uppercase tracking-wider">{t('dashboard', 'activeDairyHub')}</span>
            <span className="text-sm font-bold block mt-0.5">{user?.dairyName || '—'}</span>
            <span className="text-xs text-blue-200 block">{user?.village || '—'}, {user?.district || '—'}</span>
          </div>

          {/* Nav */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = dbTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setDbTab(item.id as any)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold tracking-wide transition cursor-pointer ${isActive ? 'bg-[#0052cc] text-white shadow-md' : 'text-blue-100 hover:text-white hover:bg-[#172b4d]'
                    }`}
                >
                  <Icon className="w-4 h-4" /> {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer */}
        <div className="space-y-2 pt-4 border-t border-[#172b4d]">
          <button onClick={() => setView('landing')} className="w-full flex items-center gap-3 px-3 py-2 text-xs text-blue-200 hover:text-white rounded-lg transition cursor-pointer">
            <Home className="w-4 h-4" /> {t('dashboard', 'landingView')}
          </button>
          <button onClick={() => { logout(); setView('landing'); }} className="w-full flex items-center gap-3 px-3 py-2 text-xs text-red-300 hover:text-red-100 hover:bg-red-950/20 rounded-lg transition cursor-pointer">
            <LogOut className="w-4 h-4" /> {t('dashboard', 'logOut')}
          </button>
        </div>
      </aside>

      {/* ── RIGHT MAIN COLUMN (HEADER + DEDICATED SCROLLABLE CONTENT) ── */}
      <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden">

        {/* TOP FIXED HEADER */}
        <header className="shrink-0 bg-[#fafbfc] border-b border-gray-200 px-4 sm:px-6 lg:px-8 py-3.5 sm:py-4 z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <img
              src="/dairyflow-logo.png"
              alt="DairyFlow logo"
              className="lg:hidden w-9 h-9 rounded-xl shadow-sm object-cover shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-lg sm:text-2xl font-bold font-display text-[#091e42] truncate">
                {dbTab === 'overview' && t('dashboard', 'navOverview')}
                {dbTab === 'milk' && t('dashboard', 'navMilkRegistry')}
                {dbTab === 'rates' && (t('dashboard', 'navRates') || 'Rate Charts')}
                {dbTab === 'farmers' && t('dashboard', 'navFarmers')}
                {dbTab === 'feed' && t('dashboard', 'navFeeds')}
                {dbTab === 'advances' && t('dashboard', 'navAdvances')}
                {dbTab === 'billing' && t('dashboard', 'navBilling')}
                {dbTab === 'assistant' && t('settings', 'navAssistant')}
                {dbTab === 'smsFailures' && 'SMS Failures'}
                {dbTab === 'settings' && t('dashboard', 'navSettings')}
              </h1>
              <p className="text-xs text-gray-600 mt-0.5 truncate">
                {t('dashboard', 'loggedInAs')} <span className="font-semibold text-[#0052cc]">{user?.ownerName}</span> ({user?.mobile})
              </p>
            </div>
          </div>
          <div className="shrink-0 flex items-center">
            <LanguageSelector variant="light" />
          </div>
        </header>

        {/* DEDICATED SCROLLABLE CONTENT CONTAINER */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 pb-24">

        {fetchError && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3 text-red-700">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-bold text-sm">Failed to retrieve data from server</h4>
              <p className="text-xs mt-1">{fetchError}</p>
              {fetchError.includes('token') || fetchError.includes('401') ? (
                <button onClick={() => { logout(); setView('landing'); }} className="mt-2 text-xs font-bold bg-red-100 px-3 py-1.5 rounded hover:bg-red-200 transition">
                  Click here to Log Out and Log In again
                </button>
              ) : null}
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            1. OVERVIEW PANEL
        ══════════════════════════════════════════════════════════════ */}
        {dbTab === 'overview' && (
          <div className="space-y-8">

            {/* Metrics Grid — sourced from GET /admin/dashboard */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">

              <div className="light-panel p-5 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-xs text-gray-500 block font-semibold uppercase tracking-wider">{t('dashboard', 'litersToday')}</span>
                  <span className="text-2xl font-black text-[#091e42] mt-1 block">{todayLiters.toFixed(1)} L</span>
                  <span className="text-[10px] text-gray-400">{t('dashboard', 'liveFromDb')}</span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-[#deebff] flex items-center justify-center text-[#0052cc]">
                  <Milk className="w-5 h-5" />
                </div>
              </div>

              <div className="light-panel p-5 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-xs text-gray-500 block font-semibold uppercase tracking-wider">{t('dashboard', 'intakeValue')}</span>
                  <span className="text-2xl font-black text-[#091e42] mt-1 block">₹{todayValue.toFixed(2)}</span>
                  <span className="text-[10px] text-gray-400">{t('dashboard', 'liveFromDb')}</span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-green-50 flex items-center justify-center text-green-600">
                  <DollarSign className="w-5 h-5" />
                </div>
              </div>

              <div className="light-panel p-5 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-xs text-gray-500 block font-semibold uppercase tracking-wider">{t('dashboard', 'activeFarmers')}</span>
                  <span className="text-2xl font-black text-[#091e42] mt-1 block">{totalCustomers}</span>
                  <span className="text-[10px] text-gray-400">{t('dashboard', 'liveFromDb')}</span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-purple-50 flex items-center justify-center text-purple-600">
                  <Users className="w-5 h-5" />
                </div>
              </div>

              <div className="light-panel p-5 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-xs text-gray-500 block font-semibold uppercase tracking-wider">{t('dashboard', 'todaysMilkCollections')}</span>
                  <span className="text-2xl font-black text-[#091e42] mt-1 block">{todayCollections.length}</span>
                  <span className="text-[10px] text-gray-400">{t('dashboard', 'liveFromDb')}</span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-orange-50 flex items-center justify-center text-orange-600">
                  <Milk className="w-5 h-5" />
                </div>
              </div>

            </div>

            {/* Today's Collections + Stock status */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

              <div className="lg:col-span-8 light-panel rounded-xl p-6">
                <h3 className="text-sm font-bold text-[#091e42] uppercase tracking-wider mb-4 border-b pb-2">
                  {t('dashboard', 'todaysMilkCollections')} ({todayCollections.length})
                </h3>

                {milkStatus === 'loading' && todayCollections.length === 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-gray-200 text-gray-500 font-semibold uppercase text-[10px]">
                          <th className="py-2.5">{t('dashboard', 'code')}</th>
                          <th className="py-2.5">{t('dashboard', 'name')}</th>
                          <th className="py-2.5">{t('dashboard', 'shift')}</th>
                          <th className="py-2.5">{t('dashboard', 'qtyL')}</th>
                          <th className="py-2.5">{t('dashboard', 'fatSnf')}</th>
                          <th className="py-2.5 text-right">{t('dashboard', 'rate')}</th>
                          <th className="py-2.5 text-right">{t('dashboard', 'total')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200 text-gray-700">
                        <TableSkeleton rows={4} cols={7} />
                      </tbody>
                    </table>
                  </div>
                ) : todayCollections.length === 0 ? (
                  <div className="text-center py-12 text-xs text-gray-400 bg-[#fafbfc] rounded-lg border border-dashed border-gray-300">
                    {t('dashboard', 'noCollectionsToday')}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-gray-200 text-gray-500 font-semibold uppercase text-[10px]">
                          <th className="py-2.5">{t('dashboard', 'code')}</th>
                          <th className="py-2.5">{t('dashboard', 'name')}</th>
                          <th className="py-2.5">{t('dashboard', 'shift')}</th>
                          <th className="py-2.5">{t('dashboard', 'qtyL')}</th>
                          <th className="py-2.5">{t('dashboard', 'fatSnf')}</th>
                          <th className="py-2.5 text-right">{t('dashboard', 'rate')}</th>
                          <th className="py-2.5 text-right">{t('dashboard', 'total')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200 text-gray-700">
                        {paginateItems(todayCollections, overviewMilkPage, overviewMilkPageSize).map((c) => (
                          <tr key={c.id} className={`hover:bg-gray-50 transition-colors ${c.isReversed ? 'bg-red-50/40 text-gray-400 opacity-60' : ''}`}>
                            <td className="py-2.5 font-bold text-[#0052cc]">{c.customerCode}</td>
                            <td className="py-2.5 font-semibold text-[#091e42]">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className={c.isReversed ? 'line-through text-gray-400' : ''}>{c.customerName}</span>
                                {c.isReversed && (
                                  <span className="px-1.5 py-0.5 bg-red-100 text-red-700 text-[9px] font-black rounded uppercase">
                                    Reversed
                                  </span>
                                )}
                                {c.isCorrected && !c.isReversed && (
                                  <span className="px-1.5 py-0.5 bg-amber-100 text-amber-700 text-[9px] font-black rounded uppercase">
                                    Corrected
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5">
                              <span className={`px-2.5 py-0.5 rounded text-[10px] font-bold ${c.shift === 'MORNING' ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700'}`}>
                                {c.shift === 'MORNING' ? t('dashboard', 'morning') : t('dashboard', 'evening')}
                              </span>
                            </td>
                            <td className="py-2.5 font-mono">{c.quantity}</td>
                            <td className="py-2.5 font-mono text-gray-500">{c.fat}% / {c.snf}%</td>
                            <td className="py-2.5 text-right font-mono font-medium">₹{c.rate.toFixed(2)}</td>
                            <td className="py-2.5 text-right font-mono font-bold text-[#091e42]">
                              <span className={c.isReversed ? 'line-through text-red-700/60' : ''}>
                                ₹{c.totalAmount.toFixed(2)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <PaginationControls
                      page={overviewMilkPage}
                      totalItems={todayCollections.length}
                      pageSize={overviewMilkPageSize}
                      onPageChange={setOverviewMilkPage}
                      onPageSizeChange={(size) => {
                        setOverviewMilkPageSize(size);
                        setOverviewMilkPage(1);
                      }}
                      itemLabel="entries"
                    />
                  </div>
                )}
              </div>

              {/* Stock sidebar */}
              <div className="lg:col-span-4 space-y-6">
                <div className="light-panel rounded-xl p-6">
                  <h3 className="text-sm font-bold text-[#091e42] uppercase tracking-wider mb-4 border-b pb-2">
                    {t('dashboard', 'cattleFeedStock')}
                  </h3>
                  {purchases.length === 0 ? (
                    <div className="text-xs text-gray-400 text-center py-4 bg-[#fafbfc] rounded border">
                      {t('dashboard', 'noStockRecorded')}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {purchases.map(p => (
                        <div key={p.id}>
                          <div className="flex justify-between text-xs font-semibold mb-1 text-gray-700">
                            <span>{p.foodName}</span>
                            <span className="text-[#0052cc]">{p.remainingQuantity} remaining</span>
                          </div>
                          <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#0052cc] transition-all"
                              style={{ width: `${Math.min(100, (p.remainingQuantity / p.quantity) * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            2. MILK ENTRY PANEL
        ══════════════════════════════════════════════════════════════ */}
        {dbTab === 'milk' && (
          <div className="space-y-6">
            {/* TOP ROW: Left = Milk Entry Form | Right = Live Entry Preview */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">

              {/* LEFT SECTION: Add Collection Form */}
              <div className="lg:col-span-6 light-panel rounded-xl p-6 flex flex-col">
                <h3 className="text-base font-extrabold text-[#091e42] uppercase tracking-wider mb-5 border-b pb-3">
                  {t('dashboard', 'recordDeliveryEntry')}
                </h3>

                {milkSuccessMsg && (
                  <div className="p-3.5 bg-green-50 border border-green-200 text-green-700 text-sm rounded-lg font-medium mb-4 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 shrink-0" /> {milkSuccessMsg}
                    </div>
                    <button onClick={() => setMilkSuccessMsg('')} className="text-green-700 font-bold hover:text-green-900 cursor-pointer">×</button>
                  </div>
                )}
                {milkErrorMsg && (
                  <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg font-medium mb-4 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" /> {milkErrorMsg}
                    </div>
                    <button onClick={() => setMilkErrorMsg('')} className="text-red-700 font-bold hover:text-red-900 cursor-pointer">×</button>
                  </div>
                )}

                <form onSubmit={handleMilkEntrySubmit} className="space-y-5 flex-1 flex flex-col justify-between">
                  <div className="space-y-5">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-sm font-semibold text-gray-700">{t('dashboard', 'shift')}</label>
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0052cc] bg-blue-50 px-2.5 py-1 rounded-full border border-blue-100">
                          <Lock className="w-3 h-3" />
                          Auto ({formatTime12h(autoShiftInfo.windowStart)} – {formatTime12h(autoShiftInfo.windowEnd)})
                        </span>
                      </div>
                      <div className="flex gap-3 mt-1" title="Shift is automatically selected based on configured shift timings and cannot be changed manually">
                        {(configuredCollectionShift === 'BOTH' || configuredCollectionShift === 'MORNING') && (
                          <button
                            type="button"
                            disabled
                            aria-disabled="true"
                            className={`flex-1 py-3 rounded-lg text-sm font-bold transition flex items-center justify-center gap-2 cursor-not-allowed ${milkShift === 'MORNING' ? 'bg-[#091e42] text-white opacity-95' : 'bg-gray-100 text-gray-400 opacity-60'}`}
                          >
                            {milkShift === 'MORNING' && <Lock className="w-3.5 h-3.5" />}
                            {t('dashboard', 'morning')}
                          </button>
                        )}
                        {(configuredCollectionShift === 'BOTH' || configuredCollectionShift === 'EVENING') && (
                          <button
                            type="button"
                            disabled
                            aria-disabled="true"
                            className={`flex-1 py-3 rounded-lg text-sm font-bold transition flex items-center justify-center gap-2 cursor-not-allowed ${milkShift === 'EVENING' ? 'bg-[#091e42] text-white opacity-95' : 'bg-gray-100 text-gray-400 opacity-60'}`}
                          >
                            {milkShift === 'EVENING' && <Lock className="w-3.5 h-3.5" />}
                            {t('dashboard', 'evening')}
                          </button>
                        )}
                      </div>
                      {!autoShiftInfo.isWithinWindow && (
                        <div className="mt-2.5 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-semibold flex items-center gap-2">
                          <Lock className="w-4 h-4 shrink-0" />
                          <span>
                            Current time is outside configured shift hours — milk entry is closed. Adjust Shift Timings in Settings if needed.
                          </span>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm font-semibold text-gray-700 mb-1.5">{t('dashboard', 'farmerLabel')} (Enter Code &amp; Press Enter)</label>
                      <div className="flex gap-2 items-stretch">
                        <input
                          ref={farmerCodeInputRef}
                          type="text"
                          inputMode="numeric"
                          disabled={!autoShiftInfo.isWithinWindow}
                          value={farmerCodeInput}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setFarmerCodeInput(raw);
                            setMilkErrorMsg('');
                            const trimmed = raw.trim();
                            if (!trimmed) {
                              setSelectedFarmerCode('');
                              return;
                            }
                            const exactMatch = activeFarmersByCode.get(trimmed);
                            setSelectedFarmerCode(exactMatch ? String(exactMatch.code) : '');
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const trimmed = farmerCodeInput.trim();
                              if (!trimmed) return;
                              const exactMatch = activeFarmersByCode.get(trimmed);
                              let targetFarmer = exactMatch;
                              if (!targetFarmer) {
                                const prefixMatches: (typeof farmers)[number][] = [];
                                activeFarmersByCode.forEach((f, codeKey) => {
                                  if (codeKey.startsWith(trimmed)) prefixMatches.push(f);
                                });
                                if (prefixMatches.length === 1) {
                                  targetFarmer = prefixMatches[0];
                                }
                              }
                              if (targetFarmer) {
                                setSelectedFarmerCode(String(targetFarmer.code));
                                setFarmerCodeInput(String(targetFarmer.code));
                                setMilkErrorMsg('');
                                milkQtyInputRef.current?.focus();
                              } else {
                                setMilkErrorMsg(`No active farmer found with code "${trimmed}".`);
                              }
                              return;
                            }
                            handleMilkArrowNav(e, { right: milkQtyInputRef, down: milkQtyInputRef });
                          }}
                          placeholder="Code"
                          className="w-32 shrink-0 light-input rounded-lg text-lg py-3 px-3 text-center font-mono font-bold"
                        />
                        <SearchableSelect
                          options={farmerOptionsForMilkEntry}
                          value={selectedFarmerCode}
                          size="md"
                          disabled={!autoShiftInfo.isWithinWindow}
                          onChange={(val) => {
                            setSelectedFarmerCode(val);
                            setFarmerCodeInput(val);
                            setMilkErrorMsg('');
                            if (val) {
                              setTimeout(() => milkQtyInputRef.current?.focus(), 30);
                            }
                          }}
                          placeholder={t('dashboard', 'selectFarmer')}
                          required
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-4">
                      <div>
                        <label className="block text-sm font-semibold text-gray-700">{t('dashboard', 'qtyLabel')}</label>
                        <input
                          ref={milkQtyInputRef}
                          type="text"
                          inputMode="decimal"
                          aria-label={t('dashboard', 'qtyLabel')}
                          disabled={!autoShiftInfo.isWithinWindow}
                          value={milkQty}
                          onChange={(e) => {
                            const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                            const parts = cleaned.split('.');
                            setMilkQty(parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              milkFatInputRef.current?.focus();
                              return;
                            }
                            handleMilkArrowNav(e, {
                              left: farmerCodeInputRef,
                              up: farmerCodeInputRef,
                              right: milkFatInputRef,
                              down: milkFatInputRef,
                            });
                          }}
                          placeholder="0.0"
                          className="mt-1.5 w-full light-input rounded-lg text-lg py-3 px-3 text-center font-mono font-semibold tabular-nums"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-semibold text-gray-700">{t('dashboard', 'fatLabel')}</label>
                        <input
                          ref={milkFatInputRef}
                          type="text"
                          inputMode="decimal"
                          aria-label={t('dashboard', 'fatLabel')}
                          disabled={!autoShiftInfo.isWithinWindow}
                          value={milkFat}
                          onChange={(e) => setMilkFat(formatAutoDecimal(e.target.value, milkFat))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              if (isFatOnlyMode) {
                                milkSaveBtnRef.current?.focus();
                              } else {
                                milkSnfInputRef.current?.focus();
                              }
                              return;
                            }
                            handleMilkArrowNav(e, {
                              left: milkQtyInputRef,
                              up: farmerCodeInputRef,
                              right: isFatOnlyMode ? milkSaveBtnRef : milkSnfInputRef,
                              down: isFatOnlyMode ? milkSaveBtnRef : milkSnfInputRef,
                            });
                          }}
                          placeholder="0.0"
                          className="mt-1.5 w-full light-input rounded-lg text-lg py-3 px-3 text-center font-mono font-semibold tabular-nums"
                          required
                        />
                      </div>
                      {!isFatOnlyMode && (
                        <div>
                          <label className="block text-sm font-semibold text-gray-700">{t('dashboard', 'snfLabel')}</label>
                          <input
                            ref={milkSnfInputRef}
                            type="text"
                            inputMode="decimal"
                            aria-label={t('dashboard', 'snfLabel')}
                            disabled={!autoShiftInfo.isWithinWindow}
                            value={milkSnf}
                            onChange={(e) => setMilkSnf(formatAutoDecimal(e.target.value, milkSnf))}
                            onKeyDown={(e) => {
                              handleMilkArrowNav(e, {
                                left: milkFatInputRef,
                                up: farmerCodeInputRef,
                                right: milkSaveBtnRef,
                                down: milkSaveBtnRef,
                              });
                            }}
                            placeholder="0.0"
                            className="mt-1.5 w-full light-input rounded-lg text-lg py-3 px-3 text-center font-mono font-semibold tabular-nums"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      ref={milkSaveBtnRef}
                      type="submit"
                      onKeyDown={(e) => {
                        handleMilkArrowNav(e, {
                          left: isFatOnlyMode ? milkFatInputRef : milkSnfInputRef,
                          up: isFatOnlyMode ? milkFatInputRef : milkSnfInputRef,
                        });
                      }}
                      disabled={!autoShiftInfo.isWithinWindow || liveCalc.isLoading || liveCalc.isUnavailable || liveRate <= 0}
                      className="w-full bg-[#0052cc] hover:bg-[#0747a6] disabled:bg-gray-300 disabled:text-gray-500 disabled:cursor-not-allowed text-white font-bold text-base py-3.5 rounded-lg transition shadow-md cursor-pointer flex items-center justify-center gap-2"
                    >
                      {!autoShiftInfo.isWithinWindow
                        ? 'Outside Shift Hours (Entry Closed)'
                        : t('dashboard', 'saveMilkCollection')}
                    </button>
                  </div>
                </form>
              </div>

              {/* RIGHT SECTION: Live Entry Preview (Before Saving) */}
              <div className="lg:col-span-6 light-panel rounded-xl p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-5 border-b pb-3">
                    <h3 className="text-base font-extrabold text-[#091e42] uppercase tracking-wider flex items-center gap-2">
                      <Calculator className="w-5 h-5 text-[#0052cc]" />
                      Entry Preview
                    </h3>
                    <div className="flex items-center gap-2">
                      <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${milkShift === 'MORNING' ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700'}`}>
                        {milkShift === 'MORNING' ? t('dashboard', 'morning') : t('dashboard', 'evening')}
                      </span>
                      {foundFarmer && (
                        <span className="px-3 py-1 rounded-full text-xs font-bold uppercase bg-gray-100 text-[#091e42] border border-gray-200">
                          {foundFarmer.milkType}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Farmer Identity Card */}
                  {foundFarmer ? (
                    <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 flex items-center justify-between mb-5">
                      <div>
                        <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Selected Farmer</p>
                        <p className="text-lg font-extrabold text-[#091e42] mt-0.5">
                          <span className="text-[#0052cc] font-mono mr-2">#{foundFarmer.code}</span>
                          {foundFarmer.name}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Milk Type</p>
                        <p className="text-sm font-bold text-[#091e42] mt-0.5">{foundFarmer.milkType} MILK</p>
                      </div>
                    </div>
                  ) : (
                    <div className="p-5 bg-gray-50/70 rounded-xl border border-dashed border-gray-300 text-center text-sm text-gray-500 mb-5">
                      Enter a farmer code or select a farmer on the left to preview live rate &amp; payout before saving.
                    </div>
                  )}

                  {/* Duplicate Shift Entry Warning */}
                  {foundFarmer && collections.some(
                    (c) => !c.isReversed && c.customerId === foundFarmer.id && c.shift === milkShift && (c.date === todayDateStr || !c.date)
                  ) && (
                    <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-lg font-medium mb-5 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                      <span>
                        An entry for <strong>{milkShift}</strong> shift already exists today for <strong>{foundFarmer.name}</strong>.
                      </span>
                    </div>
                  )}

                  {/* Live Measurements Grid */}
                  <div className="grid grid-cols-3 gap-4 mb-5">
                    <div className="bg-blue-50/60 border border-blue-200/80 rounded-xl p-4 text-center">
                      <p className="text-xs font-bold text-gray-600 uppercase tracking-wider">Qty (L)</p>
                      <p className="text-2xl font-black text-[#091e42] font-mono tabular-nums mt-1">
                        {milkQty ? Number(milkQty).toFixed(1) : '0.0'}
                      </p>
                    </div>
                    <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-4 text-center">
                      <p className="text-xs font-bold text-gray-600 uppercase tracking-wider">FAT %</p>
                      <p className="text-2xl font-black text-amber-700 font-mono tabular-nums mt-1">
                        {milkFat || '0.0'}%
                      </p>
                    </div>
                    {!isFatOnlyMode && (
                      <div className="bg-purple-50/60 border border-purple-200/80 rounded-xl p-4 text-center">
                        <p className="text-xs font-bold text-gray-600 uppercase tracking-wider">SNF %</p>
                        <p className="text-2xl font-black text-purple-700 font-mono tabular-nums mt-1">
                          {milkSnf || '0.0'}%
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Live Rate & Total Payout Box */}
                <div className="bg-[#deebff] border border-blue-200 rounded-xl p-5">
                  <div className="flex items-center justify-between text-xs font-bold text-gray-600 uppercase tracking-wider mb-2.5">
                    <span>Rate / Litre</span>
                    {!foundFarmer ? (
                      <span className="text-gray-500">Waiting for Farmer</span>
                    ) : liveCalc.isLoading ? (
                      <span className="text-[#0052cc] animate-pulse">Calculating...</span>
                    ) : liveCalc.isUnavailable ? (
                      <span className="text-red-600">No Active Chart</span>
                    ) : (
                      <span className="text-[#0052cc]">{liveCalc.chartName} ({liveCalc.method})</span>
                    )}
                  </div>

                  <div className="flex items-baseline justify-between">
                    <div>
                      <span className="text-4xl font-black text-[#0052cc] font-mono tabular-nums">
                        ₹{liveRate.toFixed(2)}
                      </span>
                      <span className="text-sm text-gray-600 font-semibold ml-1">/ L</span>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold text-gray-600 uppercase tracking-wider">Total Payout ({milkQty || 0} L)</p>
                      <p className="text-3xl font-black text-[#091e42] font-mono tabular-nums mt-0.5">
                        ₹{liveTotalPayout.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                    </div>
                  </div>

                  {liveCalc.formulaDescription && (
                    <p className="text-xs text-blue-800 font-mono mt-3 pt-2.5 border-t border-blue-200/80">
                      {liveCalc.formulaDescription}
                    </p>
                  )}
                </div>
              </div>

            </div>

            {/* BOTTOM SECTION: Today's Particular Shift Entries */}
            <div className="light-panel rounded-xl p-6">
              <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-3 mb-4 pb-3 border-b">
                <div className="flex items-center gap-3 flex-wrap">
                  <h3 className="text-base font-extrabold text-[#091e42] uppercase tracking-wider">
                    {milkShiftFilter === 'CURRENT'
                      ? `Today's ${milkShift === 'MORNING' ? 'Morning' : 'Evening'} Shift Entries`
                      : t('dashboard', 'todaysMilkLog')}
                  </h3>
                  <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${milkShift === 'MORNING' ? 'bg-orange-100 text-orange-700' : 'bg-blue-100 text-blue-700'}`}>
                    {milkShift === 'MORNING' ? t('dashboard', 'morning') : t('dashboard', 'evening')}
                  </span>
                  {pendingQueue.length > 0 && (
                    <span className={`px-3 py-1 rounded-full text-xs font-bold border ${
                      pendingQueue.some((q) => q.status === 'FAILED')
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200 animate-pulse'
                    }`}>
                      {pendingQueue.some((q) => q.status === 'FAILED')
                        ? `${pendingQueue.filter((q) => q.status === 'FAILED').length} Sync Failed`
                        : `Syncing ${pendingQueue.length} ${pendingQueue.length === 1 ? 'entry' : 'entries'}...`}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {configuredCollectionShift === 'BOTH' && (
                    <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5">
                      <button
                        type="button"
                        onClick={() => setMilkShiftFilter('CURRENT')}
                        className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition cursor-pointer ${
                          milkShiftFilter === 'CURRENT'
                            ? 'bg-[#091e42] text-white shadow-xs'
                            : 'text-gray-600 hover:text-[#091e42]'
                        }`}
                      >
                        {milkShift === 'MORNING' ? 'Morning Shift' : 'Evening Shift'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMilkShiftFilter('ALL')}
                        className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition cursor-pointer ${
                          milkShiftFilter === 'ALL'
                            ? 'bg-[#091e42] text-white shadow-xs'
                            : 'text-gray-600 hover:text-[#091e42]'
                        }`}
                      >
                        All Shifts
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5">
                    <label className="text-[10px] text-gray-500 font-bold uppercase">From</label>
                    <input 
                      type="date" 
                      value={milkStartDate} 
                      onChange={(e) => setMilkStartDate(e.target.value)}
                      className="light-input text-xs py-1 px-2 rounded w-32"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <label className="text-[10px] text-gray-500 font-bold uppercase">To</label>
                    <input 
                      type="date" 
                      value={milkEndDate} 
                      onChange={(e) => setMilkEndDate(e.target.value)}
                      className="light-input text-xs py-1 px-2 rounded w-32"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setBulkImportOpen(true)}
                    className="px-2.5 py-1.5 bg-[#deebff] hover:bg-[#b3d4ff] text-[#0052cc] text-xs font-bold rounded-lg transition flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" /> Bulk CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => exportMilkCollectionsCsv(displayCollections, `milk_collections_${milkStartDate}_to_${milkEndDate}.csv`)}
                    disabled={displayCollections.length === 0}
                    className="px-2.5 py-1.5 bg-gray-100 hover:bg-gray-200 disabled:opacity-50 text-gray-700 text-xs font-bold rounded-lg border border-gray-300 transition flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Export
                  </button>
                </div>
              </div>
              
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-5">
                <div className="bg-slate-50/80 border border-slate-200 px-4 py-4 rounded-xl flex items-center justify-between">
                  <div>
                    <p className="text-xs text-gray-500 font-bold uppercase tracking-wider">Entries</p>
                    <p className="text-2xl font-black text-[#091e42] tabular-nums mt-0.5">{activeDisplayCollections.length}</p>
                  </div>
                  <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600">
                    <Users className="w-5 h-5" />
                  </div>
                </div>
                <div className="bg-blue-50/70 border border-blue-200/80 px-4 py-4 rounded-xl flex items-center justify-between">
                  <div>
                    <p className="text-xs text-blue-700/80 font-bold uppercase tracking-wider">Total Litres</p>
                    <p className="text-2xl font-black text-blue-700 tabular-nums mt-0.5">{milkTotalLitres.toFixed(1)} L</p>
                  </div>
                  <div className="w-10 h-10 rounded-lg bg-white border border-blue-200 flex items-center justify-center text-blue-600">
                    <Milk className="w-5 h-5" />
                  </div>
                </div>
                <div className="bg-amber-50/70 border border-amber-200/80 px-4 py-4 rounded-xl flex items-center justify-between">
                  <div>
                    <p className="text-xs text-amber-800/80 font-bold uppercase tracking-wider">Avg FAT / SNF</p>
                    <p className="text-2xl font-black text-amber-700 tabular-nums mt-0.5">{milkAvgFat}% / {milkAvgSnf}%</p>
                  </div>
                  <div className="w-10 h-10 rounded-lg bg-white border border-amber-200 flex items-center justify-center text-amber-600">
                    <Calculator className="w-5 h-5" />
                  </div>
                </div>
                <div className="bg-emerald-50/70 border border-emerald-200/80 px-4 py-4 rounded-xl flex items-center justify-between">
                  <div>
                    <p className="text-xs text-emerald-800/80 font-bold uppercase tracking-wider">Total Valuation</p>
                    <p className="text-2xl font-black text-emerald-700 tabular-nums mt-0.5">
                      ₹{milkTotalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-lg bg-white border border-emerald-200 flex items-center justify-center text-emerald-600">
                    <Coins className="w-5 h-5" />
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-gray-300 overflow-hidden bg-white shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] text-left text-sm border-collapse [&_th]:border-r [&_th]:border-gray-200 [&_th:last-child]:border-r-0 [&_td]:border-r [&_td]:border-gray-200 [&_td:last-child]:border-r-0">
                    <thead>
                      <tr className="bg-slate-100/90 border-b border-gray-300 text-gray-600 font-bold uppercase text-xs tracking-wider">
                        <th className="py-3.5 px-4 w-12 text-center">#</th>
                        <th className="py-3.5 px-4 w-24">{t('dashboard', 'code')}</th>
                        <th className="py-3.5 px-4 min-w-[180px]">{t('dashboard', 'name')}</th>
                        <th className="py-3.5 px-4 w-28 text-center">{t('dashboard', 'milkLabel')}</th>
                        <th className="py-3.5 px-4 w-28 text-center">{t('dashboard', 'shift')}</th>
                        <th className="py-3.5 px-4 w-28 text-right">{t('dashboard', 'qtyL')}</th>
                        <th className="py-3.5 px-4 w-24 text-right">{t('dashboard', 'fatLabel')}</th>
                        <th className="py-3.5 px-4 w-24 text-right">{t('dashboard', 'snfLabel')}</th>
                        <th className="py-3.5 px-4 w-28 text-right">{t('dashboard', 'rate')}</th>
                        <th className="py-3.5 px-4 w-36 text-right">{t('dashboard', 'total')}</th>
                        <th className="py-3.5 px-4 w-24 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200 text-gray-700">
                      {milkStatus === 'loading' && displayCollections.length === 0 ? (
                        <TableSkeleton rows={5} cols={11} />
                      ) : displayCollections.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="py-12 text-center text-gray-400 text-sm">
                            {milkShiftFilter === 'CURRENT'
                              ? `No entries recorded yet for ${milkShift === 'MORNING' ? 'Morning' : 'Evening'} shift.`
                              : t('dashboard', 'noEntriesToday')}
                          </td>
                        </tr>
                      ) : paginateItems(displayCollections, milkPage, milkPageSize).map((c, idx) => (
                        <tr key={c.id} className={`even:bg-slate-50/50 hover:bg-blue-50/40 transition-colors ${c.isReversed ? 'bg-red-50/40 text-gray-400 opacity-60' : ''}`}>
                          <td className="py-3.5 px-4 text-center text-xs font-mono text-gray-400 tabular-nums">
                            {(milkPage - 1) * milkPageSize + idx + 1}
                          </td>
                          <td className="py-3.5 px-4">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-blue-50 text-[#0052cc] border border-blue-200/70 font-mono font-bold text-xs">
                              #{c.customerCode}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-semibold text-[#091e42] text-sm">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={c.isReversed ? 'line-through text-gray-400' : ''}>{c.customerName}</span>
                              {c.syncStatus === 'QUEUED' || c.syncStatus === 'SYNCING' ? (
                                <span className="px-2 py-0.5 bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold rounded uppercase">
                                  {c.syncStatus === 'SYNCING' ? 'Syncing...' : 'Queued'}
                                </span>
                              ) : c.syncStatus === 'FAILED' ? (
                                <span
                                  title={c.syncError || 'Sync failed'}
                                  className="px-2 py-0.5 bg-red-100 text-red-700 border border-red-200 text-[10px] font-bold rounded uppercase"
                                >
                                  Sync Failed
                                </span>
                              ) : null}
                              {c.isReversed && (
                                <span className="px-2 py-0.5 bg-red-100 text-red-700 text-[10px] font-black rounded uppercase">
                                  Reversed
                                </span>
                              )}
                              {c.isCorrected && !c.isReversed && (
                                <span className="px-2 py-0.5 bg-amber-100 text-amber-700 text-[10px] font-black rounded uppercase">
                                  Corrected
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span className={`inline-block px-2.5 py-0.5 rounded-md text-xs font-bold uppercase border ${
                              c.milkType === 'BUFFALO'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200/70'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}>
                              {c.milkType}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span className={`inline-block px-2.5 py-0.5 rounded-md text-xs font-bold border ${
                              c.shift === 'MORNING'
                                ? 'bg-orange-50 text-orange-700 border-orange-200/70'
                                : 'bg-blue-50 text-blue-700 border-blue-200/70'
                            }`}>
                              {c.shift === 'MORNING' ? t('dashboard', 'morning') : t('dashboard', 'evening')}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-semibold text-[#091e42] tabular-nums">
                            {Number(c.quantity || 0).toFixed(1)} L
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-amber-700 font-semibold tabular-nums">
                            {Number(c.fat || 0).toFixed(1)}%
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-purple-700 font-semibold tabular-nums">
                            {Number(c.snf || 0).toFixed(1)}%
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-medium text-gray-700 tabular-nums">
                            ₹{Number(c.rate || 0).toFixed(2)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-[#091e42] tabular-nums">
                            <span className={c.isReversed ? 'line-through text-red-700/60' : ''}>
                              ₹{Number(c.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            {c.syncStatus === 'FAILED' && c.localId ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => retryQueuedEntry(c.localId!)}
                                  className="px-2 py-1 text-[11px] font-bold bg-blue-50 hover:bg-blue-100 text-[#0052cc] border border-blue-200 rounded cursor-pointer"
                                >
                                  Retry
                                </button>
                                <button
                                  type="button"
                                  onClick={() => dismissFailedEntry(c.localId!)}
                                  className="px-2 py-1 text-[11px] font-bold bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded cursor-pointer"
                                >
                                  Dismiss
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  onClick={() => setSnapshotEntry(c)}
                                  title="View Calculation Snapshot"
                                  disabled={Boolean(c.localId)}
                                  className="p-1.5 text-gray-500 hover:text-[#0052cc] hover:bg-blue-50 disabled:opacity-30 rounded-md border border-transparent hover:border-blue-200 transition cursor-pointer"
                                >
                                  <FileText className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => openMilkReceipt(c)}
                                  title="Print Milk Slip"
                                  disabled={c.isReversed || Boolean(c.localId)}
                                  className="p-1.5 text-gray-500 hover:text-[#0052cc] hover:bg-blue-50 disabled:opacity-30 rounded-md border border-transparent hover:border-blue-200 transition cursor-pointer"
                                >
                                  <Printer className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    {displayCollections.length > 0 && (
                      <tfoot>
                        <tr className="bg-slate-50 border-t-2 border-gray-200 font-bold text-sm text-[#091e42]">
                          <td colSpan={5} className="py-3.5 px-4 text-right text-xs uppercase tracking-wider text-gray-600">
                            Shift Total ({activeDisplayCollections.length} {activeDisplayCollections.length === 1 ? 'entry' : 'entries'})
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-blue-700 tabular-nums">
                            {milkTotalLitres.toFixed(1)} L
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-amber-700 tabular-nums">
                            {milkAvgFat}%
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-purple-700 tabular-nums">
                            {milkAvgSnf}%
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-gray-400">
                            —
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-emerald-700 font-black tabular-nums">
                            ₹{milkTotalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="py-3.5 px-4" />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              <PaginationControls
                page={milkPage}
                totalItems={displayCollections.length}
                pageSize={milkPageSize}
                onPageChange={setMilkPage}
                onPageSizeChange={(size) => {
                  setMilkPageSize(size);
                  setMilkPage(1);
                }}
                itemLabel="collections"
              />
              </div>
            </div>

          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            3. FARMERS DIRECTORY
        ══════════════════════════════════════════════════════════════ */}
        {dbTab === 'farmers' && (
          <div className="space-y-6">
            {farmerSuccessMsg && (
              <div className="p-3 bg-green-50 border border-green-200 text-green-700 text-xs rounded-lg font-medium flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-4 h-4" /> {farmerSuccessMsg}
                </div>
                <button onClick={() => setFarmerSuccessMsg('')} className="text-green-700 font-bold">×</button>
              </div>
            )}
            <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-gray-50 border border-gray-200 p-4 rounded-xl">
              <div className="relative w-full sm:w-80">
                <input
                  type="text" value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('customer', 'searchPlaceholder')}
                  className="w-full light-input text-xs py-2 px-3 pl-9 rounded-lg"
                />
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
              </div>
              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => exportFarmersCsv(filteredFarmers)}
                  disabled={filteredFarmers.length === 0}
                  className="w-full sm:w-auto bg-gray-100 hover:bg-gray-200 disabled:opacity-50 text-gray-700 font-bold text-xs px-3.5 py-2.5 rounded-lg border border-gray-300 transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Export CSV
                </button>
                <button
                  onClick={() => { setFarmerErrorMsg(''); setFarmerSuccessMsg(''); setFarmerModalOpen(true); }}
                  className="w-full sm:w-auto bg-[#0052cc] hover:bg-[#0747a6] text-white font-bold text-xs px-4 py-2.5 rounded-lg transition shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" /> {t('customer', 'registerButton')}
                </button>
              </div>
            </div>

            <div className="light-panel rounded-xl p-4 sm:p-6">
              {/* Mobile Card View */}
              <div className="md:hidden space-y-3">
                {farmerStatus === 'loading' && filteredFarmers.length === 0 ? (
                  <div className="py-6 text-center text-xs text-gray-500">Loading...</div>
                ) : filteredFarmers.length === 0 ? (
                  <div className="py-8 text-center text-xs text-gray-600">
                    {searchQuery ? t('customer', 'noSearchResults') : t('customer', 'emptyState')}
                  </div>
                ) : paginateItems(filteredFarmers, farmersPage, farmersPageSize).map((f) => {
                  const isFarmerActive = f.isActive !== false;
                  return (
                    <div
                      key={f.id}
                      className={`rounded-xl border border-[#dfe1e6] bg-[#fafbfc] p-3.5 space-y-3 ${!isFarmerActive ? 'opacity-65' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200 text-[10px]">
                              #{f.code}
                            </span>
                            <span className="text-sm font-bold text-[#091e42] truncate">{f.name}</span>
                          </div>
                          <p className="text-[11px] text-gray-500 mt-0.5 truncate">
                            {f.mobile}{f.address ? ` · ${f.address}` : ''}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold border ${
                            isFarmerActive
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-red-50 text-red-700 border-red-200'
                          }`}
                        >
                          {isFarmerActive ? t('common', 'active') : t('common', 'inactive')}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-lg bg-white border border-gray-200 p-2.5 text-center">
                        <div>
                          <span className="block text-[9px] font-bold uppercase text-gray-500">
                            {t('customer', 'tableMilkType')}
                          </span>
                          <span className="text-xs font-bold text-[#091e42]">{f.milkType}</span>
                        </div>
                        <div>
                          <span className="block text-[9px] font-bold uppercase text-gray-500">
                            Advance Bal
                          </span>
                          <span className={`text-xs font-mono font-bold tabular-nums ${f.advanceBalance > 0 ? 'text-amber-700' : 'text-gray-600'}`}>
                            ₹{(f.advanceBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleEditFarmerClick(f)}
                          className="min-h-[36px] px-3 py-1.5 text-xs bg-blue-50 hover:bg-blue-100 text-[#0052cc] border border-blue-200 font-bold rounded-lg transition cursor-pointer"
                        >
                          {t('common', 'edit')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleFarmer(f.id, isFarmerActive)}
                          disabled={togglingFarmerId === f.id}
                          className={`min-h-[36px] px-3 py-1.5 text-xs font-bold rounded-lg border transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            isFarmerActive
                              ? 'bg-red-50 hover:bg-red-100 text-red-700 border-red-200'
                              : 'bg-green-50 hover:bg-green-100 text-green-700 border-green-200'
                          }`}
                        >
                          {isFarmerActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-gray-200 text-gray-600 font-semibold uppercase text-[10px]">
                      <th className="py-3 px-3 whitespace-nowrap">{t('customer', 'tableCode')}</th>
                      <th className="py-3 px-3 min-w-[140px]">{t('customer', 'tableName')}</th>
                      <th className="py-3 px-3 whitespace-nowrap">{t('customer', 'tableMobile')}</th>
                      <th className="py-3 px-3 whitespace-nowrap">{t('customer', 'tableMilkType')}</th>
                      <th className="py-3 px-3 min-w-[160px]">{t('customer', 'tableAddress')}</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Advance Bal</th>
                      <th className="py-3 px-3 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 text-gray-700">
                    {farmerStatus === 'loading' && filteredFarmers.length === 0 ? (
                      <TableSkeleton rows={6} cols={7} />
                    ) : filteredFarmers.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-gray-600">
                          {searchQuery ? t('customer', 'noSearchResults') : t('customer', 'emptyState')}
                        </td>
                      </tr>
                    ) : paginateItems(filteredFarmers, farmersPage, farmersPageSize).map((f) => {
                      const isFarmerActive = f.isActive !== false;
                      return (
                        <tr key={f.id} className={`hover:bg-gray-50 ${!isFarmerActive ? 'opacity-50' : ''}`}>
                          <td className="py-3.5 px-3 font-bold text-[#0052cc] whitespace-nowrap">
                            {f.code} {!isFarmerActive && <span className="text-[10px] bg-red-100 text-red-700 px-1.5 py-0.5 rounded ml-1">Inactive</span>}
                          </td>
                          <td className="py-3.5 px-3 font-semibold text-[#091e42]">{f.name}</td>
                          <td className="py-3.5 px-3 text-gray-600 whitespace-nowrap">{f.mobile}</td>
                          <td className="py-3.5 px-3 font-medium whitespace-nowrap">{f.milkType}</td>
                          <td className="py-3.5 px-3 text-gray-600">{f.address || '—'}</td>
                          <td className={`py-3.5 px-3 text-right font-bold whitespace-nowrap tabular-nums ${f.advanceBalance > 0 ? 'text-amber-700' : 'text-gray-600'}`}>
                            ₹{(f.advanceBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="py-3.5 px-3 text-right space-x-2 whitespace-nowrap">
                            <button onClick={() => handleEditFarmerClick(f)} className="text-blue-600 hover:text-blue-800 font-semibold text-[11px] cursor-pointer">Edit</button>
                            <button onClick={() => handleToggleFarmer(f.id, isFarmerActive)} disabled={togglingFarmerId === f.id} className={`${isFarmerActive ? 'text-red-600 hover:text-red-800' : 'text-green-600 hover:text-green-800'} font-semibold text-[11px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}>
                              {isFarmerActive ? 'Deactivate' : 'Activate'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationControls
                page={farmersPage}
                totalItems={filteredFarmers.length}
                pageSize={farmersPageSize}
                onPageChange={setFarmersPage}
                onPageSizeChange={(size) => {
                  setFarmersPageSize(size);
                  setFarmersPage(1);
                }}
                itemLabel="farmers"
              />
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            4. FEED SALES & INVENTORY
        ══════════════════════════════════════════════════════════════ */}
        {dbTab === 'feed' && (
          <div className="space-y-6">
            {/* Top KPI Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="light-panel rounded-xl p-4 flex items-center justify-between border-l-4 border-l-[#0052cc]">
                <div>
                  <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Feed Sales</p>
                  <p className="text-xl font-extrabold text-[#091e42] mt-0.5">{sales.length} Sales</p>
                  <p className="text-[11px] text-amber-700 font-semibold mt-0.5">
                    Credit Due: ₹{sales.reduce((acc, s) => acc + Number(s.pendingAmount || 0), 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                </div>
                <ShoppingBag className="w-7 h-7 text-[#0052cc]/70" />
              </div>

              <div className="light-panel rounded-xl p-4 flex items-center justify-between border-l-4 border-l-emerald-500">
                <div>
                  <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Available Stock</p>
                  <p className="text-xl font-extrabold text-[#091e42] mt-0.5">
                    {availablePurchases.reduce((acc, p) => acc + Number(p.remainingQuantity || 0), 0)} Bags
                  </p>
                  <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                    {availablePurchases.length} active batch{availablePurchases.length === 1 ? '' : 'es'} ({outOfStockPurchases.length} out of stock)
                  </p>
                </div>
                <Package className="w-7 h-7 text-emerald-600/70" />
              </div>

              <div className="light-panel rounded-xl p-4 flex items-center justify-between border-l-4 border-l-indigo-500">
                <div>
                  <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Feed Dealers</p>
                  <p className="text-xl font-extrabold text-[#091e42] mt-0.5">
                    {dealers.filter((d) => d.isActive).length} Active
                  </p>
                  <p className="text-[11px] text-gray-500 font-medium mt-0.5">
                    {dealers.length} total registered supplier{dealers.length === 1 ? '' : 's'}
                  </p>
                </div>
                <Users className="w-7 h-7 text-indigo-500/70" />
              </div>
            </div>

            {/* Section Switcher Tabs */}
            <div className="bg-white border border-gray-200 rounded-xl p-1.5 inline-flex flex-wrap gap-1.5 shadow-2xs">
              <button
                type="button"
                onClick={() => setFeedSubTab('sales')}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-2 ${
                  feedSubTab === 'sales'
                    ? 'bg-[#0052cc] text-white shadow-xs'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Sell Feed &amp; Sales History</span>
              </button>
              <button
                type="button"
                onClick={() => setFeedSubTab('purchases')}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-2 ${
                  feedSubTab === 'purchases'
                    ? 'bg-[#0052cc] text-white shadow-xs'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                <span>Feed Purchases &amp; Stock</span>
              </button>
              <button
                type="button"
                onClick={() => setFeedSubTab('dealers')}
                className={`px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-2 ${
                  feedSubTab === 'dealers'
                    ? 'bg-[#0052cc] text-white shadow-xs'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Feed Dealers</span>
              </button>
            </div>

            {/* ── SECTION 1: SELL FEED & SALES HISTORY ── */}
            {feedSubTab === 'sales' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Sell Feed Form */}
                <div className="lg:col-span-4 light-panel rounded-xl p-6 self-start space-y-4">
                  <div className="border-b pb-3">
                    <h3 className="text-sm font-bold text-[#091e42] uppercase tracking-wider">{t('dashboard', 'sellFeedToFarmer')}</h3>
                    <p className="text-[11px] text-gray-500 mt-1">
                      Issue feed bags from active stock to a farmer on cash or credit.
                    </p>
                  </div>

                  <form onSubmit={handleFeedSaleSubmit} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">{t('dashboard', 'farmerLabel')}</label>
                      <SearchableSelect
                        options={farmerOptionsForId}
                        value={saleFarmerId}
                        onChange={(val) => setSaleFarmerId(val)}
                        placeholder={t('dashboard', 'chooseFarmer')}
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">{t('dashboard', 'selectFeedBatch')}</label>
                      <SearchableSelect
                        options={feedBatchOptions}
                        value={salePurchaseId}
                        onChange={(val) => setSalePurchaseId(val)}
                        placeholder={t('dashboard', 'chooseBatch')}
                        required
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-gray-600">{t('dashboard', 'quantityBags')}</label>
                        <input type="number" value={saleQty} onChange={(e) => setSaleQty(e.target.value)} className="mt-1 w-full light-input rounded-lg text-xs py-1.5 px-2.5 text-center" required />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-600">{t('dashboard', 'amountPaid')}</label>
                        <input type="number" value={salePaidAmount} onChange={(e) => setSalePaidAmount(e.target.value)} disabled={saleCredit} className="mt-1 w-full light-input rounded-lg text-xs py-1.5 px-2.5 text-center disabled:opacity-50" required />
                      </div>
                    </div>

                    <div className="flex items-center gap-2 py-1">
                      <input type="checkbox" id="saleCredit" checked={saleCredit} onChange={(e) => setSaleCredit(e.target.checked)} className="rounded border-gray-300 accent-[#0052cc]" />
                      <label htmlFor="saleCredit" className="text-xs font-medium text-gray-500">{t('dashboard', 'bookOnCredit')}</label>
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmittingFeedSale}
                      className="w-full bg-[#0052cc] hover:bg-[#0747a6] disabled:bg-blue-300 disabled:cursor-not-allowed text-white font-bold text-xs py-2.5 rounded-lg transition shadow-md cursor-pointer"
                    >
                      {isSubmittingFeedSale ? 'Recording Sale...' : t('dashboard', 'recordFeedSale')}
                    </button>
                  </form>
                </div>

                {/* Sales History */}
                <div className="lg:col-span-8 min-w-0 light-panel rounded-xl p-4 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4 border-b pb-3">
                    <div>
                      <h3 className="text-sm font-bold text-[#091e42] uppercase tracking-wider">{t('dashboard', 'feedSalesHistory')}</h3>
                      <p className="text-[11px] text-gray-500 mt-0.5">All feed sales issued to farmers with payment mode and printable slips.</p>
                    </div>
                  </div>

                  {/* Mobile Card View */}
                  <div className="md:hidden space-y-3">
                    {feedStatus === 'loading' && sales.length === 0 ? (
                      <div className="py-6 text-center text-xs text-gray-400">Loading...</div>
                    ) : sales.length === 0 ? (
                      <div className="py-8 text-center text-xs text-gray-400">{t('dashboard', 'noSalesRecorded')}</div>
                    ) : paginateItems(sales, salesPage, salesPageSize).map((s) => (
                      <div key={s.id} className="rounded-xl border border-[#dfe1e6] bg-[#fafbfc] p-3.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#091e42] truncate">
                              {s.customer?.name ?? '—'} <span className="text-xs font-medium text-gray-500">({s.customer?.code ?? '—'})</span>
                            </p>
                            <p className="text-[11px] text-gray-500 mt-0.5">
                              {s.saleDate ? s.saleDate.split('T')[0] : '—'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${s.isCashPayment ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                              {s.isCashPayment ? t('dashboard', 'paid') : t('dashboard', 'credit')}
                            </span>
                            <button
                              type="button"
                              onClick={() => openFeedReceipt(s)}
                              aria-label="Print Feed Slip"
                              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-[#dfe1e6] bg-white text-gray-600 hover:text-[#0052cc] transition cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-3 pt-2 border-t border-gray-200/80 text-xs">
                          <div className="min-w-0">
                            <p className="font-medium text-gray-700 truncate">{s.foodPurchase?.foodName ?? '—'}</p>
                            <p className="text-[11px] text-gray-500">{t('dashboard', 'qty')}: <span className="font-mono font-bold text-[#091e42]">{s.quantity}</span></p>
                          </div>
                          <div className="text-right shrink-0 font-mono">
                            <p className="font-bold text-[#091e42]">₹{s.totalAmount?.toFixed(2) ?? '0.00'}</p>
                            {!s.isCashPayment && s.pendingAmount > 0 && (
                              <p className="text-[10px] text-amber-600 font-semibold">Bal: ₹{s.pendingAmount.toFixed(2)}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table View */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full min-w-[680px] text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-gray-200 text-gray-500 font-semibold uppercase text-[10px]">
                          <th className="py-2.5">{t('dashboard', 'date')}</th>
                          <th className="py-2.5">{t('dashboard', 'farmerLabel')}</th>
                          <th className="py-2.5">{t('dashboard', 'feed')}</th>
                          <th className="py-2.5">{t('dashboard', 'qty')}</th>
                          <th className="py-2.5 text-right">{t('dashboard', 'total')}</th>
                          <th className="py-2.5 text-center">{t('dashboard', 'mode')}</th>
                          <th className="py-2.5 text-right">Slip</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200 text-gray-700">
                        {feedStatus === 'loading' && sales.length === 0 ? (
                          <TableSkeleton rows={4} cols={7} />
                        ) : sales.length === 0 ? (
                          <tr><td colSpan={7} className="py-8 text-center text-gray-400">{t('dashboard', 'noSalesRecorded')}</td></tr>
                        ) : paginateItems(sales, salesPage, salesPageSize).map((s) => (
                          <tr key={s.id} className="hover:bg-gray-50">
                            <td className="py-2.5 font-medium text-gray-500">
                              {s.saleDate ? s.saleDate.split('T')[0] : '—'}
                            </td>
                            <td className="py-2.5 font-semibold text-[#091e42]">
                              {s.customer?.name ?? '—'} <span className="text-gray-400">({s.customer?.code ?? '—'})</span>
                            </td>
                            <td className="py-2.5 text-gray-700">{s.foodPurchase?.foodName ?? '—'}</td>
                            <td className="py-2.5 font-mono">{s.quantity}</td>
                            <td className="py-2.5 text-right font-mono text-[#091e42]">
                              <div className="font-bold">₹{s.totalAmount?.toFixed(2) ?? '0.00'}</div>
                              {!s.isCashPayment && s.pendingAmount > 0 && (
                                <div className="text-[10px] text-amber-600 font-semibold">Bal: ₹{s.pendingAmount.toFixed(2)}</div>
                              )}
                            </td>
                            <td className="py-2.5 text-center">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${s.isCashPayment ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                                {s.isCashPayment ? t('dashboard', 'paid') : t('dashboard', 'credit')}
                              </span>
                            </td>
                            <td className="py-2.5 text-right">
                              <button onClick={() => openFeedReceipt(s)} title="Print Feed Slip" className="p-1 text-gray-500 hover:text-[#0052cc] hover:bg-blue-50 rounded transition cursor-pointer">
                                <Printer className="w-3.5 h-3.5 inline" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <PaginationControls
                    page={salesPage}
                    totalItems={sales.length}
                    pageSize={salesPageSize}
                    onPageChange={setSalesPage}
                    onPageSizeChange={(size) => {
                      setSalesPageSize(size);
                      setSalesPage(1);
                    }}
                    itemLabel="sales"
                  />
                </div>
              </div>
            )}

            {/* ── SECTION 2: FEED PURCHASES & STOCK ── */}
            {feedSubTab === 'purchases' && (
              <div className="space-y-6">
                <div className="light-panel rounded-xl p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4 border-b pb-3">
                    <div>
                      <h3 className="text-sm font-bold text-[#091e42] uppercase tracking-wider">Feed Purchases &amp; Active Inventory</h3>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        Bulk feed batches purchased from dealers, current remaining bags, and buy/sell rates.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPurchaseModalOpen(true)}
                      className="px-3.5 py-2 bg-[#0052cc] hover:bg-[#0747a6] text-white text-xs font-bold rounded-lg transition shadow-xs cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t('dashboard', 'addPurchase')}</span>
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-gray-200 text-gray-500 font-semibold uppercase text-[10px]">
                          <th className="py-2.5">Date</th>
                          <th className="py-2.5">Feed Name</th>
                          <th className="py-2.5">Dealer</th>
                          <th className="py-2.5 text-center">Stock (Rem / Total)</th>
                          <th className="py-2.5 text-right">Buy / Sell Rate</th>
                          <th className="py-2.5 text-right">Total / Due</th>
                          <th className="py-2.5 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200 text-gray-700">
                        {feedStatus === 'loading' && purchases.length === 0 ? (
                          <TableSkeleton rows={4} cols={7} />
                        ) : purchases.length === 0 ? (
                          <tr><td colSpan={7} className="py-8 text-center text-gray-400">No feed purchases recorded yet</td></tr>
                        ) : paginateItems(purchases, purchasesPage, purchasesPageSize).map((p) => {
                          const inStock = Number(p.remainingQuantity) > 0;
                          return (
                            <tr key={p.id} className="hover:bg-gray-50">
                              <td className="py-2.5 font-medium text-gray-500">
                                {p.purchaseDate ? String(p.purchaseDate).split('T')[0] : '—'}
                              </td>
                              <td className="py-2.5 font-semibold text-[#091e42]">{p.foodName}</td>
                              <td className="py-2.5 text-gray-600">{p.dealer?.name ?? '—'}</td>
                              <td className="py-2.5 text-center font-mono">
                                <span className={`font-bold ${inStock ? 'text-emerald-700' : 'text-gray-400'}`}>
                                  {p.remainingQuantity}
                                </span>
                                <span className="text-gray-400"> / {p.quantity}</span>
                              </td>
                              <td className="py-2.5 text-right font-mono text-gray-600">
                                ₹{Number(p.buyRate).toFixed(2)} / <strong className="text-[#091e42]">₹{Number(p.sellRate).toFixed(2)}</strong>
                              </td>
                              <td className="py-2.5 text-right font-mono">
                                <div className="font-bold text-[#091e42]">₹{Number(p.totalAmount).toFixed(2)}</div>
                                {Number(p.pendingAmount) > 0 && (
                                  <div className="text-[10px] text-amber-600 font-semibold">Due: ₹{Number(p.pendingAmount).toFixed(2)}</div>
                                )}
                              </td>
                              <td className="py-2.5 text-center">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${inStock ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                                  {inStock ? 'In Stock' : 'Sold Out'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <PaginationControls
                    page={purchasesPage}
                    totalItems={purchases.length}
                    pageSize={purchasesPageSize}
                    onPageChange={setPurchasesPage}
                    onPageSizeChange={(size) => {
                      setPurchasesPageSize(size);
                      setPurchasesPage(1);
                    }}
                    itemLabel="purchases"
                  />
                </div>

                {/* Out of Stock Batches */}
                <div className="light-panel rounded-xl p-6">
                  <div className="mb-4 border-b pb-3">
                    <h3 className="text-sm font-bold text-[#091e42] uppercase tracking-wider">Out-of-Stock Batches</h3>
                    <p className="text-[11px] text-gray-500 mt-0.5">Completed batches where all bags have been sold.</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[460px] text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-gray-200 text-gray-500 font-semibold uppercase text-[10px]">
                          <th className="py-2.5">Feed</th>
                          <th className="py-2.5">Dealer</th>
                          <th className="py-2.5">Purchased Qty</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200 text-gray-700">
                        {outOfStockPurchases.length === 0 ? (
                          <tr><td colSpan={3} className="py-8 text-center text-gray-400">No out-of-stock batches</td></tr>
                        ) : paginateItems(outOfStockPurchases, outOfStockPage, outOfStockPageSize).map((p) => (
                          <tr key={p.id} className="hover:bg-gray-50 opacity-70">
                            <td className="py-2.5 font-semibold text-[#091e42]">{p.foodName}</td>
                            <td className="py-2.5 text-gray-500">{p.dealer?.name ?? '—'}</td>
                            <td className="py-2.5 font-mono">{p.quantity}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <PaginationControls
                    page={outOfStockPage}
                    totalItems={outOfStockPurchases.length}
                    pageSize={outOfStockPageSize}
                    onPageChange={setOutOfStockPage}
                    onPageSizeChange={(size) => {
                      setOutOfStockPageSize(size);
                      setOutOfStockPage(1);
                    }}
                    itemLabel="batches"
                  />
                </div>
              </div>
            )}

            {/* ── SECTION 3: FEED DEALERS ── */}
            {feedSubTab === 'dealers' && (
              <div className="light-panel rounded-xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4 border-b pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#091e42] uppercase tracking-wider">Dealer Management</h3>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      Add and manage cattle feed suppliers from whom your dairy purchases stock.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDealerModalOpen(true)}
                    className="px-3.5 py-2 bg-[#0052cc] hover:bg-[#0747a6] text-white text-xs font-bold rounded-lg transition shadow-xs cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('dashboard', 'addDealer')}</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-gray-200 text-gray-500 font-semibold uppercase text-[10px]">
                        <th className="py-2.5">Code</th>
                        <th className="py-2.5">Name</th>
                        <th className="py-2.5">Phone</th>
                        <th className="py-2.5">Address</th>
                        <th className="py-2.5 text-center">Status</th>
                        <th className="py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200 text-gray-700">
                      {feedStatus === 'loading' && dealers.length === 0 ? (
                        <TableSkeleton rows={3} cols={6} />
                      ) : dealers.length === 0 ? (
                        <tr><td colSpan={6} className="py-8 text-center text-gray-400">No dealers added</td></tr>
                      ) : paginateItems(dealers, dealersPage, dealersPageSize).map((d) => (
                        <tr key={d.id} className={`hover:bg-gray-50 ${!d.isActive ? 'opacity-60' : ''}`}>
                          <td className="py-2.5 font-bold text-[#0052cc]">{d.code}</td>
                          <td className="py-2.5 font-semibold text-[#091e42]">{d.name}</td>
                          <td className="py-2.5 text-gray-500 font-mono">{d.phone}</td>
                          <td className="py-2.5 text-gray-500">{d.address || '—'}</td>
                          <td className="py-2.5 text-center">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${d.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                              {d.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="py-2.5 text-right space-x-2">
                            <button onClick={() => handleEditDealerClick(d)} className="text-blue-600 hover:text-blue-800 font-semibold text-[11px] cursor-pointer">Edit</button>
                            <button onClick={() => handleToggleDealer(d.id)} disabled={togglingDealerId === d.id} className={`${d.isActive ? 'text-red-600 hover:text-red-800' : 'text-green-600 hover:text-green-800'} font-semibold text-[11px] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}>
                              {d.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <PaginationControls
                  page={dealersPage}
                  totalItems={dealers.length}
                  pageSize={dealersPageSize}
                  onPageChange={setDealersPage}
                  onPageSizeChange={(size) => {
                    setDealersPageSize(size);
                    setDealersPage(1);
                  }}
                  itemLabel="dealers"
                />
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            6. BILLING & SETTLEMENT (Persistent via Backend Store)
        ══════════════════════════════════════════════════════════════ */}
        {dbTab === 'billing' && (
          <div className="space-y-6">

            <div className="bg-blue-50 border border-blue-200 text-[#0747a6] text-xs p-4 rounded-xl flex items-start gap-2">
              <CheckCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#0052cc]" />
              <span>Billing calculates payouts using live database records across your custom date range. Settlements are recorded and stored permanently on the server.</span>
            </div>

            <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading billing engine...</div>}>
              <BillingSettlementScreen />
            </Suspense>

            {targetBillingFarmer && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                <div className="lg:col-span-8 light-panel rounded-xl p-6 space-y-4">
                  <h3 className="text-base font-bold text-[#091e42] border-b pb-3">
                    {targetBillingFarmer.name} — {billingStartDate} to {billingEndDate}
                  </h3>
                  {billingCollections.length === 0 ? (
                    <div className="text-center py-6 text-xs text-gray-400 bg-gray-50 border border-dashed border-gray-300 rounded-lg">
                      No collections found in this period for {targetBillingFarmer.name}.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                      {billingCollections.map((c) => (
                        <div key={c.id} className="bg-gray-50 border border-gray-200 rounded-lg p-2.5 flex justify-between items-center text-xs">
                          <div>
                            <span className="text-[#091e42] font-semibold">{c.date} ({c.shift})</span>
                            <span className="text-[10px] text-gray-500 block">{c.quantity} L | {c.fat}% / {c.snf}%</span>
                          </div>
                          <div className="text-right font-mono">
                            <span className="text-gray-400 block text-[10px]">₹{c.rate.toFixed(2)}/L</span>
                            <strong className="text-[#091e42]">₹{c.totalAmount.toFixed(2)}</strong>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-4 light-panel rounded-xl p-6 self-start space-y-4">
                  <h3 className="text-sm font-bold text-[#091e42] uppercase tracking-wider pb-3 border-b">Settlement</h3>
                  <div className="space-y-3 text-xs text-gray-600">
                    <div className="flex justify-between"><span>Total Litres</span><span className="font-mono font-bold text-[#091e42]">{billingTotalQty.toFixed(1)} L</span></div>
                    <div className="flex justify-between"><span>Avg FAT</span><span className="font-mono">{avgFat}%</span></div>
                    <div className="flex justify-between"><span>Avg SNF</span><span className="font-mono">{avgSnf}%</span></div>
                    <div className="border-t border-gray-200 my-2" />
                    <div className="flex justify-between font-bold text-[#091e42]">
                      <span>Gross Milk Value</span>
                      <span className="font-mono">₹{billingTotalGross.toFixed(2)}</span>
                    </div>
                    {customerSummary && customerSummary.summary.totalPending > 0 && (
                      <div className="py-2 border-y border-gray-200 mt-2">
                        <div className="flex justify-between items-center mb-1.5">
                          <span className="text-amber-600 font-semibold text-[10px]">
                            Pending Advance: ₹{customerSummary.summary.totalPending.toFixed(2)}
                          </span>
                          <span className="text-[10px] text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded font-medium">
                            Max Deductible: ₹{maxBillingDeductible.toFixed(2)}
                          </span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-gray-500">Advance Deduction</span>
                          <input
                            type="number"
                            min="0"
                            max={maxBillingDeductible}
                            step="0.01"
                            value={billingAdvanceDeduction}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '') {
                                setBillingAdvanceDeduction('');
                                return;
                              }
                              const num = parseFloat(val);
                              if (!isNaN(num)) {
                                if (num > maxBillingDeductible) {
                                  setBillingAdvanceDeduction(String(maxBillingDeductible));
                                } else if (num < 0) {
                                  setBillingAdvanceDeduction('0');
                                } else {
                                  setBillingAdvanceDeduction(val);
                                }
                              }
                            }}
                            placeholder="0.00"
                            className="w-24 light-input rounded py-1 px-2 text-right text-[10px]"
                          />
                        </div>
                      </div>
                    )}
                    <div className="bg-[#deebff] border border-blue-200 p-3 rounded-lg flex justify-between mt-2">
                      <span className="text-[10px] font-bold uppercase text-[#0747a6]">Net Payout</span>
                      <strong className="text-[#091e42] text-lg font-black">₹{billingNetPayable}</strong>
                    </div>
                  </div>
                  <button
                    onClick={handleBillSettlement}
                    disabled={billingCollections.length === 0 || isSettlingBill}
                    className="w-full bg-[#0052cc] hover:bg-[#0747a6] disabled:bg-blue-300 text-white font-bold text-xs py-2.5 rounded-lg transition shadow-md cursor-pointer flex items-center justify-center gap-2"
                  >
                    {isSettlingBill ? 'Settling...' : 'Confirm Settlement'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            7. ADVANCES LEDGER PANEL
        ══════════════════════════════════════════════════════════════ */}
        {dbTab === 'advances' && (
          <div className="space-y-8">

            {/* Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div className="light-panel p-5 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-xs text-gray-500 block font-semibold uppercase tracking-wider">{t('dashboard', 'totalAdvanceIssued')}</span>
                  <span className="text-2xl font-black text-[#091e42] mt-1 block">₹{totalAdvanceIssued.toFixed(2)}</span>
                  <span className="text-[10px] text-gray-400">{advances.length} total advances in DB</span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center text-[#0052cc]">
                  <HandCoins className="w-5 h-5" />
                </div>
              </div>

              <div className="light-panel p-5 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-xs text-gray-500 block font-semibold uppercase tracking-wider">{t('dashboard', 'totalRecoveredAmount')}</span>
                  <span className="text-2xl font-black text-green-700 mt-1 block">₹{totalRecoveredAmt.toFixed(2)}</span>
                  <span className="text-[10px] text-gray-400">Recovered to date</span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-green-50 flex items-center justify-center text-green-600">
                  <CheckCircle className="w-5 h-5" />
                </div>
              </div>

              <div className="light-panel p-5 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-xs text-gray-500 block font-semibold uppercase tracking-wider">{t('dashboard', 'totalPendingBalance')}</span>
                  <span className="text-2xl font-black text-amber-700 mt-1 block">₹{totalPendingBal.toFixed(2)}</span>
                  <span className="text-[10px] text-gray-400">Outstanding balance</span>
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600">
                  <Coins className="w-5 h-5" />
                </div>
              </div>
            </div>

            {/* Filter Bar & Issue CTA */}
            <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-gray-50 border border-gray-200 p-4 rounded-xl">
              <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto flex-1">
                <div className="relative w-full sm:w-72">
                  <input
                    type="text"
                    value={advSearchQuery}
                    onChange={(e) => setAdvSearchQuery(e.target.value)}
                    placeholder="Search by farmer code, advance #, name or mobile..."
                    className="w-full light-input text-xs py-2 px-3 pl-9 rounded-lg"
                  />
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                </div>

                <select
                  value={advStatusFilter}
                  onChange={(e) => setAdvStatusFilter(e.target.value as any)}
                  className="w-full sm:w-44 light-input rounded-lg text-xs py-2 px-2"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="ACTIVE">{t('dashboard', 'active')}</option>
                  <option value="PARTIALLY_RECOVERED">{t('dashboard', 'partiallyRecovered')}</option>
                  <option value="CLOSED">{t('dashboard', 'closed')}</option>
                </select>
              </div>

              <button
                onClick={() => setAdvanceModalOpen(true)}
                className="w-full sm:w-auto bg-[#0052cc] hover:bg-[#0747a6] text-white font-bold text-xs px-4 py-2.5 rounded-lg transition shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> {t('dashboard', 'issueAdvance')}
              </button>
            </div>

            {/* Advances Table */}
            <div className="light-panel rounded-xl p-4 sm:p-6">
              {/* Mobile Card View */}
              <div className="md:hidden space-y-3">
                {advLoading && filteredAdvances.length === 0 ? (
                  <div className="py-6 text-center text-xs text-gray-400">Loading...</div>
                ) : filteredAdvances.length === 0 ? (
                  <div className="py-8 text-center text-xs text-gray-400">{t('dashboard', 'noAdvancesFound')}</div>
                ) : paginateItems(filteredAdvances, advancesPage, advancesPageSize).map((adv) => {
                  const farmer = farmers.find(f => f.id === adv.customerId);
                  const code = farmer ? farmer.code : (adv.customer as any)?.code;
                  return (
                    <div key={adv.id} className="rounded-xl border border-[#dfe1e6] bg-[#fafbfc] p-3.5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-xs font-bold text-[#0052cc]">{adv.advanceNumber}</span>
                            {code !== undefined && code !== null && (
                              <span className="font-mono font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200 text-[10px]">
                                #{code}
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-bold text-[#091e42] mt-0.5 truncate">{adv.customer?.name ?? '—'}</p>
                          <p className="text-[11px] text-gray-500">
                            {adv.givenDate ? String(adv.givenDate).split('T')[0] : '—'}
                            {adv.customer?.mobile ? ` · ${adv.customer.mobile}` : ''}
                          </p>
                        </div>
                        <span className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold ${adv.status === 'ACTIVE'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : adv.status === 'PARTIALLY_RECOVERED'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-green-50 text-green-700 border border-green-200'
                          }`}>
                          {adv.status === 'ACTIVE' ? t('dashboard', 'active') : adv.status === 'PARTIALLY_RECOVERED' ? t('dashboard', 'partiallyRecovered') : t('dashboard', 'closed')}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-lg bg-white border border-gray-200 p-2.5 text-center font-mono">
                        <div>
                          <span className="block text-[9px] font-sans font-bold uppercase text-gray-500">Original</span>
                          <span className="text-xs font-bold text-[#091e42]">₹{Number(adv.originalAmount || 0).toFixed(2)}</span>
                        </div>
                        <div>
                          <span className="block text-[9px] font-sans font-bold uppercase text-gray-500">Recovered</span>
                          <span className="text-xs font-bold text-green-700">₹{Number(adv.recoveredAmount || 0).toFixed(2)}</span>
                        </div>
                        <div>
                          <span className="block text-[9px] font-sans font-bold uppercase text-gray-500">Pending</span>
                          <span className="text-xs font-bold text-amber-700">₹{Number(adv.pendingAmount || 0).toFixed(2)}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        {adv.status !== 'CLOSED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAdvance(adv);
                              setRepayAmount('');
                              setRepayNotes('');
                              setRepaymentModalOpen(true);
                            }}
                            className="min-h-[36px] px-3 py-1.5 text-xs bg-green-50 hover:bg-green-100 text-green-700 border border-green-200 font-bold rounded-lg transition cursor-pointer"
                          >
                            + Repay
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            setSelectedAdvance(adv);
                            setHistoryModalOpen(true);
                            const freshAdv = await getAdvanceById(adv.id);
                            if (freshAdv) {
                              setSelectedAdvance(freshAdv);
                            }
                          }}
                          className="min-h-[36px] px-3 py-1.5 text-xs bg-white border border-[#dfe1e6] hover:bg-gray-100 text-gray-700 font-bold rounded-lg transition cursor-pointer inline-flex items-center gap-1"
                        >
                          <HistoryIcon className="w-3.5 h-3.5" /> History
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-gray-200 text-gray-500 font-semibold uppercase text-[10px]">
                      <th className="py-3">{t('dashboard', 'advanceNumber')}</th>
                      <th className="py-3">{t('dashboard', 'farmerLabel')}</th>
                      <th className="py-3">{t('dashboard', 'givenDate')}</th>
                      <th className="py-3 text-right">{t('dashboard', 'originalAmount')}</th>
                      <th className="py-3 text-right">{t('dashboard', 'recoveredAmount')}</th>
                      <th className="py-3 text-right">{t('dashboard', 'pendingAmount')}</th>
                      <th className="py-3 text-center">{t('dashboard', 'status')}</th>
                      <th className="py-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 text-gray-700">
                    {advLoading && filteredAdvances.length === 0 ? (
                      <TableSkeleton rows={5} cols={8} />
                    ) : filteredAdvances.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-gray-400">
                          {t('dashboard', 'noAdvancesFound')}
                        </td>
                      </tr>
                    ) : paginateItems(filteredAdvances, advancesPage, advancesPageSize).map((adv) => (
                      <tr key={adv.id} className="hover:bg-gray-50">
                        <td className="py-3.5 font-mono font-bold text-[#0052cc]">{adv.advanceNumber}</td>
                        <td className="py-3.5 font-semibold text-[#091e42]">
                          {(() => {
                            const farmer = farmers.find(f => f.id === adv.customerId);
                            const code = farmer ? farmer.code : (adv.customer as any)?.code;
                            return (
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {code !== undefined && code !== null && (
                                  <span className="font-mono font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200 text-[10px]">
                                    #{code}
                                  </span>
                                )}
                                <span>{adv.customer?.name ?? '—'}</span>
                                {adv.customer?.mobile && (
                                  <span className="text-gray-400 font-normal text-[11px]">({adv.customer.mobile})</span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="py-3.5 text-gray-500">{adv.givenDate ? String(adv.givenDate).split('T')[0] : '—'}</td>
                        <td className="py-3.5 text-right font-mono font-bold text-[#091e42]">₹{Number(adv.originalAmount || 0).toFixed(2)}</td>
                        <td className="py-3.5 text-right font-mono text-green-700 font-semibold">₹{Number(adv.recoveredAmount || 0).toFixed(2)}</td>
                        <td className="py-3.5 text-right font-mono text-amber-700 font-bold">₹{Number(adv.pendingAmount || 0).toFixed(2)}</td>
                        <td className="py-3.5 text-center">
                          <span className={`px-2.5 py-0.5 rounded text-[10px] font-bold ${adv.status === 'ACTIVE'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : adv.status === 'PARTIALLY_RECOVERED'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-green-50 text-green-700 border border-green-200'
                            }`}>
                            {adv.status === 'ACTIVE' ? t('dashboard', 'active') : adv.status === 'PARTIALLY_RECOVERED' ? t('dashboard', 'partiallyRecovered') : t('dashboard', 'closed')}
                          </span>
                        </td>
                        <td className="py-3.5 text-center flex justify-center gap-2">
                          {adv.status !== 'CLOSED' && (
                            <button
                              onClick={() => {
                                setSelectedAdvance(adv);
                                setRepayAmount('');
                                setRepayNotes('');
                                setRepaymentModalOpen(true);
                              }}
                              className="px-2.5 py-1 text-[10px] bg-green-50 hover:bg-green-100 text-green-700 border border-green-200 font-bold rounded transition cursor-pointer"
                            >
                              + Repay
                            </button>
                          )}
                          <button
                            onClick={async () => {
                              setSelectedAdvance(adv);
                              setHistoryModalOpen(true);
                              const freshAdv = await getAdvanceById(adv.id);
                              if (freshAdv) {
                                setSelectedAdvance(freshAdv);
                              }
                            }}
                            className="px-2 py-1 text-[10px] bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold rounded transition cursor-pointer flex items-center gap-1"
                          >
                            <HistoryIcon className="w-3 h-3" /> History
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <PaginationControls
                page={advancesPage}
                totalItems={filteredAdvances.length}
                pageSize={advancesPageSize}
                onPageChange={setAdvancesPage}
                onPageSizeChange={(size) => {
                  setAdvancesPageSize(size);
                  setAdvancesPage(1);
                }}
                itemLabel="advances"
              />
            </div>

          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            8. SETTINGS & PROFILE MANAGEMENT PANEL
        ══════════════════════════════════════════════════════════════ */}
        {dbTab === 'settings' && (
          <div className="space-y-6 max-w-5xl">
            {/* Header banner */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-gray-200">
              <div>
                <h2 className="text-xl font-black text-[#091e42] tracking-tight">Dairy & Profile Settings</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Update your personal contact details, dairy establishment location, and collection/payment rules.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveProfile}
                disabled={isUpdatingProfile}
                className="bg-[#0052cc] hover:bg-[#0747a6] disabled:bg-blue-300 text-white font-bold text-xs py-2 px-4 rounded-lg transition shadow flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
              >
                <Save className="w-3.5 h-3.5" />
                {isUpdatingProfile ? 'Saving...' : 'Save All Changes'}
              </button>
            </div>

            {profileSuccessMsg && (
              <div className="p-3.5 bg-green-50 border border-green-200 text-green-700 text-xs rounded-xl font-medium flex items-center gap-2">
                <CheckCircle className="w-4 h-4 shrink-0" />
                <span>{profileSuccessMsg}</span>
              </div>
            )}

            {profileFormError && (
              <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{profileFormError}</span>
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-6">
              {/* Card 1: Owner & Account Info */}
              <div className="light-panel rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2 border-b pb-3">
                  <Users className="w-4 h-4 text-[#0052cc]" />
                  <h3 className="text-sm font-bold text-[#091e42] uppercase tracking-wider">{t('settings', 'ownerAccountTitle')}</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600">{t('settings', 'ownerNameLabel')}</label>
                    <input
                      type="text"
                      value={profOwnerName}
                      onChange={(e) => setProfOwnerName(e.target.value)}
                      placeholder="e.g. Ramesh Patil"
                      className="mt-1 w-full light-input rounded-lg text-xs py-2 px-3"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600">{t('settings', 'primaryMobileLabel')}</label>
                    <input
                      type="tel"
                      value={profMobile}
                      onChange={(e) => setProfMobile(e.target.value)}
                      placeholder="e.g. 9876543210"
                      className="mt-1 w-full light-input rounded-lg text-xs py-2 px-3 font-mono"
                      required
                    />
                    <span className="text-[10px] text-gray-400 mt-1 block">{t('settings', 'mobileHelpText')}</span>
                  </div>
                </div>
              </div>

              {/* Card 2: Dairy Establishment Info */}
              <div className="light-panel rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2 border-b pb-3">
                  <Building2 className="w-4 h-4 text-[#0052cc]" />
                  <h3 className="text-sm font-bold text-[#091e42] uppercase tracking-wider">{t('settings', 'dairyLocationTitle')}</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-gray-600">{t('settings', 'dairyNameLabel')}</label>
                    <input
                      type="text"
                      value={profDairyName}
                      onChange={(e) => setProfDairyName(e.target.value)}
                      placeholder="e.g. Gokul Dudh Sankalan Kendra"
                      className="mt-1 w-full light-input rounded-lg text-xs py-2 px-3"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600">{t('settings', 'gstinLabel')}</label>
                    <input
                      type="text"
                      value={profGstin}
                      onChange={(e) => setProfGstin(e.target.value)}
                      placeholder="e.g. 27AAAAA0000A1Z5"
                      className="mt-1 w-full light-input rounded-lg text-xs py-2 px-3 uppercase font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600">{t('settings', 'villageLabel')}</label>
                    <input
                      type="text"
                      value={profVillage}
                      onChange={(e) => setProfVillage(e.target.value)}
                      placeholder="e.g. Khed"
                      className="mt-1 w-full light-input rounded-lg text-xs py-2 px-3"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600">{t('settings', 'talukaLabel')}</label>
                    <input
                      type="text"
                      value={profTaluka}
                      onChange={(e) => setProfTaluka(e.target.value)}
                      placeholder="e.g. Shirur"
                      className="mt-1 w-full light-input rounded-lg text-xs py-2 px-3"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600">{t('settings', 'districtStateLabel')}</label>
                    <div className="grid grid-cols-2 gap-2 mt-1">
                      <input
                        type="text"
                        value={profDistrict}
                        onChange={(e) => setProfDistrict(e.target.value)}
                        placeholder={t('settings', 'districtPlaceholder')}
                        className="w-full light-input rounded-lg text-xs py-2 px-3"
                      />
                      <input
                        type="text"
                        value={profState}
                        onChange={(e) => setProfState(e.target.value)}
                        placeholder={t('settings', 'statePlaceholder')}
                        className="w-full light-input rounded-lg text-xs py-2 px-3"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Card 3: Collection Defaults & Business Rules */}
              <div className="light-panel rounded-xl p-6 space-y-4">
                <div className="flex items-center gap-2 border-b pb-3">
                  <Coins className="w-4 h-4 text-[#0052cc]" />
                  <h3 className="text-sm font-bold text-[#091e42] uppercase tracking-wider">{t('settings', 'dairyOpsTitle')}</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600">{t('settings', 'pricingModelLabel')}</label>
                    <select
                      aria-label={t('settings', 'pricingModelLabel')}
                      value={profCollectionType}
                      onChange={(e) => setProfCollectionType(e.target.value as any)}
                      className="mt-1 w-full light-input rounded-lg text-xs py-2 px-2"
                    >
                      <option value="FAT_SNF_BASED">{t('auth', 'fatSnfBased')}</option>
                      <option value="FAT_BASED">{t('auth', 'fatBasedOnly')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600">{t('settings', 'supportedMilkLabel')}</label>
                    <select
                      aria-label={t('settings', 'supportedMilkLabel')}
                      value={profMilkType}
                      onChange={(e) => setProfMilkType(e.target.value as any)}
                      className="mt-1 w-full light-input rounded-lg text-xs py-2 px-2"
                    >
                      <option value="COW">{t('auth', 'cowOnly')}</option>
                      <option value="BUFFALO">{t('auth', 'buffaloOnly')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600">{t('settings', 'collectionShiftLabel')}</label>
                    <select
                      aria-label={t('settings', 'collectionShiftLabel')}
                      value={profCollectionShift}
                      onChange={(e) => setProfCollectionShift(e.target.value as any)}
                      className="mt-1 w-full light-input rounded-lg text-xs py-2 px-2"
                    >
                      <option value="BOTH">{t('auth', 'bothShifts')}</option>
                      <option value="MORNING">{t('auth', 'morningOnly')}</option>
                      <option value="EVENING">{t('auth', 'eveningOnly')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600">{t('settings', 'billingCycleLabel')}</label>
                    <select
                      aria-label={t('settings', 'billingCycleLabel')}
                      value={profPaymentPeriod}
                      onChange={(e) => setProfPaymentPeriod(e.target.value as any)}
                      className="mt-1 w-full light-input rounded-lg text-xs py-2 px-2"
                    >
                      <option value="WEEKLY">{t('auth', 'weeklyCycle')}</option>
                      <option value="TEN_DAY">{t('billing', 'cycle10Days')}</option>
                      <option value="BIWEEKLY">{t('auth', 'biweeklyCycle')}</option>
                      <option value="MONTHLY">{t('auth', 'monthlyCycle')}</option>
                      <option value="DAILY">{t('auth', 'dailyCycle')}</option>
                    </select>
                  </div>
                </div>

                {/* Shift Timings Configuration */}
                <div className="pt-4 border-t border-gray-100 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[#0052cc]" />
                      <h4 className="text-xs font-bold text-[#091e42] uppercase tracking-wider">{t('settings', 'shiftTimingsTitle')}</h4>
                    </div>
                    <span className="text-[11px] text-gray-500">
                      {t('settings', 'shiftTimingsHelp')}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-gray-600">{t('settings', 'morningStart')}</label>
                      <input
                        type="time"
                        value={profMorningShiftStart}
                        onChange={(e) => setProfMorningShiftStart(e.target.value)}
                        required
                        className="mt-1 w-full light-input rounded-lg text-xs py-2 px-3"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600">{t('settings', 'morningEnd')}</label>
                      <input
                        type="time"
                        value={profMorningShiftEnd}
                        onChange={(e) => setProfMorningShiftEnd(e.target.value)}
                        required
                        className="mt-1 w-full light-input rounded-lg text-xs py-2 px-3"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600">{t('settings', 'eveningStart')}</label>
                      <input
                        type="time"
                        value={profEveningShiftStart}
                        onChange={(e) => setProfEveningShiftStart(e.target.value)}
                        required
                        className="mt-1 w-full light-input rounded-lg text-xs py-2 px-3"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600">{t('settings', 'eveningEnd')}</label>
                      <input
                        type="time"
                        value={profEveningShiftEnd}
                        onChange={(e) => setProfEveningShiftEnd(e.target.value)}
                        required
                        className="mt-1 w-full light-input rounded-lg text-xs py-2 px-3"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Submit footer */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="submit"
                  disabled={isUpdatingProfile}
                  className="bg-[#0052cc] hover:bg-[#0747a6] disabled:bg-blue-300 text-white font-bold text-xs py-2.5 px-6 rounded-lg transition shadow-md flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {isUpdatingProfile ? t('settings', 'savingChanges') : t('settings', 'saveSettings')}
                </button>
              </div>
            </form>

            <Suspense fallback={<div className="mt-6 p-4 text-xs text-slate-500">Loading notification settings...</div>}>
              <NotificationSettingsSection />
            </Suspense>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            RATE CHARTS MANAGEMENT PANEL
        ══════════════════════════════════════════════════════════════ */}
        {dbTab === 'rates' && (
          <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading rate charts...</div>}>
            <RateChartModule />
          </Suspense>
        )}

        {/* ══════════════════════════════════════════════════════════════
            AI ASSISTANT PANEL
        ══════════════════════════════════════════════════════════════ */}
        {dbTab === 'assistant' && (
          <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading AI assistant...</div>}>
            <AssistantScreen />
          </Suspense>
        )}

        {dbTab === 'smsFailures' && (
          <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading SMS failure recovery...</div>}>
            <SmsFailuresScreen />
          </Suspense>
        )}

        </main>

      {/* ══════════════════════════════════════════════════════════════
          MODAL: ADD FARMER
      ══════════════════════════════════════════════════════════════ */}
      {farmerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#091e42]/60 backdrop-blur-sm" onClick={() => setFarmerModalOpen(false)} />
          <div className="relative w-full max-w-md bg-white border border-gray-200 rounded-xl overflow-hidden z-10 shadow-2xl max-h-[90vh] overflow-y-auto mx-4">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-200 bg-[#f4f5f7]">
              <h4 className="text-xs font-bold text-[#091e42] uppercase tracking-wider">
                {editFarmerId ? 'Edit Farmer Details' : t('customer', 'registerModalTitle')}
              </h4>
              <button onClick={() => setFarmerModalOpen(false)} className="text-gray-500 hover:text-black font-bold cursor-pointer">×</button>
            </div>
            <form onSubmit={handleAddFarmerSubmit} className="p-5 space-y-4 text-xs">
              {farmerErrorMsg && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg font-medium flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" /> {farmerErrorMsg}
                </div>
              )}

              {/* 1. Customer Code */}
              <div>
                <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">{t('customer', 'customerCode')}</label>
                <input
                  type="text"
                  value={fCode}
                  onChange={(e) => setFCode(e.target.value)}
                  placeholder={t('customer', 'customerCodePlaceholder')}
                  className="mt-1 w-full light-input rounded py-1.5 px-2.5 disabled:opacity-50"
                  maxLength={20}
                  disabled={!!editFarmerId}
                  required
                />
              </div>

              {/* 2. Full Name */}
              <div>
                <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">{t('customer', 'fullName')}</label>
                <input
                  type="text"
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                  placeholder={t('customer', 'fullNamePlaceholder')}
                  className="mt-1 w-full light-input rounded py-1.5 px-2.5"
                  required
                />
              </div>

              {/* 3. Mobile & 4. Milk Type */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">{t('customer', 'mobile')}</label>
                  <input
                    type="tel"
                    value={fMobile}
                    onChange={(e) => setFMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder={t('customer', 'mobilePlaceholder')}
                    className="mt-1 w-full light-input rounded py-1.5 px-2.5"
                    maxLength={10}
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">{t('customer', 'milkType')}</label>
                  <select value={fMilkType} onChange={(e) => setFMilkType(e.target.value as any)} className="mt-1 w-full light-input rounded py-1.5 px-2">
                    <option value="COW">{t('customer', 'cow')}</option>
                    <option value="BUFFALO">{t('customer', 'buffalo')}</option>
                  </select>
                </div>
              </div>

              {/* 5. Address / Village */}
              <div>
                <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">{t('customer', 'addressVillage')}</label>
                <input
                  type="text"
                  value={fAddress}
                  onChange={(e) => setFAddress(e.target.value)}
                  placeholder={t('customer', 'addressPlaceholder')}
                  className="mt-1 w-full light-input rounded py-1.5 px-2.5"
                />
              </div>

              {/* 6. Bank Details */}
              <div className="pt-2 mt-2 border-t border-gray-100">
                <h5 className="text-[10px] font-bold text-gray-400 mb-2 uppercase tracking-wider">Bank Details (Optional)</h5>
                <div className="grid grid-cols-2 gap-4">
                  <div className="col-span-2">
                    <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">Bank Name</label>
                    <input type="text" value={fBankName} onChange={(e) => setFBankName(e.target.value)} placeholder="e.g. State Bank of India" className="mt-1 w-full light-input rounded py-1.5 px-2.5" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">Account No</label>
                    <input type="text" value={fAccountNo} onChange={(e) => setFAccountNo(e.target.value)} placeholder="e.g. 1234567890" className="mt-1 w-full light-input rounded py-1.5 px-2.5" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">IFSC Code</label>
                    <input type="text" value={fIfscCode} onChange={(e) => setFIfscCode(e.target.value)} placeholder="e.g. SBIN0001234" className="mt-1 w-full light-input rounded py-1.5 px-2.5" />
                  </div>
                </div>
              </div>

              {editFarmerId && (
                <Suspense fallback={<div className="pt-2 text-[11px] text-gray-500">Loading SMS consent...</div>}>
                  <CustomerNotificationConsentSection customerId={editFarmerId} />
                </Suspense>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setFarmerModalOpen(false)}
                  className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-2 rounded transition cursor-pointer"
                >
                  {t('customer', 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingFarmer}
                  className="flex-1 bg-[#0052cc] hover:bg-[#0747a6] disabled:bg-blue-300 text-white font-bold py-2 rounded transition cursor-pointer flex items-center justify-center gap-2"
                >
                  {isSubmittingFarmer ? (editFarmerId ? 'Saving...' : 'Registering...') : (editFarmerId ? 'Save Changes' : t('customer', 'registerSubmit'))}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          MODAL: ADD DEALER
      ══════════════════════════════════════════════════════════════ */}
      {dealerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#091e42]/60 backdrop-blur-sm" onClick={() => { setDealerModalOpen(false); setEditDealerId(null); }} />
          <div className="relative w-full max-w-md bg-white border border-gray-200 rounded-xl overflow-hidden z-10 shadow-2xl max-h-[90vh] overflow-y-auto mx-4">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-200 bg-[#f4f5f7]">
              <h4 className="text-xs font-bold text-[#091e42] uppercase tracking-wider">{editDealerId ? 'Edit Wholesale Dealer' : t('dashboard', 'addWholesaleDealer')}</h4>
              <button onClick={() => { setDealerModalOpen(false); setEditDealerId(null); }} className="text-gray-500 hover:text-black font-bold cursor-pointer">×</button>
            </div>
            <form onSubmit={handleAddDealerSubmit} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">{t('dashboard', 'dealerCode')}</label>
                  <input type="text" value={dCode} onChange={(e) => setDCode(e.target.value)} placeholder={t('dashboard', 'dealerCodePlaceholder')} className="mt-1 w-full light-input rounded py-1.5 px-2.5" disabled={!!editDealerId} required />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">{t('dashboard', 'dealerName')}</label>
                  <input type="text" value={dName} onChange={(e) => setDName(e.target.value)} placeholder={t('dashboard', 'dealerNamePlaceholder')} className="mt-1 w-full light-input rounded py-1.5 px-2.5" required />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">{t('dashboard', 'phone')}</label>
                <input type="text" value={dPhone} onChange={(e) => setDPhone(e.target.value)} placeholder={t('dashboard', 'phonePlaceholder')} className="mt-1 w-full light-input rounded py-1.5 px-2.5" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider">{t('dashboard', 'address')}</label>
                <input type="text" value={dAddress} onChange={(e) => setDAddress(e.target.value)} placeholder={t('dashboard', 'addressPlaceholder')} className="mt-1 w-full light-input rounded py-1.5 px-2.5" />
              </div>
              <button
                type="submit"
                disabled={isSubmittingDealer}
                className="w-full bg-[#0052cc] hover:bg-[#0747a6] disabled:bg-blue-300 disabled:cursor-not-allowed text-white font-bold py-2 rounded transition cursor-pointer"
              >
                {isSubmittingDealer ? 'Saving...' : (editDealerId ? 'Update Dealer' : t('dashboard', 'createDealer'))}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          MODAL: RECORD PURCHASE
      ══════════════════════════════════════════════════════════════ */}
      {purchaseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#091e42]/60 backdrop-blur-sm" onClick={() => setPurchaseModalOpen(false)} />
          <div className="relative w-full max-w-md bg-white border border-gray-200 rounded-xl overflow-hidden z-10 shadow-2xl max-h-[90vh] overflow-y-auto mx-4">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-200 bg-[#f4f5f7]">
              <h4 className="text-xs font-bold text-[#091e42] uppercase tracking-wider">{t('dashboard', 'recordBulkPurchaseTitle')}</h4>
              <button onClick={() => setPurchaseModalOpen(false)} className="text-gray-500 hover:text-black font-bold cursor-pointer">×</button>
            </div>
            <form onSubmit={handleRecordPurchaseSubmit} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">{t('dashboard', 'wholesaleDealer')}</label>
                <SearchableSelect
                  options={dealerOptions}
                  value={pDealerId}
                  onChange={(val) => setPDealerId(val)}
                  placeholder={t('dashboard', 'chooseDealer')}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600">{t('dashboard', 'feedProductName')}</label>
                <input type="text" value={pFoodName} onChange={(e) => setPFoodName(e.target.value)} placeholder={t('dashboard', 'feedProductNamePlaceholder')} className="mt-1 w-full light-input rounded-lg py-1.5 px-2.5" required />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-600">{t('dashboard', 'bagsQty')}</label>
                  <input type="number" value={pQty} onChange={(e) => setPQty(e.target.value)} className="mt-1 w-full light-input rounded-lg py-1.5 px-2.5 text-center" required />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600">{t('dashboard', 'buyRateBag')}</label>
                  <input type="number" value={pBuyRate} onChange={(e) => setPBuyRate(e.target.value)} className="mt-1 w-full light-input rounded-lg py-1.5 px-2.5 text-center" required />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600">{t('dashboard', 'sellRateBag')}</label>
                  <input type="number" value={pSellRate} onChange={(e) => setPSellRate(e.target.value)} className="mt-1 w-full light-input rounded-lg py-1.5 px-2.5 text-center" required />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600">{t('dashboard', 'amountPaid')}</label>
                  <input type="number" value={pPaid} onChange={(e) => setPPaid(e.target.value)} className="mt-1 w-full light-input rounded-lg py-1.5 px-2.5 text-center" required />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600">{t('dashboard', 'purchaseDate')}</label>
                <input type="date" value={pDate} onChange={(e) => setPDate(e.target.value)} className="mt-1 w-full light-input rounded-lg py-1.5 px-2.5" required />
              </div>
              <button
                type="submit"
                disabled={isSubmittingPurchase}
                className="w-full bg-[#0052cc] hover:bg-[#0747a6] disabled:bg-blue-300 disabled:cursor-not-allowed text-white font-bold py-2 rounded transition cursor-pointer"
              >
                {isSubmittingPurchase ? 'Recording...' : t('dashboard', 'logBulkPurchase')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          MODAL: ISSUE ADVANCE
      ══════════════════════════════════════════════════════════════ */}
      {advanceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#091e42]/60 backdrop-blur-sm" onClick={() => setAdvanceModalOpen(false)} />
          <div className="relative w-full max-w-md bg-white border border-gray-200 rounded-xl overflow-hidden z-10 shadow-2xl max-h-[90vh] overflow-y-auto mx-4">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-200 bg-[#f4f5f7]">
              <h4 className="text-xs font-bold text-[#091e42] uppercase tracking-wider">{t('dashboard', 'issueAdvance')}</h4>
              <button onClick={() => setAdvanceModalOpen(false)} className="text-gray-500 hover:text-black font-bold cursor-pointer">×</button>
            </div>
            <form onSubmit={handleCreateAdvanceSubmit} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">{t('dashboard', 'selectFarmer')}</label>
                <SearchableSelect
                  options={farmerOptionsForId}
                  value={advCustomerId}
                  onChange={(val) => setAdvCustomerId(val)}
                  placeholder={t('dashboard', 'selectFarmer')}
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600">{t('dashboard', 'originalAmount')} (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={advAmount}
                  onChange={(e) => setAdvAmount(e.target.value)}
                  placeholder="e.g. 5000"
                  className="mt-1 w-full light-input rounded-lg py-1.5 px-2.5"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600">{t('dashboard', 'givenDate')}</label>
                <input
                  type="date"
                  value={advDate}
                  onChange={(e) => setAdvDate(e.target.value)}
                  className="mt-1 w-full light-input rounded-lg py-1.5 px-2.5"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600">{t('dashboard', 'notesOptional')}</label>
                <textarea
                  value={advNotes}
                  onChange={(e) => setAdvNotes(e.target.value)}
                  placeholder="Purpose of advance loan..."
                  rows={3}
                  className="mt-1 w-full light-input rounded-lg py-1.5 px-2.5"
                />
              </div>

              <button type="submit" disabled={advLoading} className="w-full bg-[#0052cc] hover:bg-[#0747a6] disabled:bg-blue-300 text-white font-bold py-2.5 rounded-lg transition shadow-md cursor-pointer">
                {advLoading ? 'Processing...' : t('dashboard', 'saveAdvance')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          MODAL: RECORD REPAYMENT
      ══════════════════════════════════════════════════════════════ */}
      {repaymentModalOpen && selectedAdvance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#091e42]/60 backdrop-blur-sm" onClick={() => setRepaymentModalOpen(false)} />
          <div className="relative w-full max-w-md bg-white border border-gray-200 rounded-xl overflow-hidden z-10 shadow-2xl max-h-[90vh] overflow-y-auto mx-4">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-200 bg-[#f4f5f7]">
              <h4 className="text-xs font-bold text-[#091e42] uppercase tracking-wider">{t('dashboard', 'recordRepaymentTitle')}</h4>
              <button onClick={() => setRepaymentModalOpen(false)} className="text-gray-500 hover:text-black font-bold cursor-pointer">×</button>
            </div>
            <form onSubmit={handleRepaymentSubmit} className="p-5 space-y-4 text-xs">
              <div className="bg-[#deebff] border border-blue-200 rounded-lg p-3 text-xs space-y-1">
                <div className="flex justify-between text-gray-700">
                  <span>{t('dashboard', 'advanceNumber')}:</span>
                  <strong className="font-mono text-[#0052cc]">{selectedAdvance.advanceNumber}</strong>
                </div>
                <div className="flex justify-between text-gray-700">
                  <span>{t('dashboard', 'farmerLabel')}:</span>
                  <strong className="text-[#091e42]">{selectedAdvance.customer?.name}</strong>
                </div>
                <div className="flex justify-between text-[#0747a6] pt-1 border-t border-blue-200">
                  <span>{t('dashboard', 'pendingAmount')}:</span>
                  <strong className="font-mono text-lg text-amber-700">₹{Number(selectedAdvance.pendingAmount || 0).toFixed(2)}</strong>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600">{t('dashboard', 'repaymentAmountLabel')}</label>
                <input
                  type="number"
                  step="0.01"
                  max={Number(selectedAdvance.pendingAmount || 0)}
                  value={repayAmount}
                  onChange={(e) => setRepayAmount(e.target.value)}
                  placeholder={`Max ₹${Number(selectedAdvance.pendingAmount || 0).toFixed(2)}`}
                  className="mt-1 w-full light-input rounded-lg py-1.5 px-2.5"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600">{t('dashboard', 'notesOptional')}</label>
                <textarea
                  value={repayNotes}
                  onChange={(e) => setRepayNotes(e.target.value)}
                  placeholder="Repayment remarks..."
                  rows={3}
                  className="mt-1 w-full light-input rounded-lg py-1.5 px-2.5"
                />
              </div>

              <button type="submit" disabled={advLoading} className="w-full bg-[#0052cc] hover:bg-[#0747a6] disabled:bg-blue-300 text-white font-bold py-2.5 rounded-lg transition shadow-md cursor-pointer">
                {advLoading ? 'Saving...' : t('dashboard', 'saveRepayment')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          MODAL: TRANSACTION HISTORY
      ══════════════════════════════════════════════════════════════ */}
      {historyModalOpen && selectedAdvance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[#091e42]/60 backdrop-blur-sm" onClick={() => setHistoryModalOpen(false)} />
          <div className="relative w-full max-w-lg bg-white border border-gray-200 rounded-xl overflow-hidden z-10 shadow-2xl max-h-[90vh] overflow-y-auto mx-4">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-200 bg-[#f4f5f7]">
              <div>
                <h4 className="text-xs font-bold text-[#091e42] uppercase tracking-wider">{t('dashboard', 'advanceHistoryTitle')}</h4>
                <span className="text-[10px] text-[#0052cc] font-mono font-bold">{selectedAdvance.advanceNumber}</span>
              </div>
              <button onClick={() => setHistoryModalOpen(false)} className="text-gray-500 hover:text-black font-bold cursor-pointer">×</button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-3 bg-gray-50 p-3 rounded-lg border text-center">
                <div>
                  <span className="text-[10px] text-gray-400 font-bold uppercase block">Original</span>
                  <strong className="font-mono text-[#091e42]">₹{Number(selectedAdvance.originalAmount || 0).toFixed(2)}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-gray-400 font-bold uppercase block">Recovered</span>
                  <strong className="font-mono text-green-700">₹{Number(selectedAdvance.recoveredAmount || 0).toFixed(2)}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-gray-400 font-bold uppercase block">Pending</span>
                  <strong className="font-mono text-amber-700">₹{selectedAdvance.pendingAmount.toFixed(2)}</strong>
                </div>
              </div>

              <div>
                <h5 className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-2">Ledger Entries</h5>
                {!selectedAdvance.transactions || selectedAdvance.transactions.length === 0 ? (
                  <div className="text-center py-4 text-gray-400 text-xs bg-gray-50 rounded border">No transaction entries</div>
                ) : (
                  <div className="space-y-2 max-h-[250px] overflow-y-auto pr-1">
                    {selectedAdvance.transactions.map((tx) => (
                      <div key={tx.id} className="p-2.5 bg-gray-50 border border-gray-200 rounded-lg flex justify-between items-center text-xs">
                        <div>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${tx.type === 'ISSUED' ? 'bg-blue-100 text-blue-800' : 'bg-green-100 text-green-800'
                            }`}>
                            {tx.type}
                          </span>
                          <span className="text-[10px] text-gray-400 block mt-1">
                            {tx.createdAt ? new Date(tx.createdAt).toLocaleDateString() : '—'} {tx.notes ? `• ${tx.notes}` : ''}
                          </span>
                        </div>
                        <strong className={`font-mono text-sm ${tx.type === 'ISSUED' ? 'text-[#091e42]' : 'text-green-700'}`}>
                          {tx.type === 'ISSUED' ? '+' : '-'}₹{tx.amount.toFixed(2)}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
          BULK MILK IMPORT MODAL
      ══════════════════════════════════════════════════════════════ */}
      <BulkImportModal
        isOpen={bulkImportOpen}
        onClose={() => setBulkImportOpen(false)}
        farmers={farmers}
        onImportEntry={addCollectionEntry}
        onComplete={() => {
          fetchCollections();
          fetchDashboard();
        }}
      />

      {/* ══════════════════════════════════════════════════════════════
          PRINTABLE RECEIPT / THERMAL SLIP MODAL
      ══════════════════════════════════════════════════════════════ */}
      <ReceiptModal
        isOpen={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
        type={receiptType}
        dairyProfile={profile || user}
        data={receiptData}
      />

      {/* ══════════════════════════════════════════════════════════════
          RATE CHART & HISTORICAL COLLECTION MODALS
      ══════════════════════════════════════════════════════════════ */}
      <CalculationSnapshotModal
        isOpen={Boolean(snapshotEntry)}
        entry={snapshotEntry}
        onClose={() => setSnapshotEntry(null)}
      />

      {/* ══════════════════════════════════════════════════════════════
          FLOATING ASK AI ASSISTANT BUTTON (ALL DASHBOARD SECTIONS)
      ══════════════════════════════════════════════════════════════ */}
      {dbTab !== 'assistant' && (
        <button
          type="button"
          onClick={() => {
            setDbTab('assistant');
            setIsMoreMenuOpen(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          title={t('settings', 'askAiTitle')}
          aria-label={t('settings', 'askAiTitle')}
          className="print:hidden fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-40 group flex flex-col items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-gradient-to-br from-[#0052cc] to-[#2684ff] hover:from-[#0747a6] hover:to-[#0052cc] text-white shadow-lg shadow-blue-600/30 hover:shadow-xl hover:shadow-blue-600/40 hover:scale-105 active:scale-95 transition-all duration-200 cursor-pointer ring-4 ring-white/80"
        >
          <Sparkles className="w-5 h-5 sm:w-6 sm:h-6 group-hover:rotate-12 transition-transform duration-200" />
          <span className="text-[9px] sm:text-[10px] font-bold tracking-tight leading-none mt-0.5">
            {t('settings', 'askAi')}
          </span>
        </button>
      )}

      {/* ══════════════════════════════════════════════════════════════
          MOBILE & TABLET BOTTOM NAVIGATION BAR + "MORE" SHEET
      ══════════════════════════════════════════════════════════════ */}
      {isMoreMenuOpen && (
        <div className="print:hidden fixed inset-0 z-50 lg:hidden flex flex-col justify-end">
          <div
            className="fixed inset-0 bg-[#091e42]/50 backdrop-blur-xs"
            onClick={() => setIsMoreMenuOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('common', 'more')}
            className="relative z-10 bg-white rounded-t-3xl border-t border-[#dfe1e6] shadow-2xl p-5 pb-6 max-h-[82vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#dfe1e6]">
              <div className="flex items-center gap-2.5">
                <img
                  src="/dairyflow-logo.png"
                  alt="DairyFlow logo"
                  className="w-8 h-8 rounded-lg object-cover"
                />
                <div>
                  <p className="text-sm font-bold text-[#091e42] leading-tight">
                    {user?.dairyName || 'DairyFlow'}
                  </p>
                  <p className="text-[11px] text-[#505f79]">
                    {user?.village || '—'}, {user?.district || '—'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label={t('common', 'close')}
                onClick={() => setIsMoreMenuOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-gray-100 hover:bg-gray-200 text-[#091e42] transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {moreMobileNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = dbTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setDbTab(item.id as any);
                      setIsMoreMenuOpen(false);
                    }}
                    className={`min-h-[48px] flex items-center gap-3 px-4 py-3 rounded-xl border text-sm font-semibold transition cursor-pointer text-left ${
                      isActive
                        ? 'bg-[#deebff] border-[#0052cc] text-[#0052cc]'
                        : 'bg-[#fafbfc] border-[#dfe1e6] text-[#091e42] hover:bg-gray-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 pt-4 border-t border-[#dfe1e6] grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  setView('landing');
                }}
                className="min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-[#dfe1e6] text-xs font-semibold text-[#505f79] hover:bg-gray-50 transition cursor-pointer"
              >
                <Home className="w-4 h-4" />
                {t('dashboard', 'landingView')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  logout();
                  setView('landing');
                }}
                className="min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50/70 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                {t('dashboard', 'logOut')}
              </button>
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Mobile and tablet dashboard navigation"
        className="print:hidden lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#dfe1e6] shadow-[0_-4px_20px_rgba(9,30,66,0.08)]"
      >
        <div className="grid grid-cols-5 items-stretch max-w-3xl mx-auto">
          {primaryMobileNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = dbTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setDbTab(item.id as any);
                  setIsMoreMenuOpen(false);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`min-h-[58px] flex flex-col items-center justify-center gap-1 px-1 py-1.5 transition cursor-pointer ${
                  isActive
                    ? 'text-[#0052cc] font-bold bg-[#deebff]/45 border-t-2 border-t-[#0052cc]'
                    : 'text-[#505f79] hover:text-[#091e42] font-medium'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="text-[10px] sm:text-[11px] leading-tight truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setIsMoreMenuOpen((prev) => !prev)}
            aria-expanded={isMoreMenuOpen}
            aria-haspopup="dialog"
            className={`min-h-[58px] flex flex-col items-center justify-center gap-1 px-1 py-1.5 transition cursor-pointer ${
              isMoreMenuOpen || isMoreTabActive
                ? 'text-[#0052cc] font-bold bg-[#deebff]/45 border-t-2 border-t-[#0052cc]'
                : 'text-[#505f79] hover:text-[#091e42] font-medium'
            }`}
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            <span className="text-[10px] sm:text-[11px] leading-tight truncate max-w-full">
              {t('common', 'more')}
            </span>
          </button>
        </div>
      </nav>

    </div>
  </div>
  );
}
