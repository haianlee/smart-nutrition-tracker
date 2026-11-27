import React, { useState } from 'react';
import { Bookmark, Zap, Trash2, Plus, X, Check } from 'lucide-react';
import { getLocalTimeStr } from '../utils/dateUtils';

const MEAL_TYPE_LABELS = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  snack: '點心'
};

export default function SavedCombosSection({
  combos = [],
  mealsForDate = [],
  selectedDate,
  activeMealType,
  onComboApplied,
  onComboCreated,
  onComboDeleted,
  onStatusMsg
}) {
  const [applyingId, setApplyingId] = useState(null);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [comboName, setComboName] = useState('');
  const [selectedMealIds, setSelectedMealIds] = useState([]);
  const [isSaving, setIsSaving] = useState(false);

  const openSaveFromTodayModal = () => {
    if (mealsForDate.length === 0) {
      onStatusMsg?.('當日尚無餐點紀錄可存成套餐，請先記錄至少一筆餐點！');
      return;
    }
    // Pre-select meals matching current activeMealType if any, otherwise all meals for the day
    const matching = mealsForDate.filter(m => m.mealType === activeMealType);
    const defaultSelected = matching.length > 0 ? matching.map(m => m.id) : mealsForDate.map(m => m.id);
    setSelectedMealIds(defaultSelected);
    setComboName(`我的${MEAL_TYPE_LABELS[activeMealType] || '常用'}套餐`);
    setSaveModalOpen(true);
  };

  const toggleMealSelection = (id) => {
    setSelectedMealIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleCreateCombo = async () => {
    const picked = mealsForDate.filter(m => selectedMealIds.includes(m.id));
    if (picked.length === 0) {
      onStatusMsg?.('請至少勾選一項食物');
      return;
    }
    if (!comboName.trim()) {
      onStatusMsg?.('請輸入套餐名稱');
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch('/api/combos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: comboName.trim(),
          mealType: activeMealType || 'lunch',
          items: picked.map(m => ({
            foodName: m.foodName,
            estimatedWeightG: m.estimatedWeightG,
            calories: m.calories,
            macros: m.macros,
            ingredients: m.ingredients || [],
            confidenceNote: m.confidenceNote || ''
          }))
        })
      });
      if (!res.ok) throw new Error('建立套餐失敗');
      const created = await res.json();
      onComboCreated?.(created);
      setSaveModalOpen(false);
      setComboName('');
      onStatusMsg?.(`⭐ 已將「${created.name}」加入我的常用套餐！`);
    } catch (err) {
      onStatusMsg?.(`建立套餐失敗: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleApplyCombo = async (combo) => {
    setApplyingId(combo.id);
    try {
      const res = await fetch(`/api/combos/${combo.id}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: selectedDate,
          time: getLocalTimeStr(),
          mealType: activeMealType || combo.mealType || 'lunch'
        })
      });
      if (!res.ok) throw new Error('加入套餐失敗');
      const data = await res.json();
      onComboApplied?.(data.addedMeals || []);
      onStatusMsg?.(`⚡ 已一鍵加入套餐「${combo.name}」（共 ${combo.totalCalories} kcal）！`);
    } catch (err) {
      onStatusMsg?.(`套用失敗: ${err.message}`);
    } finally {
      setApplyingId(null);
    }
  };

  const handleDeleteCombo = async (e, combo) => {
    e.stopPropagation();
    if (!window.confirm(`確定刪除常用套餐「${combo.name}」？`)) return;
    try {
      const res = await fetch(`/api/combos/${combo.id}`, { method: 'DELETE' });
      if (res.ok) {
        onComboDeleted?.(combo.id);
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="bg-white rounded-3xl p-4 shadow-sm border border-slate-200">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1.5">
          <Bookmark size={16} className="text-amber-500" />
          <h3 className="text-sm font-bold text-slate-800">我的常用套餐</h3>
          <span className="text-[10px] text-slate-400 font-medium">({combos.length})</span>
        </div>

        <button
          type="button"
          onClick={openSaveFromTodayModal}
          className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded-xl flex items-center gap-1 transition active:scale-95"
        >
          <Plus size={12} />
          從今日存成套餐
        </button>
      </div>

      {combos.length === 0 ? (
        <div className="text-xs text-slate-400 bg-slate-50/80 border border-dashed border-slate-200 rounded-2xl p-3 text-center">
          尚未建立常用套餐。可將固定吃的早餐或外食組合「從今日存成套餐」，下次 1 秒一鍵登錄！
        </div>
      ) : (
        <div className="flex gap-2.5 overflow-x-auto pb-1 -mx-1 px-1">
          {combos.map(combo => (
            <div
              key={combo.id}
              className="shrink-0 w-52 bg-gradient-to-br from-slate-50 to-emerald-50/30 border border-slate-200 rounded-2xl p-3 flex flex-col justify-between gap-2"
            >
              <div>
                <div className="flex items-start justify-between gap-1">
                  <span className="text-xs font-bold text-slate-800 line-clamp-1">
                    {combo.name}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteCombo(e, combo)}
                    className="text-slate-300 hover:text-rose-500 p-0.5 transition shrink-0"
                    title="刪除套餐"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <p className="text-[10px] text-slate-500 line-clamp-1 mt-0.5">
                  {combo.items.map(i => i.foodName).join(' + ')}
                </p>
                <div className="flex items-center gap-2 mt-1.5 text-[11px]">
                  <span className="font-bold text-amber-600">{combo.totalCalories} kcal</span>
                  <span className="text-slate-300">•</span>
                  <span className="font-semibold text-rose-600">P {combo.totalProteinG}g</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleApplyCombo(combo)}
                disabled={applyingId === combo.id}
                className="w-full py-1.5 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1 transition active:scale-95 disabled:opacity-60"
              >
                <Zap size={12} />
                <span>{applyingId === combo.id ? '加入中...' : '一鍵加入今日'}</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Save Combo Modal */}
      {saveModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <Bookmark size={16} className="text-amber-500" />
                將餐點存為「我的常用套餐」
              </h4>
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-600 block mb-1">套餐名稱</label>
                <input
                  type="text"
                  value={comboName}
                  onChange={(e) => setComboName(e.target.value)}
                  placeholder="例：超商高蛋白早餐、平日減脂午餐"
                  className="w-full text-sm px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-600 block mb-1.5">
                  勾選要納入套餐的食物（{selectedMealIds.length} 項）
                </label>
                <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-2xl">
                  {mealsForDate.map(m => {
                    const checked = selectedMealIds.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs cursor-pointer transition ${
                          checked ? 'bg-emerald-50/50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleMealSelection(m.id)}
                            className="accent-emerald-600 w-4 h-4 rounded"
                          />
                          <span className="font-medium text-slate-800 truncate">{m.foodName}</span>
                        </div>
                        <span className="text-amber-600 font-semibold shrink-0">{m.calories} kcal</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCreateCombo}
                  disabled={isSaving || selectedMealIds.length === 0}
                  className="flex-1 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
                >
                  <Check size={16} />
                  {isSaving ? '儲存中...' : '確認存成套餐'}
                </button>
                <button
                  type="button"
                  onClick={() => setSaveModalOpen(false)}
                  className="px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-medium"
                >
                  取消
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
