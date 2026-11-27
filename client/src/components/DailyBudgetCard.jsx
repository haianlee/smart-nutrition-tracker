import React from 'react';
import { Flame, Beef, Sparkles } from 'lucide-react';

function CircularRing({ percent, colorClass, trackClass, size = 86, strokeWidth = 8, children }) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className={trackClass}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className={`${colorClass} transition-all duration-500 ease-out`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-1">
        {children}
      </div>
    </div>
  );
}

export default function DailyBudgetCard({ meals = [], settings = {}, selectedDate, todayStr }) {
  const targetCalories = Number(settings.targetCalories) || 1900;
  const tdee = Number(settings.tdee) || 2200;
  const targetProtein = Number(settings.targetMacros?.proteinG) || 130;
  const targetCarbs = Number(settings.targetMacros?.carbsG) || 200;
  const targetFat = Number(settings.targetMacros?.fatG) || 60;

  const eatenCalories = Math.round(meals.reduce((acc, m) => acc + (Number(m.calories) || 0), 0));
  const eatenProtein = Math.round(meals.reduce((acc, m) => acc + (Number(m.macros?.proteinG) || 0), 0) * 10) / 10;
  const eatenCarbs = Math.round(meals.reduce((acc, m) => acc + (Number(m.macros?.carbsG) || 0), 0) * 10) / 10;
  const eatenFat = Math.round(meals.reduce((acc, m) => acc + (Number(m.macros?.fatG) || 0), 0) * 10) / 10;
  const eatenFiber = Math.round(meals.reduce((acc, m) => acc + (Number(m.macros?.fiberG) || 0), 0) * 10) / 10;

  const remainingCalories = targetCalories - eatenCalories;
  const calPercent = targetCalories > 0 ? Math.round((eatenCalories / targetCalories) * 100) : 0;
  const isOverTdee = eatenCalories > tdee;
  const isOverTarget = remainingCalories < 0;

  const remainingProtein = Math.round((targetProtein - eatenProtein) * 10) / 10;
  const proteinPercent = targetProtein > 0 ? Math.round((eatenProtein / targetProtein) * 100) : 0;
  const proteinReached = remainingProtein <= 0;

  const calRingColor = isOverTdee
    ? 'stroke-rose-500'
    : isOverTarget
      ? 'stroke-amber-500'
      : 'stroke-emerald-500';

  const proteinRingColor = proteinReached ? 'stroke-emerald-500' : 'stroke-rose-500';

  const carbsPct = Math.min(100, Math.round((eatenCarbs / targetCarbs) * 100));
  const fatPct = Math.min(100, Math.round((eatenFat / targetFat) * 100));

  const dateLabel = selectedDate === todayStr ? '今日' : selectedDate;

  return (
    <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-sm border border-slate-200">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-1.5">
          <Sparkles size={15} className="text-emerald-500" />
          <h2 className="text-sm font-bold text-slate-800">{dateLabel}剩餘額度</h2>
        </div>
        <span className="text-[11px] font-medium text-slate-400">
          TDEE {tdee} kcal • {meals.length} 筆紀錄
        </span>
      </div>

      {/* Two Main Progress Rings: Calories & Protein */}
      <div className="grid grid-cols-2 gap-3">
        {/* Calories Ring */}
        <div className="flex items-center gap-3 bg-slate-50/80 border border-slate-100 rounded-2xl p-3">
          <CircularRing
            percent={calPercent}
            colorClass={calRingColor}
            trackClass="stroke-slate-200"
            size={76}
            strokeWidth={7}
          >
            <span className={`text-[10px] font-semibold leading-none ${isOverTdee ? 'text-rose-600' : isOverTarget ? 'text-amber-600' : 'text-emerald-600'}`}>
              {isOverTarget ? '超標' : '還可吃'}
            </span>
            <span className={`text-sm font-black leading-tight mt-0.5 ${isOverTdee ? 'text-rose-600' : isOverTarget ? 'text-amber-600' : 'text-slate-800'}`}>
              {isOverTarget ? `+${Math.abs(remainingCalories)}` : remainingCalories}
            </span>
            <span className="text-[9px] text-slate-400 leading-none">kcal</span>
          </CircularRing>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-xs font-bold text-slate-700">
              <Flame size={13} className="text-amber-500 shrink-0" />
              <span className="truncate">熱量額度</span>
            </div>
            <div className="text-xs text-slate-600 mt-1 font-semibold">
              {eatenCalories} <span className="text-[10px] font-normal text-slate-400">/ {targetCalories}</span>
            </div>
            <div className={`text-[10px] mt-0.5 font-medium ${tdee - eatenCalories >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
              {tdee - eatenCalories >= 0 ? `赤字 -${tdee - eatenCalories}` : `盈餘 +${eatenCalories - tdee}`}
            </div>
          </div>
        </div>

        {/* Protein Ring */}
        <div className="flex items-center gap-3 bg-slate-50/80 border border-slate-100 rounded-2xl p-3">
          <CircularRing
            percent={proteinPercent}
            colorClass={proteinRingColor}
            trackClass="stroke-slate-200"
            size={76}
            strokeWidth={7}
          >
            <span className={`text-[10px] font-semibold leading-none ${proteinReached ? 'text-emerald-600' : 'text-rose-500'}`}>
              {proteinReached ? '已達標' : '還差'}
            </span>
            <span className={`text-sm font-black leading-tight mt-0.5 ${proteinReached ? 'text-emerald-600' : 'text-slate-800'}`}>
              {proteinReached ? '✓' : `${Math.ceil(remainingProtein)}g`}
            </span>
            <span className="text-[9px] text-slate-400 leading-none">{proteinPercent}%</span>
          </CircularRing>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-xs font-bold text-slate-700">
              <Beef size={13} className="text-rose-500 shrink-0" />
              <span className="truncate">蛋白質</span>
            </div>
            <div className="text-xs text-slate-600 mt-1 font-semibold">
              {eatenProtein}g <span className="text-[10px] font-normal text-slate-400">/ {targetProtein}g</span>
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">
              {proteinReached ? '肌肉修復滿分 💪' : '優先補足蛋白質'}
            </div>
          </div>
        </div>
      </div>

      {/* Compact Secondary Macros Bar (Carbs / Fat / Fiber) */}
      <div className="grid grid-cols-3 gap-2.5 mt-3 pt-2.5 border-t border-slate-100">
        <div>
          <div className="flex justify-between text-[10px] mb-1">
            <span className="text-amber-700 font-semibold">碳水</span>
            <span className="text-slate-500">{eatenCarbs}/{targetCarbs}g</span>
          </div>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-400 rounded-full transition-all duration-500"
              style={{ width: `${carbsPct}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex justify-between text-[10px] mb-1">
            <span className="text-cyan-700 font-semibold">脂肪</span>
            <span className="text-slate-500">{eatenFat}/{targetFat}g</span>
          </div>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-cyan-400 rounded-full transition-all duration-500"
              style={{ width: `${fatPct}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex justify-between text-[10px] mb-1">
            <span className="text-emerald-700 font-semibold">膳食纖維</span>
            <span className="text-slate-500">{eatenFiber}/25g</span>
          </div>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-400 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, Math.round((eatenFiber / 25) * 100))}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
