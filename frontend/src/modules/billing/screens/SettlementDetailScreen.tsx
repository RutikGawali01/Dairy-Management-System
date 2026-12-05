import React, { useEffect } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  RotateCcw,
  User,
  ShieldCheck,
  Printer,
} from 'lucide-react';
import { useBillingSettlementStore, useTranslation } from '../../../store';
import { DairyBillSheet } from '../components/DairyBillSheet';

interface SettlementDetailScreenProps {
  settlementId: string;
  onBack: () => void;
}

const formatInr = (value: string) => {
  const num = Number(value);
  return Number.isFinite(num)
    ? `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `₹${value}`;
};

export const SettlementDetailScreen: React.FC<SettlementDetailScreenProps> = ({
  settlementId,
  onBack,
}) => {
  const { t } = useTranslation();
  const detail = useBillingSettlementStore((s) => s.settlementDetail);
  const isLoading = useBillingSettlementStore((s) => s.isSettlementDetailLoading);
  const error = useBillingSettlementStore((s) => s.settlementDetailError);
  const fetchSettlementDetail = useBillingSettlementStore((s) => s.fetchSettlementDetail);

  useEffect(() => {
    fetchSettlementDetail(settlementId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settlementId]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-gray-200 hover:bg-gray-50 text-xs font-bold text-gray-700 transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {t('billing', 'backToHistory')}
        </button>

        {detail && (
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-gray-200 hover:bg-gray-50 text-xs font-bold text-gray-700 transition cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            {t('billing', 'printBill')}
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="light-panel p-10 rounded-xl flex flex-col items-center justify-center gap-2 text-xs text-gray-500">
          <Loader2 className="w-6 h-6 text-[#0052cc] animate-spin" />
          <span>Loading settlement details...</span>
        </div>
      ) : error ? (
        <div className="light-panel p-6 rounded-xl border border-rose-200 bg-rose-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-rose-700">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>Failed to load settlement details:</strong> {error}
            </span>
          </div>
          <button
            type="button"
            onClick={() => fetchSettlementDetail(settlementId)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      ) : !detail ? null : (
        <div className="space-y-5">
          {/* Header & Farmer + Billing Period */}
          <div className="light-panel p-6 rounded-xl space-y-4 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-gray-200">
              <div>
                <h3 className="text-base font-bold text-gray-900">{t('billing', 'settlementDetails')}</h3>
                <p className="text-xs text-gray-500 font-mono mt-0.5">
                  {t('billing', 'settlementRef')} <strong>{detail.settlementNumber}</strong>
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                  detail.status === 'FINALIZED'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-gray-100 text-gray-600 border border-gray-200'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {t('common', 'status')}: {detail.status}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-slate-50 border border-gray-200 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-gray-500 uppercase">
                  <User className="w-3.5 h-3.5 text-[#0052cc]" />
                  <span>{t('billing', 'farmerInfo')}</span>
                </div>
                <p className="font-bold text-sm text-gray-900">{detail.farmer.name}</p>
                <p className="text-gray-600">
                  {t('billing', 'farmerCode')} <strong>#{detail.farmer.code}</strong> | {t('billing', 'mobile')}{' '}
                  <strong>{detail.farmer.mobile}</strong>
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-gray-200 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-gray-500 uppercase">
                  <Calendar className="w-3.5 h-3.5 text-[#0052cc]" />
                  <span>{t('billing', 'billingPeriod')}</span>
                </div>
                <p className="font-bold text-sm text-gray-900">
                  {detail.billingPeriod.startDate} – {detail.billingPeriod.endDate}
                </p>
                <p className="text-gray-600">
                  {t('billing', 'cycleType')} <strong>{detail.billingPeriod.cycleType}</strong>
                </p>
              </div>
            </div>
          </div>

          {/* 3-Panel Dairy Bill Sheet */}
          <DairyBillSheet
            farmer={detail.farmer}
            billingPeriod={detail.billingPeriod}
            milkCollections={detail.milkCollections}
            summary={{
              totalLitres: detail.summary.totalLitres,
              grossMilkAmount: detail.summary.grossMilkAmount,
              advanceDeducted: detail.summary.advanceDeducted,
              remainingAdvance: detail.summary.remainingAdvance,
              feedDeducted: detail.summary.feedDeducted,
              remainingFeed: detail.summary.remainingFeed,
              totalDeductions: detail.summary.totalDeductions,
              netPayable: detail.summary.netPayable,
            }}
          />

          {/* Settlement Summary & Finalization Metadata */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 print:hidden">
            <div className="light-panel p-5 rounded-xl space-y-2.5 text-xs">
              <h4 className="text-sm font-bold text-gray-900 pb-2 border-b border-gray-200">
                {t('billing', 'settlementSummary')}
              </h4>
              <div className="flex justify-between">
                <span className="text-gray-600">{t('billing', 'grossMilkValue')}</span>
                <span className="font-mono font-bold text-gray-900">
                  {formatInr(detail.summary.grossMilkAmount)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">{t('billing', 'previousFeedPending')}</span>
                <span className="font-mono">{formatInr(detail.summary.previousFeedOutstanding)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">{t('billing', 'feedDeductionHistory')}</span>
                <span className="font-mono">{formatInr(detail.summary.currentFeedSales)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">{t('billing', 'totalFeedCredit')}</span>
                <span className="font-mono">{formatInr(detail.summary.totalFeedOutstanding)}</span>
              </div>
              <div className="flex justify-between text-rose-700 font-semibold">
                <span>{t('billing', 'feedDeduction')}</span>
                <span className="font-mono">-{formatInr(detail.summary.feedDeducted)}</span>
              </div>
              <div className="flex justify-between text-amber-700">
                <span>{t('billing', 'remainingFeedBalance')}</span>
                <span className="font-mono">{formatInr(detail.summary.remainingFeed)}</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-gray-100">
                <span className="text-gray-600">{t('billing', 'totalAdvancePending')}</span>
                <span className="font-mono">{formatInr(detail.summary.totalAdvanceOutstanding)}</span>
              </div>
              <div className="flex justify-between text-rose-700 font-semibold">
                <span>{t('billing', 'advanceDeduction')}</span>
                <span className="font-mono">-{formatInr(detail.summary.advanceDeducted)}</span>
              </div>
              <div className="flex justify-between text-rose-800">
                <span>{t('billing', 'remainingAdvanceBalance')}</span>
                <span className="font-mono">{formatInr(detail.summary.remainingAdvance)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-gray-200 font-bold text-rose-700">
                <span>{t('common', 'total')}</span>
                <span className="font-mono">-{formatInr(detail.summary.totalDeductions)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-gray-300 text-sm font-extrabold text-emerald-700">
                <span>{t('billing', 'netPayable')}</span>
                <span className="font-mono">{formatInr(detail.summary.netPayable)}</span>
              </div>
            </div>

            <div className="light-panel p-5 rounded-xl space-y-2.5 text-xs self-start">
              <div className="flex items-center gap-2 pb-2 border-b border-gray-200">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <h4 className="text-sm font-bold text-gray-900">{t('billing', 'finalizationInfo')}</h4>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">{t('billing', 'settlementRef')}</span>
                <span className="font-mono font-bold text-gray-900">{detail.settlementNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">ID</span>
                <span className="font-mono text-gray-700">{detail.settlementId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">{t('billing', 'settledAt')}</span>
                <span className="font-medium text-gray-900">
                  {new Date(detail.finalizedAt).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">{t('billing', 'settledBy')}</span>
                <span className="font-mono text-gray-700">{detail.finalizedBy || '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">{t('common', 'status')}</span>
                <span className="font-bold text-emerald-700">{detail.status}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
