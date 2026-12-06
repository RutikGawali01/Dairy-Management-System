import React, { useMemo } from 'react';
import { useAuthStore, useProfileStore } from '../../../store';

export interface DairyBillCollectionItem {
  id: string;
  date: string;
  shift: string;
  milkType: string;
  litres: string;
  fat: string;
  snf: string;
  rate: string;
  amount: string;
}

export interface DairyBillSheetProps {
  farmer: {
    code: number;
    name: string;
  };
  billingPeriod: {
    startDate: string;
    endDate: string;
  };
  milkCollections: DairyBillCollectionItem[];
  summary: {
    totalLitres: string;
    grossMilkAmount: string;
    advanceDeducted: string;
    remainingAdvance: string;
    feedDeducted: string;
    remainingFeed: string;
    totalDeductions: string;
    netPayable: string;
  };
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`.trim();
}

function threeDigitsToWords(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(`${ONES[h]} Hundred`);
  if (rem > 0) parts.push(twoDigitsToWords(rem));
  return parts.join(' ');
}

function amountToWordsINR(amountStr: string): string {
  const num = Number(amountStr || 0);
  if (!Number.isFinite(num) || num <= 0) return 'Zero Rupees Only';

  const whole = Math.floor(num);
  const paise = Math.round((num - whole) * 100);

  let rem = whole;
  const crore = Math.floor(rem / 10000000);
  rem %= 10000000;
  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  const thousand = Math.floor(rem / 1000);
  rem %= 1000;

  const parts: string[] = [];
  if (crore > 0) parts.push(`${twoDigitsToWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (rem > 0) parts.push(threeDigitsToWords(rem));

  const rupeeText = `${parts.join(' ') || 'Zero'} Rupees`;
  if (paise > 0) {
    return `${rupeeText} and ${twoDigitsToWords(paise)} Paise Only`;
  }
  return `${rupeeText} Only`;
}

function formatDmy(ymd: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!match) return ymd;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

function formatDayShort(ymd: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!match) return ymd;
  return match[3];
}

