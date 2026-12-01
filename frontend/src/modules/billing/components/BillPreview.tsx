import React from 'react';
import {
  FileCheck2,
  CheckCircle2,
  ShieldCheck,
  Loader2,
  AlertTriangle,
  Printer,
} from 'lucide-react';
import { DairyBillSheet } from './DairyBillSheet';
import type { BillingPreviewResponse } from '../billing.types';

interface BillPreviewProps {
  preview: BillingPreviewResponse;
  canFinalize: boolean;
  isFinalizing: boolean;
  finalizeError: string | null;
  onFinalize: () => void;
}

export const BillPreview: React.FC<BillPreviewProps> = ({
  preview,
  canFinalize,
  isFinalizing,
  finalizeError,
  onFinalize,
}) => {
  return (
    <div className="light-panel p-5 sm:p-6 rounded-xl space-y-5 border-2 border-[#0052cc]/20">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-200 print:hidden">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#0052cc] flex items-center justify-center border border-blue-200">
            <FileCheck2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-gray-900">
              Bill Settlement Preview — #{preview.farmer.code} {preview.farmer.name}
            </h3>
            <p className="text-xs text-gray-500">
              Period: <strong>{preview.billingPeriod.startDate}</strong> to{' '}
              <strong>{preview.billingPeriod.endDate}</strong> ({preview.billingPeriod.cycleType})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-gray-300 hover:bg-gray-50 text-xs font-bold text-gray-700 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Bill
          </button>
          <div
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 border border-gray-200 text-[11px] text-gray-600 font-mono"
            title={`Preview ID: ${preview.previewId} | Fingerprint: ${preview.fingerprint}`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Preview #{preview.previewId.slice(0, 8)}</span>
          </div>
        </div>
      </div>

      <DairyBillSheet
        farmer={preview.farmer}
        billingPeriod={preview.billingPeriod}
        milkCollections={preview.milkCollections}
        summary={{
          totalLitres: preview.milkSummary.totalLitres,
          grossMilkAmount: preview.milkSummary.totalAmount,
          advanceDeducted: preview.advanceSummary.deducted,
          remainingAdvance: preview.advanceSummary.remaining,
          feedDeducted: preview.feedSummary.deducted,
          remainingFeed: preview.feedSummary.remaining,
          totalDeductions: preview.settlementSummary.totalDeductions,
          netPayable: preview.settlementSummary.netPayable,
        }}
      />

      {finalizeError && (
        <div className="p-4 rounded-xl border border-rose-200 bg-rose-50/70 flex items-center gap-2.5 text-xs text-rose-700 print:hidden">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <div>
            <strong>Finalization failed:</strong> {finalizeError}
          </div>
        </div>
      )}

      <div className="pt-3 border-t border-gray-200 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-xs text-gray-500">
          Preview is read-only until you click Finalize Settlement.
        </p>

        <button
          type="button"
          disabled={!canFinalize || isFinalizing}
          onClick={onFinalize}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-xs font-bold bg-[#0052cc] hover:bg-[#0747a6] disabled:bg-gray-300 disabled:text-gray-500 disabled:cursor-not-allowed text-white transition shadow-sm cursor-pointer"
        >
          {isFinalizing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Finalizing Settlement...
            </>
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4" />
              Finalize Settlement
            </>
          )}
        </button>
      </div>
    </div>
  );
};
