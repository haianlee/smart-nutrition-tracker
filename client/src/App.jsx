import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import Navbar from './components/Navbar';
import BottomNav from './components/BottomNav';
import FoodCapture from './components/FoodCapture';
import ErrorBoundary from './components/ErrorBoundary';
import { getLocalDateStr } from './utils/dateUtils';

const WeightTracker = lazy(() => import('./components/WeightTracker'));
const ChartsView = lazy(() => import('./components/ChartsView'));
const ReportsView = lazy(() => import('./components/ReportsView'));
const SettingsModal = lazy(() => import('./components/SettingsModal'));

function TabLoader() {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-slate-400 text-xs gap-2">
      <div className="w-6 h-6 border-2 border-emerald-500/30 border-t-emerald-600 rounded-full animate-spin" />
      <span>載入中...</span>
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState('food');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const todayStr = getLocalDateStr();
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [mealsForDate, setMealsForDate] = useState([]);
  const [weights, setWeights] = useState([]);
  const [combos, setCombos] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('nt_combos') || '[]');
    } catch {
      return [];
    }
  });
  const [settings, setSettings] = useState(() => {
    try {
      const cached = JSON.parse(localStorage.getItem('nt_settings') || '{}');
      return {
        tdee: cached.tdee || 2200,
        targetCalories: cached.targetCalories || 1900,
        userProfile: {
          gender: 'male',
          age: 28,
          heightCm: 175,
          weightKg: 70,
          activityLevel: 'moderate',
          ...(cached.userProfile || {})
        },
        ...cached
      };
    } catch (e) {
      return {
        tdee: 2200,
        targetCalories: 1900,
        userProfile: { gender: 'male', age: 28, heightCm: 175, weightKg: 70, activityLevel: 'moderate' }
      };
    }
  });

  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;

  const fetchMealsForDate = async (date) => {
    // 0ms instant switch from local cache first
    try {
      const cachedMeals = JSON.parse(localStorage.getItem('nt_all_meals') || '[]');
      if (cachedMeals.length > 0) {
        setMealsForDate(cachedMeals.filter(m => m.date === date));
      }
    } catch { /* ignore */ }

    try {
      const mealRes = await fetch(`/api/meals?date=${date}`);
      if (mealRes.ok) {
        const data = await mealRes.json();
        if (selectedDateRef.current === date) {
          setMealsForDate(data);
        }
      }
    } catch (err) {
      console.error('Error fetching meals for date:', err);
    }
  };

  const fetchAllData = async () => {
    const activeDate = selectedDateRef.current;
    try {
      // 1. Immediately show cached data from phone storage
      const cachedMeals = JSON.parse(localStorage.getItem('nt_all_meals') || '[]');
      const cachedWeights = JSON.parse(localStorage.getItem('nt_all_weights') || '[]');
      const cachedCombos = JSON.parse(localStorage.getItem('nt_combos') || '[]');
      const cachedSettings = JSON.parse(localStorage.getItem('nt_settings') || 'null');

      if (cachedSettings) {
        setSettings(prev => ({ ...prev, ...cachedSettings }));
      }
      if (cachedWeights.length > 0) {
        setWeights(cachedWeights);
      }
      if (cachedCombos.length > 0) {
        setCombos(cachedCombos);
      }
      if (cachedMeals.length > 0) {
        setMealsForDate(cachedMeals.filter(m => m.date === activeDate));
      }

      // 2. Parallel fetch all server endpoints simultaneously (reduces startup wait by ~60%)
      const [allMealsRes, weightRes, settingsRes, combosRes] = await Promise.all([
        fetch('/api/meals'),
        fetch('/api/weights'),
        fetch('/api/settings'),
        fetch('/api/combos')
      ]);

      const allServerMeals = allMealsRes.ok ? await allMealsRes.json() : [];
      const allServerWeights = weightRes.ok ? await weightRes.json() : [];
      const allServerCombos = combosRes.ok ? await combosRes.json() : [];

      // If server has fewer items than local phone cache (e.g. Render redeploy wiped server disk), auto-restore!
      if (
        cachedMeals.length > allServerMeals.length ||
        cachedWeights.length > allServerWeights.length ||
        cachedCombos.length > allServerCombos.length
      ) {
        console.log('🔄 偵測到雲端新部署重置，手機端自動向伺服器同步還原舊紀錄與設定...');
        await fetch('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            meals: cachedMeals,
            weights: cachedWeights,
            combos: cachedCombos,
            settings: cachedSettings
          })
        });
        setMealsForDate(cachedMeals.filter(m => m.date === selectedDateRef.current));
        setWeights(cachedWeights);
        setCombos(cachedCombos);
      } else {
        // Server has equal or more data, update phone cache
        if (allServerMeals.length > 0) {
          localStorage.setItem('nt_all_meals', JSON.stringify(allServerMeals));
          setMealsForDate(allServerMeals.filter(m => m.date === selectedDateRef.current));
        } else {
          setMealsForDate([]);
        }
        if (allServerWeights.length > 0) {
          localStorage.setItem('nt_all_weights', JSON.stringify(allServerWeights));
          setWeights(allServerWeights);
        }
        if (allServerCombos.length > 0) {
          localStorage.setItem('nt_combos', JSON.stringify(allServerCombos));
          setCombos(allServerCombos);
        }
      }

      // 3. Restore settings (Profile, TDEE, Notifications)
      if (settingsRes.ok) {
        const data = await settingsRes.json();
        const serverIsDefault = !data.isCustomized;
        const hasCached = cachedSettings && (cachedSettings.isCustomized || cachedSettings.userProfile);

        // If server settings were wiped by Render redeployment, auto-restore entire cached settings!
        if (serverIsDefault && hasCached) {
          console.log('🔄 偵測到伺服器設定為全新預設值，手機端自動向伺服器同步還原個人體態與通報設定...');
          const mergedToRestore = {
            ...data,
            ...cachedSettings,
            isCustomized: true
          };
          await fetch('/api/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(mergedToRestore)
          });
          setSettings(mergedToRestore);
        } else {
          const activeSettings = {
            ...data,
            ...(hasCached ? {
              userProfile: { ...(data.userProfile || {}), ...(cachedSettings.userProfile || {}) },
              tdee: cachedSettings.tdee || data.tdee,
              targetCalories: cachedSettings.targetCalories || data.targetCalories,
              targetMacros: { ...(data.targetMacros || {}), ...(cachedSettings.targetMacros || {}) }
            } : {})
          };
          setSettings(activeSettings);

          if (data.isCustomized || data.notifications?.emailRecipient) {
            const currentLocal = JSON.parse(localStorage.getItem('nt_settings') || '{}');
            localStorage.setItem('nt_settings', JSON.stringify({
              ...currentLocal,
              ...activeSettings,
              isCustomized: true,
              notifications: {
                ...currentLocal.notifications,
                ...data.notifications,
                smtpPass: (data.notifications?.smtpPass && data.notifications.smtpPass !== '********')
                  ? data.notifications.smtpPass
                  : (currentLocal.notifications?.smtpPass || '')
              }
            }));
          }
        }
      }
    } catch (err) {
      console.error('Sync error (using phone offline cache):', err);
      const cachedMeals = JSON.parse(localStorage.getItem('nt_all_meals') || '[]');
      setMealsForDate(cachedMeals.filter(m => m.date === selectedDateRef.current));
    }
  };

  // Run full sync ONLY once on app launch
  const isInitialMount = useRef(true);
  useEffect(() => {
    fetchAllData();
  }, []);

  // On date switch, do instant lightweight lookup instead of full database sync
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    fetchMealsForDate(selectedDate);
  }, [selectedDate]);

  const dateCalories = mealsForDate.reduce((acc, m) => acc + (Number(m.calories) || 0), 0);
  const latestWeight = weights.length > 0 ? weights[weights.length - 1].weightKg : null;

  const handleMealAdded = (newMeal) => {
    // Update state
    if (newMeal.date === selectedDate) {
      setMealsForDate(prev => [newMeal, ...prev]);
    } else {
      setSelectedDate(newMeal.date);
    }
    // Update local cache
    const cachedMeals = JSON.parse(localStorage.getItem('nt_all_meals') || '[]');
    const updatedAll = [newMeal, ...cachedMeals.filter(m => m.id !== newMeal.id)];
    localStorage.setItem('nt_all_meals', JSON.stringify(updatedAll));
  };

  const handleMealsBatchAdded = (newMeals = []) => {
    if (!newMeals.length) return;
    const forCurrent = newMeals.filter(m => m.date === selectedDate);
    if (forCurrent.length > 0) {
      setMealsForDate(prev => [...forCurrent, ...prev]);
    }
    const cachedMeals = JSON.parse(localStorage.getItem('nt_all_meals') || '[]');
    const newIds = new Set(newMeals.map(m => m.id));
    const updatedAll = [...newMeals, ...cachedMeals.filter(m => !newIds.has(m.id))];
    localStorage.setItem('nt_all_meals', JSON.stringify(updatedAll));
  };

  const handleComboCreated = (newCombo) => {
    setCombos(prev => {
      const updated = [newCombo, ...prev.filter(c => c.id !== newCombo.id)];
      localStorage.setItem('nt_combos', JSON.stringify(updated));
      return updated;
    });
  };

  const handleComboDeleted = (comboId) => {
    setCombos(prev => {
      const updated = prev.filter(c => c.id !== comboId);
      localStorage.setItem('nt_combos', JSON.stringify(updated));
      return updated;
    });
  };

  const handleMealUpdated = (updatedMeal) => {
    if (updatedMeal.date === selectedDate) {
      setMealsForDate(prev => prev.map(m => m.id === updatedMeal.id ? updatedMeal : m));
    } else {
      setMealsForDate(prev => prev.filter(m => m.id !== updatedMeal.id));
    }
    // Update local cache
    const cachedMeals = JSON.parse(localStorage.getItem('nt_all_meals') || '[]');
    const updatedAll = cachedMeals.map(m => m.id === updatedMeal.id ? updatedMeal : m);
    localStorage.setItem('nt_all_meals', JSON.stringify(updatedAll));
  };

  const handleMealDeleted = async (id) => {
    try {
      const res = await fetch(`/api/meals/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setMealsForDate(prev => prev.filter(m => m.id !== id));
        const cachedMeals = JSON.parse(localStorage.getItem('nt_all_meals') || '[]');
        const updatedAll = cachedMeals.filter(m => m.id !== id);
        localStorage.setItem('nt_all_meals', JSON.stringify(updatedAll));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleWeightSaved = (newRecord) => {
    setWeights(prev => {
      const filtered = prev.filter(w => w.date !== newRecord.date);
      const updated = [...filtered, newRecord].sort((a, b) => a.date.localeCompare(b.date));
      localStorage.setItem('nt_all_weights', JSON.stringify(updated));
      return updated;
    });
  };

  const handleWeightDeleted = async (id) => {
    try {
      const res = await fetch(`/api/weights/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setWeights(prev => {
          const updated = prev.filter(w => w.id !== id);
          localStorage.setItem('nt_all_weights', JSON.stringify(updated));
          return updated;
        });
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col selection:bg-emerald-500 selection:text-white">
      {/* Top Navbar */}
      <Navbar
        onOpenSettings={() => setSettingsOpen(true)}
        todayWeight={latestWeight}
        todayCalories={dateCalories}
        tdee={settings.tdee || 2200}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-2xl w-full mx-auto p-4 sm:p-5">
        <ErrorBoundary key={activeTab}>
          <Suspense fallback={<TabLoader />}>
            {activeTab === 'food' && (
              <FoodCapture
                selectedDate={selectedDate}
                setSelectedDate={setSelectedDate}
                meals={mealsForDate}
                settings={settings}
                combos={combos}
                onMealAdded={handleMealAdded}
                onMealsBatchAdded={handleMealsBatchAdded}
                onMealUpdated={handleMealUpdated}
                onMealDeleted={handleMealDeleted}
                onComboCreated={handleComboCreated}
                onComboDeleted={handleComboDeleted}
                onRefresh={fetchAllData}
              />
            )}

            {activeTab === 'weight' && (
              <WeightTracker
                weights={weights}
                onWeightSaved={handleWeightSaved}
                onWeightDeleted={handleWeightDeleted}
                heightCm={settings.userProfile?.heightCm || 175}
              />
            )}

            {activeTab === 'charts' && (
              <ChartsView
                tdee={settings.tdee || 2200}
                targetCalories={settings.targetCalories || 1900}
              />
            )}

            {activeTab === 'reports' && (
              <ReportsView
                currentDate={selectedDate}
                onDataChanged={fetchAllData}
              />
            )}
          </Suspense>
        </ErrorBoundary>
      </main>

      {/* Fixed Bottom Navigation */}
      <BottomNav activeTab={activeTab} setActiveTab={setActiveTab} />

      {/* Settings Modal */}
      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            isOpen={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            onSettingsUpdated={(newSettings) => setSettings(newSettings)}
            onDataRestored={fetchAllData}
          />
        </Suspense>
      )}
    </div>
  );
}