export const DairyBillSheet: React.FC<DairyBillSheetProps> = ({
  farmer,
  billingPeriod,
  milkCollections,
  summary,
}) => {
  const profileDairyName = useProfileStore((s) => s.profile?.dairyName);
  const authDairyName = useAuthStore((s) => s.user?.dairyName);
  const dairyName =
    profileDairyName ??
    authDairyName ??
    'Smart Dairy Collection Center';

  const { dayRows, morningLitres, morningAmount, eveningLitres, eveningAmount } = useMemo(() => {
    const map = new Map<
      string,
      { date: string; morning?: DairyBillCollectionItem; evening?: DairyBillCollectionItem }
    >();

    let mLitres = 0;
    let mAmount = 0;
    let eLitres = 0;
    let eAmount = 0;

    for (const entry of milkCollections) {
      const dateKey = entry.date ? entry.date.slice(0, 10) : '';
      if (!map.has(dateKey)) {
        map.set(dateKey, { date: dateKey });
      }
      const row = map.get(dateKey)!;
      const qty = Number(entry.litres || 0);
      const amt = Number(entry.amount || 0);

      if (entry.shift === 'EVENING') {
        row.evening = entry;
        eLitres += qty;
        eAmount += amt;
      } else {
        row.morning = entry;
        mLitres += qty;
        mAmount += amt;
      }
    }

    const sorted = Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
    return {
      dayRows: sorted,
      morningLitres: mLitres.toFixed(2),
      morningAmount: mAmount.toFixed(2),
      eveningLitres: eLitres.toFixed(2),
      eveningAmount: eAmount.toFixed(2),
    };
  }, [milkCollections]);

  const totalRemainingDue = (
    Number(summary.remainingAdvance || 0) + Number(summary.remainingFeed || 0)
  ).toFixed(2);

  const netPayableWords = amountToWordsINR(summary.netPayable);

  return (
    <div className="bg-white border-2 border-gray-800 rounded-sm overflow-x-auto text-[#091e42] font-mono text-xs">
      <div className="min-w-[920px]">
        {/* Bill Header Bar */}
        <div className="px-3 py-2 border-b border-gray-800 flex items-center justify-between bg-slate-50/70 font-sans">
          <div className="font-bold text-sm">
            <span className="mr-3">#{farmer.code}</span>
            <span>{farmer.name}</span>
          </div>
          <div className="font-extrabold text-sm tracking-wide uppercase text-[#091e42]">
            {dairyName}
          </div>
          <div className="text-xs font-semibold text-gray-700">
            Milk Bill ({milkCollections[0]?.milkType || 'COW'})
          </div>
        </div>

        {/* Main 3-Column Bill Grid: Morning | Evening | Summary */}
        <div className="grid grid-cols-12">
          {/* LEFT & MIDDLE PANELS: MORNING (5 cols) + EVENING (4 cols) */}
          <div className="col-span-9 border-r border-gray-800 flex flex-col justify-between">
            <table className="w-full table-fixed border-collapse text-[11px] tabular-nums">
              <colgroup>
                <col className="w-[6%]" />
                <col className="w-[9%]" />
                <col className="w-[7%]" />
                <col className="w-[7%]" />
                <col className="w-[9%]" />
                <col className="w-[14%]" />
                <col className="w-[9%]" />
                <col className="w-[7%]" />
                <col className="w-[7%]" />
                <col className="w-[9%]" />
                <col className="w-[16%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-gray-800 bg-slate-100/80 font-sans font-bold text-gray-800">
                  <th colSpan={6} className="py-1.5 px-2 text-center border-r border-gray-800">
                    Morning (सकाळ)
                  </th>
                  <th colSpan={5} className="py-1.5 px-2 text-center">
                    Evening (सायंकाळ)
                  </th>
                </tr>
                <tr className="border-b border-gray-800 bg-slate-50 font-sans font-semibold text-[10px] uppercase text-gray-700">
                  <th className="py-1 px-2 text-left border-r border-gray-300">Date</th>
                  <th className="py-1 px-2 text-right border-r border-gray-300">Litres</th>
                  <th className="py-1 px-2 text-right border-r border-gray-300">FAT</th>
                  <th className="py-1 px-2 text-right border-r border-gray-300">SNF</th>
                  <th className="py-1 px-2 text-right border-r border-gray-300">Rate</th>
                  <th className="py-1 px-2 text-right border-r border-gray-800">Amount</th>
                  <th className="py-1 px-2 text-right border-r border-gray-300">Litres</th>
                  <th className="py-1 px-2 text-right border-r border-gray-300">FAT</th>
                  <th className="py-1 px-2 text-right border-r border-gray-300">SNF</th>
                  <th className="py-1 px-2 text-right border-r border-gray-300">Rate</th>
                  <th className="py-1 px-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {dayRows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-8 text-center text-gray-400 font-sans">
                      No milk collections found in this billing period.
                    </td>
                  </tr>
                ) : (
                  dayRows.map((row) => (
                    <tr key={row.date} className="hover:bg-blue-50/30">
                      <td className="py-1 px-2 font-bold border-r border-gray-300">
                        {formatDayShort(row.date)}
                      </td>
                      {/* Morning */}
                      <td className="py-1 px-2 text-right border-r border-gray-300">
                        {row.morning ? Number(row.morning.litres).toFixed(2) : ''}
                      </td>
                      <td className="py-1 px-2 text-right border-r border-gray-300">
                        {row.morning ? Number(row.morning.fat).toFixed(1) : ''}
                      </td>
                      <td className="py-1 px-2 text-right border-r border-gray-300">
                        {row.morning ? Number(row.morning.snf).toFixed(1) : ''}
                      </td>
                      <td className="py-1 px-2 text-right border-r border-gray-300">
                        {row.morning ? Number(row.morning.rate).toFixed(2) : ''}
                      </td>
                      <td className="py-1 px-2 text-right font-semibold border-r border-gray-800">
                        {row.morning ? Number(row.morning.amount).toFixed(2) : ''}
                      </td>

                      {/* Evening */}
                      <td className="py-1 px-2 text-right border-r border-gray-300">
                        {row.evening ? Number(row.evening.litres).toFixed(2) : ''}
                      </td>
                      <td className="py-1 px-2 text-right border-r border-gray-300">
                        {row.evening ? Number(row.evening.fat).toFixed(1) : ''}
                      </td>
                      <td className="py-1 px-2 text-right border-r border-gray-300">
                        {row.evening ? Number(row.evening.snf).toFixed(1) : ''}
                      </td>
                      <td className="py-1 px-2 text-right border-r border-gray-300">
                        {row.evening ? Number(row.evening.rate).toFixed(2) : ''}
                      </td>
                      <td className="py-1 px-2 text-right font-semibold">
                        {row.evening ? Number(row.evening.amount).toFixed(2) : ''}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            <table className="w-full table-fixed border-collapse text-xs tabular-nums mt-auto">
              <colgroup>
                <col className="w-[6%]" />
                <col className="w-[9%]" />
                <col className="w-[7%]" />
                <col className="w-[7%]" />
                <col className="w-[9%]" />
                <col className="w-[14%]" />
                <col className="w-[9%]" />
                <col className="w-[7%]" />
                <col className="w-[7%]" />
                <col className="w-[9%]" />
                <col className="w-[16%]" />
              </colgroup>
              <tbody>
                <tr className="border-t-2 border-gray-800 bg-slate-50 font-bold">
                  <td className="py-2 px-2 border-r border-gray-300 font-sans">Total</td>
                  <td className="py-2 px-2 text-right border-r border-gray-300">
                    {morningLitres}
                  </td>
                  <td colSpan={3} className="py-2 px-2 border-r border-gray-300" />
                  <td className="py-2 px-2 text-right border-r border-gray-800">
                    {morningAmount}
                  </td>
                  <td className="py-2 px-2 text-right border-r border-gray-300">
                    {eveningLitres}
                  </td>
                  <td colSpan={3} className="py-2 px-2 border-r border-gray-300" />
                  <td className="py-2 px-2 text-right">{eveningAmount}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* RIGHT PANEL: PERIOD & DEDUCTION SUMMARY (3 cols) */}
          <div className="col-span-3 flex flex-col justify-between">
            <div>
              <div className="py-1.5 px-2.5 border-b border-gray-800 bg-slate-100/80 text-center font-sans font-bold text-[11px]">
                Date {formatDmy(billingPeriod.startDate)} to {formatDmy(billingPeriod.endDate)}
              </div>

              <table className="w-full border-collapse text-[11px] tabular-nums">
                <thead>
                  <tr className="border-b border-gray-800 bg-slate-50 font-sans font-semibold text-[10px] uppercase text-gray-700">
                    <th className="py-1 px-2 text-left border-r border-gray-300">Bill Details</th>
                    <th className="py-1 px-2 text-right border-r border-gray-300">Amount</th>
                    <th className="py-1 px-2 text-right">Bal Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  <tr>
                    <td className="py-1.5 px-2 font-sans font-medium border-r border-gray-300">
                      Total Litres
                    </td>
                    <td className="py-1.5 px-2 text-right font-bold border-r border-gray-300">
                      {Number(summary.totalLitres).toFixed(2)}
                    </td>
                    <td className="py-1.5 px-2 text-right text-gray-400">—</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-2 font-sans font-medium border-r border-gray-300">
                      Gross Milk Amt
                    </td>
                    <td className="py-1.5 px-2 text-right font-bold border-r border-gray-300">
                      {Number(summary.grossMilkAmount).toFixed(2)}
                    </td>
                    <td className="py-1.5 px-2 text-right text-gray-400">—</td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-2 font-sans font-medium border-r border-gray-300">
                      Advance
                    </td>
                    <td className="py-1.5 px-2 text-right font-semibold text-rose-700 border-r border-gray-300">
                      {Number(summary.advanceDeducted).toFixed(2)}
                    </td>
                    <td className="py-1.5 px-2 text-right">
                      {Number(summary.remainingAdvance).toFixed(2)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-2 font-sans font-medium border-r border-gray-300">
                      Cattle Feed
                    </td>
                    <td className="py-1.5 px-2 text-right font-semibold text-amber-700 border-r border-gray-300">
                      {Number(summary.feedDeducted).toFixed(2)}
                    </td>
                    <td className="py-1.5 px-2 text-right">
                      {Number(summary.remainingFeed).toFixed(2)}
                    </td>
                  </tr>
                  <tr className="border-t border-gray-800 bg-slate-50 font-bold">
                    <td className="py-1.5 px-2 font-sans border-r border-gray-300">
                      Total Deduction
                    </td>
                    <td className="py-1.5 px-2 text-right border-r border-gray-300">
                      {Number(summary.totalDeductions).toFixed(2)}
                    </td>
                    <td className="py-1.5 px-2 text-right">{totalRemainingDue}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="border-t-2 border-gray-800 bg-emerald-50 px-2.5 py-2 flex items-center justify-between font-sans font-extrabold text-xs text-[#091e42]">
              <span>Net Payable</span>
              <span className="font-mono text-sm text-emerald-800">
                ₹{Number(summary.netPayable).toFixed(2)}
              </span>
            </div>
          </div>
        </div>

        {/* Bill Footer Bar */}
        <div className="px-3 py-2 border-t border-gray-800 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-[11px] font-sans">
          <span className="text-gray-600 font-medium">
            Please do not bring adulterated milk. (कृपया भेसळयुक्त दूध आणू नये)
          </span>
          <span className="font-bold text-[#091e42]">Amount in Words: {netPayableWords}</span>
        </div>
      </div>
    </div>
  );
};

