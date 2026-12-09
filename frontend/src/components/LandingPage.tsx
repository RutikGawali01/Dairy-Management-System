import { useState, useEffect } from 'react';
import { useUIStore, useAuthStore, useTranslation } from '../store';
import LanguageSelector from './LanguageSelector';
import { 
  Milk, 
  Users, 
  ShoppingBag, 
  ArrowRight, 
  CheckCircle2, 
  Calculator, 
  Menu,
  X,
  CreditCard,
  Coins,
  Bot,
  FileSpreadsheet,
  ShieldCheck,
  Sparkles,
  LayoutDashboard,
  AlertCircle,
  ArrowDown,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

interface FeatureSolutionItem {
  id: string;
  tag: string;
  title: string;
  problem: string;
  solution: string;
  icon: typeof Milk;
}

interface WorkflowStepItem {
  step: string;
  title: string;
  subtitle: string;
  problemSolved: string;
  points: string[];
  screenshot: string;
  screenshotAlt: string;
}

export default function LandingPage() {
  const setView = useUIStore((state) => state.setView);
  const setAuthModal = useUIStore((state) => state.setAuthModal);
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const initialize = useAuthStore((state) => state.initialize);
  const { t } = useTranslation();

  const featureSolutions: FeatureSolutionItem[] = [
    {
      id: 'milk',
      tag: t('landingShowcase', 'milkTag'),
      title: t('landingShowcase', 'milkTitle'),
      problem: t('landingShowcase', 'milkProblem'),
      solution: t('landingShowcase', 'milkSolution'),
      icon: Milk,
    },
    {
      id: 'rates',
      tag: t('landingShowcase', 'ratesTag'),
      title: t('landingShowcase', 'ratesTitle'),
      problem: t('landingShowcase', 'ratesProblem'),
      solution: t('landingShowcase', 'ratesSolution'),
      icon: FileSpreadsheet,
    },
    {
      id: 'farmers',
      tag: t('landingShowcase', 'farmersTag'),
      title: t('landingShowcase', 'farmersTitle'),
      problem: t('landingShowcase', 'farmersProblem'),
      solution: t('landingShowcase', 'farmersSolution'),
      icon: Users,
    },
    {
      id: 'feed',
      tag: t('landingShowcase', 'feedTag'),
      title: t('landingShowcase', 'feedTitle'),
      problem: t('landingShowcase', 'feedProblem'),
      solution: t('landingShowcase', 'feedSolution'),
      icon: ShoppingBag,
    },
    {
      id: 'billing',
      tag: t('landingShowcase', 'billingTag'),
      title: t('landingShowcase', 'billingTitle'),
      problem: t('landingShowcase', 'billingProblem'),
      solution: t('landingShowcase', 'billingSolution'),
      icon: CreditCard,
    },
    {
      id: 'assistant',
      tag: t('landingShowcase', 'assistantTag'),
      title: t('landingShowcase', 'assistantTitle'),
      problem: t('landingShowcase', 'assistantProblem'),
      solution: t('landingShowcase', 'assistantSolution'),
      icon: Bot,
    },
  ];

  const howItWorksSteps: WorkflowStepItem[] = [
    {
      step: '01',
      title: t('landingShowcase', 'step1Title'),
      subtitle: t('landingShowcase', 'step1Subtitle'),
      problemSolved: t('landingShowcase', 'step1Problem'),
      points: [
        t('landingShowcase', 'step1Point1'),
        t('landingShowcase', 'step1Point2'),
        t('landingShowcase', 'step1Point3'),
      ],
      screenshot: '/screenshots/rates-desktop.png',
      screenshotAlt: t('landingShowcase', 'step1Alt'),
    },
    {
      step: '02',
      title: t('landingShowcase', 'step2Title'),
      subtitle: t('landingShowcase', 'step2Subtitle'),
      problemSolved: t('landingShowcase', 'step2Problem'),
      points: [
        t('landingShowcase', 'step2Point1'),
        t('landingShowcase', 'step2Point2'),
        t('landingShowcase', 'step2Point3'),
      ],
      screenshot: '/screenshots/milk-desktop.png',
      screenshotAlt: t('landingShowcase', 'step2Alt'),
    },
    {
      step: '03',
      title: t('landingShowcase', 'step3Title'),
      subtitle: t('landingShowcase', 'step3Subtitle'),
      problemSolved: t('landingShowcase', 'step3Problem'),
      points: [
        t('landingShowcase', 'step3Point1'),
        t('landingShowcase', 'step3Point2'),
        t('landingShowcase', 'step3Point3'),
      ],
      screenshot: '/screenshots/billing-desktop.png',
      screenshotAlt: t('landingShowcase', 'step3Alt'),
    },
  ];

  const galleryScreens = [
    { id: 'overview', label: t('landingShowcase', 'screenOverviewLabel'), src: '/screenshots/overview-desktop.png', caption: t('landingShowcase', 'screenOverviewCaption') },
    { id: 'milk', label: t('landingShowcase', 'screenMilkLabel'), src: '/screenshots/milk-desktop.png', caption: t('landingShowcase', 'screenMilkCaption') },
    { id: 'rates', label: t('landingShowcase', 'screenRatesLabel'), src: '/screenshots/rates-desktop.png', caption: t('landingShowcase', 'screenRatesCaption') },
    { id: 'farmers', label: t('landingShowcase', 'screenFarmersLabel'), src: '/screenshots/farmers-desktop.png', caption: t('landingShowcase', 'screenFarmersCaption') },
    { id: 'feed', label: t('landingShowcase', 'screenFeedLabel'), src: '/screenshots/feed-desktop.png', caption: t('landingShowcase', 'screenFeedCaption') },
    { id: 'advances', label: t('landingShowcase', 'screenAdvancesLabel'), src: '/screenshots/advances-desktop.png', caption: t('landingShowcase', 'screenAdvancesCaption') },
    { id: 'billing', label: t('landingShowcase', 'screenBillingLabel'), src: '/screenshots/billing-desktop.png', caption: t('landingShowcase', 'screenBillingCaption') },
    { id: 'assistant', label: t('landingShowcase', 'screenAssistantLabel'), src: '/screenshots/assistant-desktop.png', caption: t('landingShowcase', 'screenAssistantCaption') },
  ];

  const [activeTab, setActiveTab] = useState<'collection' | 'farmers' | 'feed'>('collection');
  const [activeStep, setActiveStep] = useState(0);
  const [activeGallery, setActiveGallery] = useState(0);
  const [featureSlide, setFeatureSlide] = useState(0);
  const [visibleSlides, setVisibleSlides] = useState(3);
  const [isSliderPaused, setIsSliderPaused] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const maxFeatureSlide = Math.max(0, featureSolutions.length - visibleSlides);

  useEffect(() => {
    const updateVisibleSlides = () => {
      if (window.innerWidth >= 1024) {
        setVisibleSlides(3);
      } else if (window.innerWidth >= 768) {
        setVisibleSlides(2);
      } else {
        setVisibleSlides(1);
      }
    };
    updateVisibleSlides();
    window.addEventListener('resize', updateVisibleSlides);
    return () => window.removeEventListener('resize', updateVisibleSlides);
  }, []);

  useEffect(() => {
    setFeatureSlide((prev) => Math.min(prev, maxFeatureSlide));
  }, [maxFeatureSlide]);

  useEffect(() => {
    if (isSliderPaused || maxFeatureSlide === 0) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setFeatureSlide((prev) => (prev >= maxFeatureSlide ? 0 : prev + 1));
    }, 5000);
    return () => window.clearInterval(timer);
  }, [isSliderPaused, maxFeatureSlide]);

  // Initialize auth state from local storage on mount
  useEffect(() => {
    initialize();
  }, []);

  // Mock states for interactive sections on the landing page
  const [demoFat, setDemoFat] = useState(4.2);
  const [demoSnf, setDemoSnf] = useState(8.7);
  const [demoQty, setDemoQty] = useState(12.5);
  const [demoMilkType, setDemoMilkType] = useState<'COW' | 'BUFFALO'>('COW');

  const rate = demoMilkType === 'BUFFALO' ? 58.5 : 38.5;
  const demoTotal = Number((demoQty * rate).toFixed(2));

  // Feature tab configurations
  const tabs = [
    { id: 'collection', label: t('landing', 'demoTabCollection'), icon: Milk },
    { id: 'farmers', label: t('landing', 'demoTabFarmers'), icon: Users },
    { id: 'feed', label: t('landing', 'demoTabFeed'), icon: ShoppingBag },
  ];

  return (
    <div className="min-h-screen bg-white font-sans text-[#091e42]">
      
      {/* ─────────────────────────────────────────────────────────────
          GLOBAL HEADER (Atlassian Light Navigation)
          ───────────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-50 bg-white border-b border-[#dfe1e6]/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            
            {/* Left Side: Logo & Main Navigation */}
            <div className="flex items-center gap-8">
              <a href="#" className="flex items-center gap-2 text-[#091e42] font-display text-xl font-bold tracking-tight">
                <div className="w-9 h-9 rounded-xl bg-[#0052cc] flex items-center justify-center shadow-md">
                  <Milk className="w-5 h-5 text-white" />
                </div>
                <span>Dairy<span className="text-[#0065ff]">Flow</span></span>
              </a>

              {/* Desktop Nav Links */}
              <nav className="hidden lg:flex items-center gap-6">
                <a
                  href="#features-section"
                  className="text-sm font-semibold text-[#505f79] hover:text-[#091e42] transition"
                >
                  {t('nav', 'features')}
                </a>
                <a
                  href="#how-it-works"
                  className="text-sm font-semibold text-[#505f79] hover:text-[#091e42] transition"
                >
                  {t('landingShowcase', 'seeHowItWorks')}
                </a>
                <a
                  href="#demo-section"
                  className="text-sm font-semibold text-[#505f79] hover:text-[#091e42] transition"
                >
                  {t('landing', 'seeDemo')}
                </a>
              </nav>
            </div>

            {/* Right Side: Language, Profile/CTA */}
            <div className="hidden lg:flex items-center gap-3">
              {/* Language Switcher */}
              <LanguageSelector variant="light" />

              {user ? (
                <div className="flex items-center gap-3">
                  <button 
                    onClick={() => setView('dashboard')}
                    className="bg-[#0052cc] hover:bg-[#0747a6] text-white font-semibold text-xs px-4 py-2 rounded-lg transition shadow-md shadow-brand-500/10 cursor-pointer"
                  >
                    {t('nav', 'dashboard')}
                  </button>
                  <button 
                    onClick={logout}
                    className="border border-[#dfe1e6] hover:bg-gray-50 text-gray-500 hover:text-[#091e42] text-xs px-3 py-2 rounded-lg transition cursor-pointer"
                  >
                    {t('nav', 'logout')}
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => setAuthModal(true, 'login')}
                    className="text-xs font-bold text-[#505f79] hover:text-[#091e42] px-3 py-2 transition cursor-pointer"
                  >
                    {t('nav', 'signIn')}
                  </button>
                  <button 
                    onClick={() => setAuthModal(true, 'register')}
                    className="bg-[#0052cc] hover:bg-[#0747a6] text-white font-bold text-xs px-4 py-2 rounded-lg transition shadow-md cursor-pointer"
                  >
                    {t('nav', 'getStarted')}
                  </button>
                </div>
              )}
            </div>

            {/* Mobile Burger Menu Button & Lang Selector */}
            <div className="flex items-center lg:hidden gap-2">
              <LanguageSelector variant="light" />
              <button 
                onClick={() => setAuthModal(true, 'register')}
                className="bg-[#0052cc] text-white text-xs px-3 py-1.5 rounded-lg font-bold transition cursor-pointer"
              >
                {t('auth', 'signUp')}
              </button>
              <button
                type="button"
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="p-1.5 rounded-lg border border-[#dfe1e6] text-gray-500 hover:bg-gray-50 transition cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>

          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-b border-[#dfe1e6] bg-[#fafbfc] px-4 pt-2 pb-6 space-y-3 shadow-md">
            <a
              href="#features-section"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm text-[#505f79] hover:text-[#091e42] font-semibold"
            >
              {t('nav', 'features')}
            </a>
            <a
              href="#how-it-works"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm text-[#505f79] hover:text-[#091e42] font-semibold"
            >
              {t('landingShowcase', 'seeHowItWorks')}
            </a>
            <a
              href="#demo-section"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm text-[#505f79] hover:text-[#091e42] font-semibold"
            >
              {t('landing', 'seeDemo')}
            </a>
            {user ? (
              <div className="pt-2 flex flex-col gap-2">
                <button 
                  onClick={() => { setView('dashboard'); setMobileMenuOpen(false); }}
                  className="bg-[#0052cc] text-center text-white py-2 rounded-lg text-sm font-semibold"
                >
                  {t('nav', 'dashboard')}
                </button>
                <button 
                  onClick={() => { logout(); setMobileMenuOpen(false); }}
                  className="border border-[#dfe1e6] text-center text-gray-500 py-2 rounded-lg text-sm"
                >
                  {t('nav', 'logout')}
                </button>
              </div>
            ) : (
              <div className="pt-2 flex flex-col gap-2">
                <button 
                  onClick={() => { setAuthModal(true, 'login'); setMobileMenuOpen(false); }}
                  className="border border-[#dfe1e6] text-center text-[#505f79] py-2 rounded-lg text-sm font-semibold"
                >
                  {t('nav', 'signIn')}
                </button>
                <button 
                  onClick={() => { setAuthModal(true, 'register'); setMobileMenuOpen(false); }}
                  className="bg-[#0052cc] text-center text-white py-2 rounded-lg text-sm font-semibold"
                >
                  {t('nav', 'getStarted')}
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      <main>
      {/* ─────────────────────────────────────────────────────────────
          HERO SECTION
          ───────────────────────────────────────────────────────────── */}
      <section className="relative overflow-x-hidden pt-14 pb-16 md:pt-20 md:pb-24 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center bg-white">
        
        {/* Soft background glow */}
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[500px] h-[300px] bg-blue-500/5 rounded-full blur-[120px] pointer-events-none" />

        {/* Small floating badge */}
        <div className="inline-flex items-center gap-1.5 bg-[#deebff] border border-blue-100 px-3.5 py-1 rounded-full text-[#0747a6] text-xs font-bold tracking-wide mb-6">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#0052cc]" /> {t('landing', 'heroBadge')}
        </div>

        {/* Big Headline */}
        <h1 className="text-4xl sm:text-5xl md:text-6xl font-display font-extrabold tracking-tight text-[#091e42] max-w-4xl mx-auto leading-[1.1]">
          {t('landing', 'heroTitle1')} <br />
          <span className="text-[#0052cc]">
            {t('landing', 'heroTitleHighlight')}
          </span>
        </h1>

        {/* Subtitle */}
        <p className="mt-6 text-base sm:text-lg md:text-xl text-[#505f79] max-w-2xl mx-auto font-normal leading-relaxed">
          {t('landing', 'heroSubtitle')}
        </p>

        {/* CTA Buttons */}
        <div className="mt-10 flex flex-col sm:flex-row justify-center items-center gap-4">
          <button 
            onClick={() => setAuthModal(true, 'register')}
            className="w-full sm:w-auto bg-[#0052cc] hover:bg-[#0747a6] text-white font-bold text-sm px-8 py-3.5 rounded-xl transition shadow-lg shadow-brand-500/10 flex items-center justify-center gap-2 group cursor-pointer"
          >
            {t('landing', 'getStartedFree')}
            <ArrowRight className="w-4 h-4 text-white group-hover:translate-x-1 transition" />
          </button>
          
          <button 
            onClick={() => {
              const el = document.getElementById('how-it-works');
              el?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="w-full sm:w-auto border border-[#dfe1e6] hover:bg-gray-50 text-[#091e42] font-semibold text-sm px-8 py-3.5 rounded-xl transition cursor-pointer"
          >
            {t('landingShowcase', 'seeHowItWorks')}
          </button>
        </div>

        <p className="mt-4 text-xs font-medium text-[#505f79]">
          {t('landing', 'noCcRequired')}
        </p>

        {/* Hero Live Dashboard Preview */}
        <div className="mt-12 max-w-5xl mx-auto rounded-2xl border border-[#dfe1e6] bg-[#fafbfc] shadow-2xl shadow-blue-950/10 overflow-hidden text-left">
          <div className="flex items-center justify-between px-4 py-2.5 bg-white border-b border-[#dfe1e6]">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
              <span className="ml-2 text-xs font-semibold text-[#505f79]">{t('landingShowcase', 'workspaceLiveOverview')}</span>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-bold text-[#0747a6] bg-[#deebff] px-2.5 py-0.5 rounded-full">
              <LayoutDashboard className="w-3 h-3" /> {t('landingShowcase', 'realProductionDashboard')}
            </span>
          </div>
          <img
            src="/screenshots/overview-desktop.png"
            alt={t('landingShowcase', 'heroPreviewAlt')}
            className="w-full h-auto block object-cover"
          />
        </div>
      </section>

      {/* ─────────────────────────────────────────────────────────────
          INTERACTIVE TABS WORKSPACE (Light Theme matching image)
          ───────────────────────────────────────────────────────────── */}
      <section id="demo-section" className="scroll-mt-16 py-12 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 bg-white">
        
        {/* The Capsule Tab bar (exactly matches screenshot capsule) */}
        <div className="flex justify-center mb-10">
          <div className="inline-flex max-w-full overflow-x-auto tab-capsule-bar p-1.5 rounded-full shadow-md">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-bold tracking-wide transition-all duration-200 cursor-pointer ${
                    isActive 
                      ? 'tab-btn-active' 
                      : 'tab-btn-inactive'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Tab Panel Screen Mockup */}
        <div className="light-panel rounded-2xl overflow-hidden shadow-2xl relative">
          
          {/* Header Bar decoration of the mockup window */}
          <div className="bg-[#f4f5f7] px-4 py-3 border-b border-[#dfe1e6] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-red-400" />
              <div className="w-3 h-3 rounded-full bg-yellow-400" />
              <div className="w-3 h-3 rounded-full bg-green-400" />
              <span className="text-[10px] text-gray-400 font-mono ml-4">workspace://dairyflow-dashboard/client</span>
            </div>
            <div className="text-[10px] bg-[#deebff] text-[#0747a6] font-bold px-2 py-0.5 rounded border border-blue-100">
              {t('landing', 'liveMockup')}
            </div>
          </div>

          <div className="p-6 md:p-8 bg-[#fafbfc]">
            
            {/* 1. MILK COLLECTION TAB PREVIEW */}
            {activeTab === 'collection' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                
                {/* Left explanation */}
                <div className="lg:col-span-5 space-y-4">
                  <h3 className="text-2xl font-display font-bold text-[#091e42] leading-snug">
                    {t('landing', 'recordMilkIntakeTitle')}
                  </h3>
                  <p className="text-sm text-gray-500 leading-relaxed font-medium">
                    {t('landing', 'recordMilkIntakeDesc')}
                  </p>
                  <ul className="space-y-2 text-xs text-gray-500">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                      <span>{t('landing', 'shiftSupport')}</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                      <span>{t('landing', 'fatValidationWarning')}</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                      <span>{t('landing', 'printReceipts')}</span>
                    </li>
                  </ul>
                </div>

                {/* Right Interactive Component */}
                <div className="lg:col-span-7 bg-white border border-[#dfe1e6] rounded-xl p-5 shadow-lg">
                  <div className="flex items-center justify-between pb-3 border-b border-gray-100 mb-4">
                    <div className="text-xs font-bold text-[#091e42] uppercase tracking-wider flex items-center gap-1.5">
                      <Calculator className="w-3.5 h-3.5 text-[#0052cc]" /> {t('landing', 'collectionCalculator')}
                    </div>
                    <div className="text-[10px] text-gray-500 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-green-500" /> ₹{rate.toFixed(2)}/L
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider">{t('landing', 'milkType')}</label>
                      <select 
                        aria-label="Demo milk type"
                        value={demoMilkType} 
                        onChange={(e) => setDemoMilkType(e.target.value as any)}
                        className="mt-1 w-full bg-[#fafbfc] border border-[#dfe1e6] rounded-lg text-xs py-2 px-2.5 text-[#091e42] font-semibold outline-none focus:border-brand-500 transition"
                      >
                        <option value="COW">{t('landing', 'cow')}</option>
                        <option value="BUFFALO">{t('landing', 'buffalo')}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider">{t('landing', 'quantityLitres')}</label>
                      <input 
                        type="number" 
                        aria-label="Demo milk quantity in liters"
                        value={demoQty} 
                        onChange={(e) => setDemoQty(Number(e.target.value))}
                        className="mt-1 w-full light-input rounded-lg text-xs py-1.5 px-2.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider">{t('landing', 'fatPercent')}</label>
                      <input 
                        type="number" 
                        aria-label="Demo milk fat percentage"
                        step="0.1" 
                        value={demoFat} 
                        onChange={(e) => setDemoFat(Number(e.target.value))}
                        className="mt-1 w-full light-input rounded-lg text-xs py-1.5 px-2.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider">{t('landing', 'snfPercent')}</label>
                      <input 
                        type="number" 
                        aria-label="Demo milk SNF percentage"
                        step="0.1" 
                        value={demoSnf} 
                        onChange={(e) => setDemoSnf(Number(e.target.value))}
                        className="mt-1 w-full light-input rounded-lg text-xs py-1.5 px-2.5"
                      />
                    </div>
                  </div>

                  {/* Pricing Result */}
                  <div className="mt-5 bg-[#deebff] border border-blue-200 rounded-lg p-3.5 flex items-center justify-between text-[#0747a6]">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider block">{t('landing', 'computedPrice')}</span>
                      <span className="text-lg font-bold text-[#091e42]">₹{rate.toFixed(2)} <span className="text-xs text-gray-500 font-normal">{t('landing', 'perLitre')}</span></span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] font-bold uppercase tracking-wider block">{t('landing', 'totalPayout')}</span>
                      <span className="text-xl font-black text-[#0052cc]">₹{demoTotal.toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 2. FARMERS TAB PREVIEW */}
            {activeTab === 'farmers' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                
                {/* Left explanation */}
                <div className="lg:col-span-5 space-y-4">
                  <h3 className="text-2xl font-display font-bold text-[#091e42] leading-snug">
                    {t('landing', 'farmerDirectoryTitle')}
                  </h3>
                  <p className="text-sm text-gray-500 leading-relaxed font-medium">
                    {t('landing', 'farmerDirectoryDesc')}
                  </p>
                  <ul className="space-y-2 text-xs text-gray-500">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                      <span>{t('landing', 'checkOutstandingAdvance')}</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                      <span>{t('landing', 'toggleActiveStatus')}</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                      <span>{t('landing', 'integratedLedger')}</span>
                    </li>
                  </ul>
                </div>

                {/* Right Mock List */}
                <div className="lg:col-span-7 bg-white border border-[#dfe1e6] rounded-xl p-4 shadow-lg">
                  <div className="flex items-center justify-between pb-3 border-b border-gray-100 mb-3">
                    <div className="text-xs font-bold text-[#091e42] uppercase tracking-wider flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#0052cc]" /> {t('landing', 'farmersLedgerView')}
                    </div>
                  </div>

                  <div className="space-y-2.5 max-h-[260px] overflow-y-auto">
                    {[
                      { code: 101, name: 'Ramesh Patil', milk: 'COW', advance: 1200, status: 'Active' },
                      { code: 102, name: 'Suresh Deshmukh', milk: 'BUFFALO', advance: 0, status: 'Active' },
                      { code: 103, name: 'Vitthal Jadhav', milk: 'COW', advance: 4500, status: 'Active' },
                    ].map((f) => (
                      <div key={f.code} className="bg-white border border-gray-200 rounded-lg p-3 flex items-center justify-between text-xs hover:border-gray-400 transition">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-[#deebff] flex items-center justify-center font-bold text-[#0052cc]">
                            {f.code}
                          </div>
                          <div>
                            <span className="font-bold text-[#091e42] block">{f.name}</span>
                            <span className="text-[10px] text-gray-500 font-semibold uppercase">{t('landing', 'prefers')}: {f.milk}</span>
                          </div>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-gray-400 block font-bold">{t('landing', 'advanceBalance')}</span>
                          <span className={`font-bold ${f.advance > 1000 ? 'text-red-600' : 'text-gray-700'}`}>
                            ₹{f.advance.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

              </div>
            )}

            {/* 3. FEED TAB PREVIEW */}
            {activeTab === 'feed' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                
                {/* Left explanation */}
                <div className="lg:col-span-5 space-y-4">
                  <h3 className="text-2xl font-display font-bold text-[#091e42] leading-snug">
                    {t('landing', 'feedInventoryTitle')}
                  </h3>
                  <p className="text-sm text-gray-500 leading-relaxed font-medium">
                    {t('landing', 'feedInventoryDesc')}
                  </p>
                  <ul className="space-y-2 text-xs text-gray-500">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                      <span>{t('landing', 'trackBulkInventory')}</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                      <span>{t('landing', 'recordCustomerFeed')}</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />
                      <span>{t('landing', 'linkedWithAccounts')}</span>
                    </li>
                  </ul>
                </div>

                {/* Right Mock Sales Input */}
                <div className="lg:col-span-7 bg-white border border-[#dfe1e6] rounded-xl p-4 shadow-lg">
                  <div className="flex items-center justify-between pb-3 border-b border-gray-150 mb-3">
                    <div className="text-xs font-bold text-[#091e42] uppercase tracking-wider flex items-center gap-1.5">
                      <ShoppingBag className="w-3.5 h-3.5 text-[#0052cc]" /> {t('landing', 'bookFeedSale')}
                    </div>
                    <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">{t('landing', 'stockLeft')}: 82 Bags left</span>
                  </div>

                  <div className="space-y-3.5 text-xs">
                    <div>
                      <span className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider">{t('landing', 'itemName')}</span>
                      <span className="block mt-1 font-semibold text-[#091e42] bg-[#fafbfc] border border-[#dfe1e6] rounded-lg p-2">
                        Kapila Super Feed (50kg Bag)
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <span className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider">{t('landing', 'quantity')}</span>
                        <span className="block mt-1 font-bold text-[#091e42] bg-[#fafbfc] border border-[#dfe1e6] rounded-lg p-1.5 text-center">
                          2 Bags
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider">{t('landing', 'pricePerBag')}</span>
                        <span className="block mt-1 font-bold text-[#091e42] bg-[#fafbfc] border border-[#dfe1e6] rounded-lg p-1.5 text-center">
                          ₹1,600.00
                        </span>
                      </div>
                    </div>

                    <div className="border-t border-gray-200 pt-3 flex items-center justify-between text-xs font-semibold">
                      <div>
                        <span className="text-[10px] text-gray-400 block font-bold uppercase">{t('landing', 'chargedToLedger')}</span>
                        <span className="text-xs text-red-500 font-bold">{t('landing', 'yesAutoDeduct')}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-gray-400 block font-bold uppercase">{t('landing', 'totalSale')}</span>
                        <span className="text-base font-extrabold text-[#091e42]">₹3,200.00</span>
                      </div>
                    </div>
                  </div>
                </div>

              </div>
            )}

          </div>
        </div>

      </section>

      {/* ─────────────────────────────────────────────────────────────
          PROBLEM -> SOLUTION FEATURE SHOWCASE (Real Dairy Challenges)
          ───────────────────────────────────────────────────────────── */}
      <section id="features-section" className="scroll-mt-16 py-20 bg-[#fafbfc] border-t border-[#dfe1e6]/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14">
            <div className="inline-flex items-center gap-1.5 bg-[#deebff] text-[#0747a6] text-xs font-bold px-3 py-1 rounded-full mb-4">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0052cc]" /> {t('landingShowcase', 'featuresBadge')}
            </div>
            <h2 className="text-3xl sm:text-4xl font-display font-bold text-[#091e42]">
              {t('landingShowcase', 'featuresTitle')}
            </h2>
            <p className="mt-4 text-sm sm:text-base text-[#505f79] font-medium">
              {t('landingShowcase', 'featuresSubtitle')}
            </p>
          </div>

          {/* Quick Module Pill Selector + Arrow Controls */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-6">
            <div className="flex flex-wrap justify-center sm:justify-start gap-2">
              {featureSolutions.map((item, idx) => {
                const targetSlide = Math.min(idx, maxFeatureSlide);
                const isInView = idx >= featureSlide && idx < featureSlide + visibleSlides;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFeatureSlide(targetSlide)}
                    aria-pressed={isInView}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all duration-200 cursor-pointer ${
                      isInView
                        ? 'bg-[#0052cc] text-white shadow-sm'
                        : 'bg-white border border-[#dfe1e6] text-[#42526e] hover:border-[#0052cc]/40 hover:text-[#091e42]'
                    }`}
                  >
                    0{idx + 1} · {item.tag}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                aria-label="Previous solution slide"
                onClick={() => setFeatureSlide((prev) => (prev <= 0 ? maxFeatureSlide : prev - 1))}
                className="w-10 h-10 rounded-full bg-white border border-[#dfe1e6] hover:border-[#0052cc] hover:text-[#0052cc] text-[#091e42] flex items-center justify-center shadow-sm transition cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next solution slide"
                onClick={() => setFeatureSlide((prev) => (prev >= maxFeatureSlide ? 0 : prev + 1))}
                className="w-10 h-10 rounded-full bg-white border border-[#dfe1e6] hover:border-[#0052cc] hover:text-[#0052cc] text-[#091e42] flex items-center justify-center shadow-sm transition cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Animated Horizontal Slider Viewport */}
          <div
            className="overflow-hidden -mx-3 py-2"
            onMouseEnter={() => setIsSliderPaused(true)}
            onMouseLeave={() => setIsSliderPaused(false)}
            onFocusCapture={() => setIsSliderPaused(true)}
            onBlurCapture={() => setIsSliderPaused(false)}
            role="region"
            aria-roledescription="carousel"
            aria-label={t('landingShowcase', 'featuresTitle')}
          >
            <div
              className="flex transition-transform duration-500 ease-out will-change-transform"
              style={{ transform: `translateX(-${(featureSlide * 100) / visibleSlides}%)` }}
            >
              {featureSolutions.map((item, idx) => {
                const Icon = item.icon;
                const isActiveCard = idx >= featureSlide && idx < featureSlide + visibleSlides;
                return (
                  <div
                    key={item.id}
                    className="shrink-0 px-3"
                    style={{ flex: `0 0 ${100 / visibleSlides}%` }}
                  >
                    <article
                      className={`group h-full bg-white border rounded-2xl p-6 shadow-sm hover:shadow-xl hover:border-[#0052cc]/40 hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between ${
                        isActiveCard ? 'border-[#dfe1e6] opacity-100 scale-100' : 'border-[#dfe1e6]/70 opacity-85 scale-[0.98]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-3 mb-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-10 h-10 rounded-xl bg-[#deebff] text-[#0052cc] flex items-center justify-center shrink-0 group-hover:bg-[#0052cc] group-hover:text-white group-hover:scale-105 transition-all duration-300">
                              <Icon className="w-5 h-5" />
                            </div>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[#0747a6]">
                              {item.tag}
                            </span>
                          </div>
                          <span className="text-xs font-extrabold text-[#dfe1e6] group-hover:text-[#0052cc]/40 transition-colors">
                            0{idx + 1}
                          </span>
                        </div>

                        <h3 className="text-lg font-bold text-[#091e42] font-display mb-5 leading-snug">
                          {item.title}
                        </h3>
                      </div>

                      <div className="space-y-2.5">
                        <div className="rounded-xl border border-rose-100 border-l-4 border-l-rose-400 bg-rose-50/50 p-3.5 transition-colors group-hover:bg-rose-50/80">
                          <div className="flex items-center gap-1.5 mb-1">
                            <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                            <p className="font-bold text-rose-800 uppercase tracking-wider text-[10px]">
                              {t('landingShowcase', 'problemSolvedLabel')}
                            </p>
                          </div>
                          <p className="text-xs text-[#42526e] font-medium leading-relaxed">
                            {item.problem}
                          </p>
                        </div>

                        <div className="flex justify-center -my-1">
                          <span className="w-6 h-6 rounded-full bg-[#fafbfc] border border-[#dfe1e6] flex items-center justify-center text-[#0052cc] group-hover:translate-y-0.5 transition-transform duration-300">
                            <ArrowDown className="w-3 h-3" />
                          </span>
                        </div>

                        <div className="rounded-xl border border-emerald-100 border-l-4 border-l-emerald-500 bg-emerald-50/50 p-3.5 transition-colors group-hover:bg-emerald-50/80">
                          <div className="flex items-center gap-1.5 mb-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <p className="font-bold text-emerald-800 uppercase tracking-wider text-[10px]">
                              {t('landingShowcase', 'howSolvesLabel')}
                            </p>
                          </div>
                          <p className="text-xs text-[#091e42] font-medium leading-relaxed">
                            {item.solution}
                          </p>
                        </div>
                      </div>
                    </article>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Slider Progress Dots */}
          <div className="mt-6 flex items-center justify-center gap-2">
            {Array.from({ length: maxFeatureSlide + 1 }).map((_, dotIdx) => (
              <button
                key={dotIdx}
                type="button"
                aria-label={`Go to slide ${dotIdx + 1}`}
                aria-pressed={featureSlide === dotIdx}
                onClick={() => setFeatureSlide(dotIdx)}
                className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                  featureSlide === dotIdx
                    ? 'w-7 bg-[#0052cc]'
                    : 'w-2 bg-[#dfe1e6] hover:bg-[#505f79]'
                }`}
              />
            ))}
          </div>
        </div>
      </section>

      {/* ─────────────────────────────────────────────────────────────
          HOW IT WORKS (Step-by-step Workflow + Dashboard Tour)
          ───────────────────────────────────────────────────────────── */}
      <section id="how-it-works" className="scroll-mt-16 py-20 bg-white border-t border-[#dfe1e6]/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-12">
            <div className="inline-flex items-center gap-1.5 bg-[#deebff] text-[#0747a6] text-xs font-bold px-3 py-1 rounded-full mb-4">
              <Sparkles className="w-3.5 h-3.5 text-[#0052cc]" /> {t('landingShowcase', 'workflowBadge')}
            </div>
            <h2 className="text-3xl sm:text-4xl font-display font-bold text-[#091e42]">
              {t('landingShowcase', 'workflowTitle')}
            </h2>
            <p className="mt-4 text-sm sm:text-base text-[#505f79] font-medium">
              {t('landingShowcase', 'workflowSubtitle')}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Steps List */}
            <div className="lg:col-span-5 space-y-4">
              {howItWorksSteps.map((stepItem, idx) => {
                const isSelected = activeStep === idx;
                return (
                  <button
                    key={stepItem.step}
                    type="button"
                    onClick={() => setActiveStep(idx)}
                    aria-pressed={isSelected}
                    className={`w-full text-left p-5 rounded-2xl border transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#deebff]/40 border-[#0052cc] shadow-md'
                        : 'bg-[#fafbfc] border-[#dfe1e6] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-4">
                      <span
                        className={`shrink-0 w-9 h-9 rounded-xl flex items-center justify-center text-xs font-extrabold ${
                          isSelected ? 'bg-[#0052cc] text-white' : 'bg-white border border-[#dfe1e6] text-[#091e42]'
                        }`}
                      >
                        {stepItem.step}
                      </span>
                      <div className="space-y-1.5">
                        <h3 className="text-base font-bold text-[#091e42] font-display">{stepItem.title}</h3>
                        <p className="text-xs font-medium text-[#505f79]">{stepItem.subtitle}</p>
                        {isSelected && (
                          <div className="pt-2 space-y-2">
                            <p className="text-xs font-semibold text-[#0747a6]">
                              {t('landingShowcase', 'solvesPrefix')} {stepItem.problemSolved}
                            </p>
                            <ul className="space-y-1.5">
                              {stepItem.points.map((pt) => (
                                <li key={pt} className="flex items-start gap-2 text-xs text-[#091e42]">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[#0052cc] shrink-0 mt-0.5" />
                                  <span>{pt}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Step Screenshot */}
            <div className="lg:col-span-7 rounded-2xl border border-[#dfe1e6] bg-[#fafbfc] shadow-xl overflow-hidden">
              <div className="px-4 py-3 bg-white border-b border-[#dfe1e6] flex items-center justify-between">
                <span className="text-xs font-bold text-[#091e42]">
                  {t('landingShowcase', 'stepLabel')} {howItWorksSteps[activeStep].step}: {howItWorksSteps[activeStep].title}
                </span>
                <span className="text-[11px] font-semibold text-[#505f79]">{t('landingShowcase', 'actualDashboardView')}</span>
              </div>
              <img
                src={howItWorksSteps[activeStep].screenshot}
                alt={howItWorksSteps[activeStep].screenshotAlt}
                className="w-full h-auto block object-cover"
              />
            </div>
          </div>

          {/* Explore All Dashboard Screens */}
          <div className="mt-16 pt-12 border-t border-[#dfe1e6]">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
              <div>
                <h3 className="text-xl font-display font-bold text-[#091e42]">
                  {t('landingShowcase', 'galleryTitle')}
                </h3>
                <p className="text-xs sm:text-sm text-[#505f79] font-medium mt-1">
                  {galleryScreens[activeGallery].caption}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {galleryScreens.map((screen, index) => (
                  <button
                    key={screen.id}
                    type="button"
                    onClick={() => setActiveGallery(index)}
                    aria-pressed={activeGallery === index}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      activeGallery === index
                        ? 'bg-[#0052cc] text-white shadow-sm'
                        : 'bg-[#fafbfc] border border-[#dfe1e6] text-[#42526e] hover:text-[#091e42] hover:bg-gray-100'
                    }`}
                  >
                    {screen.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-[#dfe1e6] bg-[#fafbfc] shadow-lg overflow-hidden">
              <img
                src={galleryScreens[activeGallery].src}
                alt={`${galleryScreens[activeGallery].label} — ${t('landingShowcase', 'actualDashboardView')}`}
                loading="lazy"
                className="w-full h-auto block object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* ─────────────────────────────────────────────────────────────
          WHY CHOOSE US (Features & Value Propositions)
          ───────────────────────────────────────────────────────────── */}
      <section className="py-20 bg-[#fafbfc] relative border-t border-[#dfe1e6]/60">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-3xl font-display font-bold text-[#091e42]">
              {t('landing', 'whyChooseUsTitle')}
            </h2>
            <p className="mt-4 text-sm text-[#505f79] font-medium">
              {t('landing', 'whyChooseUsDesc')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            
            {/* Feature 1 */}
            <div className="bg-white border border-[#dfe1e6] p-6 rounded-2xl hover:shadow-lg transition duration-300 space-y-4">
              <div className="w-10 h-10 rounded-xl bg-[#deebff] flex items-center justify-center text-[#0052cc] shadow-sm">
                <Calculator className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#091e42] font-display">{t('landing', 'instantFatSnfTitle')}</h3>
              <p className="text-xs text-[#505f79] leading-relaxed font-semibold">
                {t('landing', 'instantFatSnfDesc')}
              </p>
            </div>

            {/* Feature 2 */}
            <div className="bg-white border border-[#dfe1e6] p-6 rounded-2xl hover:shadow-lg transition duration-300 space-y-4">
              <div className="w-10 h-10 rounded-xl bg-[#deebff] flex items-center justify-center text-[#0052cc] shadow-sm">
                <Coins className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#091e42] font-display">{t('landing', 'advanceDeductionsTitle')}</h3>
              <p className="text-xs text-[#505f79] leading-relaxed font-semibold">
                {t('landing', 'advanceDeductionsDesc')}
              </p>
            </div>

            {/* Feature 3 */}
            <div className="bg-white border border-[#dfe1e6] p-6 rounded-2xl hover:shadow-lg transition duration-300 space-y-4">
              <div className="w-10 h-10 rounded-xl bg-[#deebff] flex items-center justify-center text-[#0052cc] shadow-sm">
                <CreditCard className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-[#091e42] font-display">{t('landing', 'paymentSettleWizardTitle')}</h3>
              <p className="text-xs text-[#505f79] leading-relaxed font-semibold">
                {t('landing', 'paymentSettleWizardDesc')}
              </p>
            </div>

          </div>

          {/* Bottom CTA */}
          <div className="mt-14 rounded-2xl bg-[#0052cc] text-white p-8 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-6 shadow-xl">
            <div className="text-center md:text-left">
              <h3 className="text-2xl font-display font-bold">{t('landingShowcase', 'bottomCtaTitle')}</h3>
              <p className="text-sm text-blue-100 mt-1.5">
                {t('landingShowcase', 'bottomCtaSubtitle')}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setAuthModal(true, 'register')}
                className="bg-white text-[#0052cc] hover:bg-blue-50 font-bold text-sm px-6 py-3 rounded-xl transition cursor-pointer"
              >
                {t('landing', 'getStartedFree')}
              </button>
              <button
                type="button"
                onClick={() => setAuthModal(true, 'login')}
                className="border border-white/40 text-white hover:bg-white/10 font-semibold text-sm px-6 py-3 rounded-xl transition cursor-pointer"
              >
                {t('nav', 'signIn')}
              </button>
            </div>
          </div>

        </div>
      </section>
      </main>

      {/* ─────────────────────────────────────────────────────────────
          FOOTER
          ───────────────────────────────────────────────────────────── */}
      <footer className="bg-white border-t border-[#dfe1e6] py-12 text-center text-xs text-[#505f79] font-medium">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-[#0052cc] flex items-center justify-center">
              <Milk className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="font-bold text-[#091e42]">{t('landing', 'footerBrand')}</span>
          </div>
          <p>© {new Date().getFullYear()} {t('landing', 'allRightsReserved')}</p>
          <div className="flex gap-4">
            <a href="#" className="hover:text-[#091e42] transition">{t('landing', 'terms')}</a>
            <a href="#" className="hover:text-[#091e42] transition">{t('landing', 'privacy')}</a>
            <a href="#" className="hover:text-[#091e42] transition">{t('landing', 'support')}</a>
          </div>
        </div>
      </footer>

    </div>
  );
}
