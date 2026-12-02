import type { AssistantResponseType } from '../types/assistant.types';
import { formatCurrency, formatNumber } from '../utils/messageFormatter';

interface ToolResultCardProps {
  type?: AssistantResponseType;
  data?: Record<string, any> | null;
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-[#f4f5f7] rounded-lg px-2.5 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
        {label}
      </div>
      <div className="text-xs font-bold text-[#091e42] mt-0.5">{value}</div>
    </div>
  );
}

export function ToolResultCard({ type, data }: ToolResultCardProps) {
  if (!data || !type || type === 'TEXT') return null;

  if (type === 'COLLECTION_SUMMARY') {
    const summary = data.summary || data;
    const metrics: Array<{ label: string; value: string }> = [];
    if (summary.totalLitres !== undefined)
      metrics.push({ label: 'Total Litres', value: formatNumber(summary.totalLitres, 'L') });
    if (summary.cowLitres !== undefined)
      metrics.push({ label: 'Cow Milk', value: formatNumber(summary.cowLitres, 'L') });
    if (summary.buffaloLitres !== undefined)
      metrics.push({ label: 'Buffalo Milk', value: formatNumber(summary.buffaloLitres, 'L') });
    if (summary.totalEntries !== undefined)
      metrics.push({ label: 'Entries', value: formatNumber(summary.totalEntries) });
    if (summary.farmerCount !== undefined)
      metrics.push({ label: 'Farmers', value: formatNumber(summary.farmerCount) });
    if (summary.averageFat !== undefined)
      metrics.push({ label: 'Average FAT', value: formatNumber(summary.averageFat, '%') });
    if (summary.averageSnf !== undefined)
      metrics.push({ label: 'Average SNF', value: formatNumber(summary.averageSnf, '%') });
    if (summary.totalAmount !== undefined)
      metrics.push({ label: 'Total Amount', value: formatCurrency(summary.totalAmount) });

    if (metrics.length === 0) return null;

    return (
      <div className="mt-2.5 pt-2.5 border-t border-gray-100">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#0052cc] mb-2">
          Collection Summary
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {metrics.map((m) => (
            <Metric key={m.label} label={m.label} value={m.value} />
          ))}
        </div>
      </div>
    );
  }

  if (type === 'FARMER_DETAILS') {
    const farmer = data.farmer || (Array.isArray(data.items) ? data.items[0] : data);
    if (!farmer) return null;

    const metrics: Array<{ label: string; value: string }> = [];
    if (farmer.name) metrics.push({ label: 'Farmer', value: `${farmer.name} (#${farmer.code ?? '—'})` });
    if (farmer.mobile) metrics.push({ label: 'Mobile', value: String(farmer.mobile) });
    if (farmer.advanceBalance !== undefined)
      metrics.push({ label: 'Advance Balance', value: formatCurrency(farmer.advanceBalance) });
    if (data.milkSummary?.totalLitres !== undefined)
      metrics.push({ label: 'Milk (Period)', value: formatNumber(data.milkSummary.totalLitres, 'L') });
    if (data.milkSummary?.totalAmount !== undefined)
      metrics.push({ label: 'Milk Amount', value: formatCurrency(data.milkSummary.totalAmount) });
    if (data.feedSummary?.totalOutstanding !== undefined)
      metrics.push({ label: 'Feed Outstanding', value: formatCurrency(data.feedSummary.totalOutstanding) });
    if (data.advanceSummary?.totalPending !== undefined)
      metrics.push({ label: 'Pending Advance', value: formatCurrency(data.advanceSummary.totalPending) });

    if (metrics.length === 0) return null;

    return (
      <div className="mt-2.5 pt-2.5 border-t border-gray-100">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#0052cc] mb-2">
          Farmer Details
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {metrics.map((m) => (
            <Metric key={m.label} label={m.label} value={m.value} />
          ))}
        </div>
      </div>
    );
  }

  if (type === 'INVENTORY_SUMMARY') {
    const items: any[] = Array.isArray(data.items) ? data.items : [];
    return (
      <div className="mt-2.5 pt-2.5 border-t border-gray-100 space-y-2">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#0052cc]">
          Feed Inventory
        </div>
        <div className="grid grid-cols-2 gap-2">
          {data.totalStockQuantity !== undefined && (
            <Metric label="Total Stock" value={formatNumber(data.totalStockQuantity, 'units')} />
          )}
          {data.totalStockValue !== undefined && (
            <Metric label="Total Value" value={formatCurrency(data.totalStockValue)} />
          )}
        </div>
        {items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] text-left border-collapse">
              <thead>
                <tr className="text-gray-500 border-b border-gray-200">
                  <th className="py-1 pr-2 font-semibold">Feed</th>
                  <th className="py-1 pr-2 font-semibold">Qty</th>
                  <th className="py-1 font-semibold">Value</th>
                </tr>
              </thead>
              <tbody>
                {items.slice(0, 5).map((item, idx) => (
                  <tr key={item.purchaseId || idx} className="border-b border-gray-100">
                    <td className="py-1 pr-2 font-medium text-[#091e42]">{item.feedName}</td>
                    <td className="py-1 pr-2">{formatNumber(item.remainingQuantity)}</td>
                    <td className="py-1">{formatCurrency(item.totalValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (type === 'ANALYTICS') {
    const categories = data.categories;
    const points: any[] = Array.isArray(data.items) ? data.items : [];

    if (categories) {
      return (
        <div className="mt-2.5 pt-2.5 border-t border-gray-100">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#0052cc] mb-2">
            Expense &amp; Outflow Summary
          </div>
          <div className="grid grid-cols-2 gap-2">
            {data.totalOutflow !== undefined && (
              <Metric label="Total Outflow" value={formatCurrency(data.totalOutflow)} />
            )}
            {categories.feedPurchases !== undefined && (
              <Metric label="Feed Purchases" value={formatCurrency(categories.feedPurchases)} />
            )}
            {categories.advancesDisbursed !== undefined && (
              <Metric label="Advances" value={formatCurrency(categories.advancesDisbursed)} />
            )}
            {categories.farmerSettlementsPaid !== undefined && (
              <Metric label="Settlements" value={formatCurrency(categories.farmerSettlementsPaid)} />
            )}
          </div>
        </div>
      );
    }

    if (points.length > 0) {
      return (
        <div className="mt-2.5 pt-2.5 border-t border-gray-100">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#0052cc] mb-2">
            Daily Analytics
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] text-left border-collapse">
              <thead>
                <tr className="text-gray-500 border-b border-gray-200">
                  <th className="py-1 pr-2 font-semibold">Date</th>
                  <th className="py-1 pr-2 font-semibold">Litres</th>
                  <th className="py-1 pr-2 font-semibold">Avg FAT</th>
                  <th className="py-1 font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody>
                {points.slice(0, 7).map((pt, idx) => (
                  <tr key={pt.date || idx} className="border-b border-gray-100">
                    <td className="py-1 pr-2 font-medium text-[#091e42]">{pt.date}</td>
                    <td className="py-1 pr-2">{formatNumber(pt.totalLitres, 'L')}</td>
                    <td className="py-1 pr-2">{formatNumber(pt.averageFat, '%')}</td>
                    <td className="py-1">{formatCurrency(pt.totalAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }
  }

  return null;
}

