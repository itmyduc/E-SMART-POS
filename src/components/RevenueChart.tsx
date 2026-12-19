import React, { useState } from 'react';
import {
  IconBarChart,
  IconCalendar,
  IconRevenue,
  IconTile,
  IconTrend,
} from './AppIcons';

interface DaySummary {
  dayKey: string;
  dateDisplay: string;
  dayTitle: string;
  receipts: any[];
  totalReceived: number;
  totalDiscount: number;
  totalBeforeDiscount: number;
}

interface RevenueChartProps {
  dailyGroups: DaySummary[];
  onSelectDay?: (dayKey: string) => void;
  activeDayKey?: string | null;
}

function formatVndShort(amount: number): string {
  if (amount >= 1e9) return `${(amount / 1e9).toFixed(1)}B`;
  if (amount >= 1e6) return `${(amount / 1e6).toFixed(1)}tr`;
  if (amount >= 1e3) return `${Math.round(amount / 1e3)}k`;
  return `${amount}đ`;
}

export const RevenueChart: React.FC<RevenueChartProps> = ({
  dailyGroups,
  onSelectDay,
  activeDayKey,
}) => {
  const [chartMode, setChartMode] = useState<'revenue' | 'trips'>('revenue');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  // Sort chronological for chart (oldest to newest left-to-right)
  const sortedData = [...dailyGroups].sort((a, b) => a.dayKey.localeCompare(b.dayKey));

  if (sortedData.length === 0) return null;

  const maxVal = chartMode === 'revenue'
    ? Math.max(...sortedData.map((d) => d.totalBeforeDiscount || d.totalReceived), 100000)
    : Math.max(...sortedData.map((d) => d.receipts.length), 5);

  const chartHeight = 180;
  const chartWidth = 560;
  const paddingX = 40;
  const paddingY = 24;
  const availableWidth = chartWidth - paddingX * 2;
  const availableHeight = chartHeight - paddingY * 2;

  const barWidth = Math.max(12, Math.min(36, availableWidth / sortedData.length - 8));
  const spacing = (availableWidth - barWidth * sortedData.length) / Math.max(1, sortedData.length - 1);

  const activeGroup = hoveredIndex !== null && sortedData[hoveredIndex]
    ? sortedData[hoveredIndex]
    : activeDayKey
      ? sortedData.find((d) => d.dayKey === activeDayKey) || sortedData[sortedData.length - 1]
      : sortedData[sortedData.length - 1];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-sm">
      {/* Chart Header & Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <IconTile tone="brand" size="md">
            <IconBarChart className="w-4 h-4" />
          </IconTile>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 truncate">
              Biểu đồ cột
            </h3>
            <p className="text-xs text-slate-500 truncate">
              {chartMode === 'revenue' ? 'Doanh thu theo ngày' : 'Số chuyến theo ngày'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl shrink-0 border border-slate-200/60">
          <button
            type="button"
            onClick={() => setChartMode('revenue')}
            className={`min-h-[36px] px-2.5 sm:px-3 rounded-lg text-xs font-medium transition-colors flex items-center gap-1 whitespace-nowrap ${
              chartMode === 'revenue'
                ? 'bg-white text-[#007070] shadow-sm font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <IconRevenue active={chartMode === 'revenue'} className="w-3.5 h-3.5" />
            <span className="sm:hidden">Thu</span>
            <span className="hidden sm:inline">Doanh thu</span>
          </button>
          <button
            type="button"
            onClick={() => setChartMode('trips')}
            className={`min-h-[36px] px-2.5 sm:px-3 rounded-lg text-xs font-medium transition-colors flex items-center gap-1 whitespace-nowrap ${
              chartMode === 'trips'
                ? 'bg-white text-[#007070] shadow-sm font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <IconTrend active={chartMode === 'trips'} className="w-3.5 h-3.5" />
            <span className="sm:hidden">Chuyến</span>
            <span className="hidden sm:inline">Số chuyến</span>
          </button>
        </div>
      </div>

      {/* Active Selection Tooltip Banner */}
      {activeGroup && (
        <div className="rounded-xl bg-teal-50/80 border border-teal-200/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <IconCalendar className="w-4 h-4 text-[#007070]" />
            <span className="font-semibold text-slate-900">{activeGroup.dayTitle}</span>
            <span className="text-slate-500">({activeGroup.receipts.length} chuyến)</span>
          </div>
          <div className="flex items-center gap-3 tabular-nums">
            <span className="font-bold text-[#007070]">
              Thực nhận: {Math.round(activeGroup.totalReceived).toLocaleString('vi-VN')}đ
            </span>
            {activeGroup.totalDiscount > 0 && (
              <span className="text-amber-700 font-medium">
                KM: -{Math.round(activeGroup.totalDiscount).toLocaleString('vi-VN')}đ
              </span>
            )}
          </div>
        </div>
      )}

      {/* SVG Interactive Chart Canvas */}
      <div className="relative w-full overflow-x-auto pb-2">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full h-[180px] sm:h-[210px] select-none"
          onMouseLeave={() => setHoveredIndex(null)}
        >
          <defs>
            <linearGradient id="tealGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#008080" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#2DD4BF" stopOpacity="0.4" />
            </linearGradient>
            <linearGradient id="amberGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#FDE68A" stopOpacity="0.3" />
            </linearGradient>
          </defs>

          {/* Grid lines */}
          {[0, 0.25, 0.5, 0.75, 1.0].map((ratio, idx) => {
            const y = paddingY + availableHeight * (1 - ratio);
            const val = maxVal * ratio;
            return (
              <g key={idx}>
                <line
                  x1={paddingX}
                  y1={y}
                  x2={chartWidth - paddingX}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={paddingX - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="text-[9px] fill-slate-400 font-mono"
                >
                  {chartMode === 'revenue' ? formatVndShort(val) : Math.round(val)}
                </text>
              </g>
            );
          })}

          {/* Bars & Interactive Areas */}
          {sortedData.map((group, idx) => {
            const val = chartMode === 'revenue' ? group.totalReceived : group.receipts.length;
            const discountVal = chartMode === 'revenue' ? group.totalDiscount : 0;
            
            const barH = Math.max(4, (val / maxVal) * availableHeight);
            const discountH = chartMode === 'revenue' ? Math.max(0, (discountVal / maxVal) * availableHeight) : 0;

            const x = paddingX + idx * (barWidth + spacing) + (sortedData.length === 1 ? availableWidth / 2 - barWidth / 2 : 0);
            const y = paddingY + availableHeight - barH;
            const yDiscount = y - discountH;

            const isSelected = activeDayKey === group.dayKey || (hoveredIndex === idx);

            return (
              <g
                key={group.dayKey}
                className="cursor-pointer transition-opacity"
                onMouseEnter={() => setHoveredIndex(idx)}
                onClick={() => onSelectDay?.(group.dayKey)}
              >
                {/* Background hover highlight */}
                {isSelected && (
                  <rect
                    x={x - 6}
                    y={paddingY}
                    width={barWidth + 12}
                    height={availableHeight}
                    rx="6"
                    fill="#F0FDFA"
                    opacity="0.8"
                  />
                )}

                {/* Discount Stack Bar */}
                {discountH > 0 && (
                  <rect
                    x={x}
                    y={yDiscount}
                    width={barWidth}
                    height={discountH}
                    rx="3"
                    fill="url(#amberGradient)"
                    className="transition-all duration-200"
                  />
                )}

                {/* Main Value Bar */}
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barH}
                  rx="4"
                  fill={isSelected ? '#007070' : 'url(#tealGradient)'}
                  className="transition-all duration-200 hover:brightness-110"
                />

                {/* X-Axis Date Label */}
                <text
                  x={x + barWidth / 2}
                  y={chartHeight - 6}
                  textAnchor="middle"
                  className={`text-[9px] font-medium ${isSelected ? 'fill-[#007070] font-bold' : 'fill-slate-500'}`}
                >
                  {group.dateDisplay.slice(0, 5)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#008080]" />
            Thực nhận
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            Khuyến mại
          </span>
        </div>
        <span className="truncate">Chạm cột để lọc</span>
      </div>
    </div>
  );
};
