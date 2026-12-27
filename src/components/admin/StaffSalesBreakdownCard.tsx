import React from 'react';
import { CalendarDays, TrendingUp, ShoppingBag, IndianRupee } from 'lucide-react';
import { StaffSalesSummary } from '../../types';

interface StaffSalesBreakdownCardProps {
  title: string;
  subtitle?: string;
  summary: StaffSalesSummary;
  compact?: boolean;
}

/**
 * Displays last-14-day sales totals and a day-by-day selling bar chart + table.
 * Reused in Super Admin Staff Management (per-staff & combined) and Staff Dashboard (own sales only).
 */
export const StaffSalesBreakdownCard: React.FC<StaffSalesBreakdownCardProps> = ({
  title,
  subtitle,
  summary,
  compact = false
}) => {
  const maxRupees = Math.max(
    1,
    ...summary.dailyBreakdown.map((d) => d.amountRupees)
  );

  // Reverse for table so today appears first
  const recentFirst = [...summary.dailyBreakdown].reverse();

  return (
    <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs p-4 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-sm sm:text-base font-extrabold text-stone-900 flex items-center space-x-2">
            <TrendingUp className="w-4 h-4 text-red-700" />
            <span>{title}</span>
          </h3>
          {subtitle && <p className="text-xs text-stone-500 mt-0.5">{subtitle}</p>}
        </div>
        <span className="inline-flex items-center space-x-1 text-[11px] font-bold text-stone-600 bg-stone-100 px-2.5 py-1 rounded-full self-start sm:self-auto">
          <CalendarDays className="w-3.5 h-3.5 text-red-700" />
          <span>Last 14 Days</span>
        </span>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-red-50/70 border border-red-100">
          <span className="text-[10px] font-bold uppercase text-red-700 flex items-center space-x-1">
            <ShoppingBag className="w-3 h-3" />
            <span>14-Day Sales</span>
          </span>
          <div className="text-xl font-black text-stone-900 mt-1">{summary.totalOrders14d}</div>
          <span className="text-[10px] text-stone-500">notes approved</span>
        </div>

        <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-100">
          <span className="text-[10px] font-bold uppercase text-emerald-700 flex items-center space-x-1">
            <IndianRupee className="w-3 h-3" />
            <span>14-Day Revenue</span>
          </span>
          <div className="text-xl font-black text-emerald-800 mt-1">
            ₹{summary.totalRevenueRupees14d.toLocaleString('en-IN')}
          </div>
          <span className="text-[10px] text-stone-500">manual total</span>
        </div>

        <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200">
          <span className="text-[10px] font-bold uppercase text-stone-500">Today&apos;s Sales</span>
          <div className="text-xl font-black text-stone-900 mt-1">{summary.todayOrders}</div>
          <span className="text-[10px] text-stone-500">
            ₹{summary.todayRevenueRupees.toLocaleString('en-IN')}
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200">
          <span className="text-[10px] font-bold uppercase text-stone-500">All-Time Manual</span>
          <div className="text-xl font-black text-stone-900 mt-1">{summary.allTimeOrders}</div>
          <span className="text-[10px] text-stone-500">
            ₹{summary.allTimeRevenueRupees.toLocaleString('en-IN')}
          </span>
        </div>
      </div>

      {/* 14-Day Daily Bar Chart */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-bold text-stone-600 uppercase">Daily Selling Trend (14 Days)</span>
          <span className="text-[10px] text-stone-400">Hover or tap bars for details</span>
        </div>
        <div className="overflow-x-auto pb-1">
          <div className="min-w-[460px] flex items-end gap-1.5 h-32 px-2 pt-4 pb-2 bg-stone-50 border border-stone-200 rounded-xl">
            {summary.dailyBreakdown.map((day) => {
              const heightPct = day.amountRupees > 0
                ? Math.max(12, Math.round((day.amountRupees / maxRupees) * 100))
                : day.count > 0
                ? 12
                : 3;
              const isToday = day.dateKey === summary.dailyBreakdown[summary.dailyBreakdown.length - 1]?.dateKey;
              return (
                <div
                  key={day.dateKey}
                  className="flex-1 flex flex-col items-center h-full justify-end group"
                  title={`${day.label}: ${day.count} sale(s) — ₹${day.amountRupees.toLocaleString('en-IN')}`}
                >
                  {day.count > 0 && (
                    <span className="text-[9px] font-extrabold text-red-700 mb-0.5 leading-none">
                      {day.count}
                    </span>
                  )}
                  <div
                    className={`w-full rounded-t-md transition-all ${
                      day.count === 0
                        ? 'bg-stone-200'
                        : isToday
                        ? 'bg-emerald-600'
                        : 'bg-red-700 group-hover:bg-red-800'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                  <span
                    className={`text-[9px] mt-1.5 leading-none whitespace-nowrap ${
                      isToday ? 'font-black text-emerald-700' : 'font-semibold text-stone-500'
                    }`}
                  >
                    {day.label.split(' ')[0]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Daily Selling Table */}
      {!compact && (
        <div className="border border-stone-200 rounded-xl overflow-hidden">
          <div className="max-h-60 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-500 uppercase text-[10px] font-bold sticky top-0">
                <tr>
                  <th className="py-2.5 px-3.5">Date</th>
                  <th className="py-2.5 px-3.5 text-center">Sales Count</th>
                  <th className="py-2.5 px-3.5 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {recentFirst.map((day, idx) => (
                  <tr
                    key={day.dateKey}
                    className={idx === 0 ? 'bg-emerald-50/40 font-semibold' : 'hover:bg-stone-50'}
                  >
                    <td className="py-2 px-3.5 text-stone-800">
                      {day.label} {idx === 0 && <span className="text-[10px] font-bold text-emerald-700 ml-1">(Today)</span>}
                    </td>
                    <td className="py-2 px-3.5 text-center">
                      <span
                        className={`inline-block min-w-6 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          day.count > 0
                            ? 'bg-red-50 text-red-700 border border-red-100'
                            : 'bg-stone-100 text-stone-400'
                        }`}
                      >
                        {day.count}
                      </span>
                    </td>
                    <td className="py-2 px-3.5 text-right font-extrabold text-stone-900">
                      ₹{day.amountRupees.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
