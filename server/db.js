import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { COMMON_TAIWAN_FOODS } from './nutritionDb.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function getSystemDateStr() {
  const now = new Date();
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: process.env.TZ || 'Asia/Taipei' }).format(now);
  } catch (e) {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

export function getSystemTimeStr() {
  const now = new Date();
  try {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: process.env.TZ || 'Asia/Taipei'
    }).format(now);
  } catch (e) {
    return now.toTimeString().slice(0, 5);
  }
}

const defaultData = {
  meals: [],
  weights: [],
  combos: [],
  dailyAdvice: {},
  settings: {
    isCustomized: false,
    updatedAt: null,
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: 'gemini-3.6-flash',
    userProfile: {
      gender: 'male',
      age: 28,
      heightCm: 175,
      weightKg: 70,
      activityLevel: 'moderate' // sedentary, light, moderate, active, very_active
    },
    tdee: 2200,
    targetCalories: 1900, // Default 300 kcal deficit
    targetMacros: {
      proteinG: 130,
      carbsG: 200,
      fatG: 60
    },
    notifications: {
      emailRecipient: '',
      // Option B: Google Apps Script Webhook (Zero-domain Gmail Relay & Google Drive Backup)
      gasWebhookUrl: '',
      googleDriveBackupEnabled: true,
      lastDriveBackupAt: null,
      // Option C: Telegram Bot & LINE
      telegramBotToken: '',
      telegramChatId: '',
      lineToken: '',
      lineUserId: '',
      // Legacy / Custom SMTP
      smtpHost: 'smtp.gmail.com',
      smtpPort: 587,
      smtpSecure: false,
      smtpUser: '',
      smtpPass: '',
      smtpFrom: 'Nutrition Tracker <no-reply@tracker.local>',
      resendApiKey: '',
      dailyDigestEnabled: true,
      dailyDigestTime: '22:00',
      weeklyDigestDay: 0 // Sunday
    }
  }
};

let dbCache = null;

function readDb() {
  if (dbCache) {
    return dbCache;
  }
  try {
    if (!fs.existsSync(DB_FILE)) {
      fs.writeFileSync(DB_FILE, JSON.stringify(defaultData, null, 2), 'utf-8');
      dbCache = JSON.parse(JSON.stringify(defaultData));
      return dbCache;
    }
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    dbCache = {
      meals: parsed.meals || [],
      weights: parsed.weights || [],
      combos: parsed.combos || [],
      dailyAdvice: parsed.dailyAdvice || {},
      settings: { ...defaultData.settings, ...(parsed.settings || {}) }
    };
    return dbCache;
  } catch (err) {
    console.error('Error reading database file:', err);
    return JSON.parse(JSON.stringify(defaultData));
  }
}

function writeDb(data) {
  dbCache = data;
  try {
    const tempFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tempFile, DB_FILE);
  } catch (err) {
    console.error('Error writing database file:', err);
  }
}

export const db = {
  // --- MEALS ---
  getMeals(filters = {}) {
    const data = readDb();
    let meals = data.meals;
    if (filters.date) {
      meals = meals.filter(m => m.date === filters.date);
    }
    if (filters.startDate && filters.endDate) {
      meals = meals.filter(m => m.date >= filters.startDate && m.date <= filters.endDate);
    }
    return meals.sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  },

  addMeal(meal) {
    const data = readDb();
    const newMeal = {
      id: `m_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      date: meal.date || getSystemDateStr(),
      time: meal.time || getSystemTimeStr(),
      mealType: meal.mealType || 'lunch', // breakfast, lunch, dinner, snack
      foodName: meal.foodName || '未知食物',
      estimatedWeightG: Number(meal.estimatedWeightG) || 0,
      calories: Number(meal.calories) || 0,
      macros: {
        proteinG: Number(meal.macros?.proteinG || meal.proteinG || 0),
        carbsG: Number(meal.macros?.carbsG || meal.carbsG || 0),
        fatG: Number(meal.macros?.fatG || meal.fatG || 0),
        fiberG: Number(meal.macros?.fiberG || meal.fiberG || 0)
      },
      ingredients: meal.ingredients || [],
      confidenceNote: meal.confidenceNote || '',
      imageUrl: meal.imageUrl || '',
      createdAt: new Date().toISOString()
    };
    data.meals.push(newMeal);
    writeDb(data);
    return newMeal;
  },

  updateMeal(id, updates) {
    const data = readDb();
    const index = data.meals.findIndex(m => m.id === id);
    if (index === -1) return null;

    const existing = data.meals[index];
    const newMacros = updates.macros || (updates.proteinG !== undefined ? {
      proteinG: Number(updates.proteinG) || 0,
      carbsG: Number(updates.carbsG) || 0,
      fatG: Number(updates.fatG) || 0,
      fiberG: Number(updates.fiberG) || 0
    } : existing.macros);

    data.meals[index] = {
      ...existing,
      ...updates,
      estimatedWeightG: updates.estimatedWeightG !== undefined ? Number(updates.estimatedWeightG) : existing.estimatedWeightG,
      calories: updates.calories !== undefined ? Number(updates.calories) : existing.calories,
      macros: {
        proteinG: Number(newMacros.proteinG) || 0,
        carbsG: Number(newMacros.carbsG) || 0,
        fatG: Number(newMacros.fatG) || 0,
        fiberG: Number(newMacros.fiberG) || 0
      },
      updatedAt: new Date().toISOString()
    };
    writeDb(data);
    return data.meals[index];
  },

  deleteMeal(id) {
    const data = readDb();
    const initialLen = data.meals.length;
    data.meals = data.meals.filter(m => m.id !== id);
    if (data.meals.length !== initialLen) {
      writeDb(data);
      return true;
    }
    return false;
  },

  // Auto-complete suggestions for previously entered or recognized foods
  getFoodSuggestions(query = '', limit = 8) {
    const data = readDb();
    const cleanQuery = (query || '').trim().toLowerCase();
    
    // Group meals by foodName, keeping the most recent entry and frequency
    const map = new Map();
    for (const m of data.meals) {
      const name = (m.foodName || '').trim();
      if (!name) continue;
      if (!map.has(name)) {
        map.set(name, {
          foodName: name,
          estimatedWeightG: m.estimatedWeightG,
          calories: m.calories,
          macros: m.macros,
          mealType: m.mealType,
          ingredients: m.ingredients,
          confidenceNote: m.confidenceNote,
          count: 1,
          lastUsed: m.createdAt || m.date
        });
      } else {
        const item = map.get(name);
        item.count += 1;
        if ((m.createdAt || m.date) > item.lastUsed) {
          item.estimatedWeightG = m.estimatedWeightG;
          item.calories = m.calories;
          item.macros = m.macros;
          item.mealType = m.mealType;
          item.ingredients = m.ingredients;
          item.lastUsed = m.createdAt || m.date;
        }
      }
    }

    let list = Array.from(map.values());
    if (cleanQuery) {
      list = list.filter(item => {
        const itemLower = item.foodName.toLowerCase();
        // 嚴格規則：候選名稱必須包含使用者輸入的關鍵字
        // 例如：打「鮪魚蛋餅」，候選若為「蛋餅」不包含「鮪魚蛋餅」，絕對不能出現！
        // 打「蛋餅」，候選若為「鮪魚蛋餅」則包含「蛋餅」，合理出現建議！
        return itemLower.includes(cleanQuery);
      });
    }

    // Sort: 完全相符排最前，其次以輸入關鍵字開頭的，再次以出現次數 (count) 與最近使用時間排序
    list.sort((a, b) => {
      const aLower = a.foodName.toLowerCase();
      const bLower = b.foodName.toLowerCase();
      const aExact = aLower === cleanQuery ? 1 : 0;
      const bExact = bLower === cleanQuery ? 1 : 0;
      if (aExact !== bExact) return bExact - aExact;

      const aStarts = aLower.startsWith(cleanQuery) ? 1 : 0;
      const bStarts = bLower.startsWith(cleanQuery) ? 1 : 0;
      if (aStarts !== bStarts) return bStarts - aStarts;

      return (b.count - a.count) || b.lastUsed.localeCompare(a.lastUsed);
    });

    // 若歷史記錄不足，補充台灣常見飲食資料庫中的吻合項目 (候選名稱必須包含 cleanQuery)
    if (cleanQuery && list.length < limit) {
      for (const item of COMMON_TAIWAN_FOODS) {
        const matchedName = item.names.find(n => n.toLowerCase().includes(cleanQuery));

        if (matchedName && !list.some(l => l.foodName === matchedName || l.foodName.startsWith(matchedName))) {
          const cnt = item.defaultCount || 1;
          const w = item.unitWeight * cnt;
          const cal = item.calories * cnt;
          list.push({
            foodName: cnt > 1 ? `${matchedName} (${cnt}顆)` : matchedName,
            estimatedWeightG: w,
            calories: cal,
            macros: {
              proteinG: Math.round(item.p * cnt * 10) / 10,
              carbsG: Math.round(item.c * cnt * 10) / 10,
              fatG: Math.round(item.f * cnt * 10) / 10,
              fiberG: Math.round(item.fib * cnt * 10) / 10
            },
            mealType: 'lunch',
            ingredients: [{ name: matchedName, weight_g: w, calories: cal }],
            confidenceNote: '台灣常用飲食資料庫推薦',
            count: 0,
            isCommonDb: true
          });
          if (list.length >= limit) break;
        }
      }
    }

    return list.slice(0, limit);
  },

  // --- WEIGHTS ---
  getWeights(filters = {}) {
    const data = readDb();
    let weights = data.weights;
    if (filters.date) {
      weights = weights.filter(w => w.date === filters.date);
    }
    if (filters.startDate && filters.endDate) {
      weights = weights.filter(w => w.date >= filters.startDate && w.date <= filters.endDate);
    }
    return weights.sort((a, b) => a.date.localeCompare(b.date));
  },

  addOrUpdateWeight(entry) {
    const data = readDb();
    const date = entry.date || getSystemDateStr();
    const index = data.weights.findIndex(w => w.date === date);
    
    const record = {
      id: index >= 0 ? data.weights[index].id : `w_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      date,
      time: entry.time || getSystemTimeStr(),
      weightKg: parseFloat(Number(entry.weightKg).toFixed(2)),
      bodyFatPct: entry.bodyFatPct !== undefined && entry.bodyFatPct !== null && entry.bodyFatPct !== '' ? parseFloat(Number(entry.bodyFatPct).toFixed(1)) : null,
      notes: entry.notes || '',
      updatedAt: new Date().toISOString()
    };

    if (index >= 0) {
      data.weights[index] = record;
    } else {
      data.weights.push(record);
    }
    writeDb(data);
    return record;
  },

  deleteWeight(id) {
    const data = readDb();
    const initialLen = data.weights.length;
    data.weights = data.weights.filter(w => w.id !== id);
    if (data.weights.length !== initialLen) {
      writeDb(data);
      return true;
    }
    return false;
  },

  // --- SETTINGS ---
  getSettings() {
    const data = readDb();
    return data.settings;
  },

  updateSettings(newSettings) {
    const data = readDb();
    const sanitizedNotifications = { ...(newSettings.notifications || {}) };
    if (sanitizedNotifications.smtpPass === '********') {
      if (data.settings.notifications?.smtpPass) {
        sanitizedNotifications.smtpPass = data.settings.notifications.smtpPass;
      } else {
        delete sanitizedNotifications.smtpPass;
      }
    }
    data.settings = {
      ...data.settings,
      ...newSettings,
      isCustomized: true,
      updatedAt: new Date().toISOString(),
      userProfile: {
        ...data.settings.userProfile,
        ...(newSettings.userProfile || {})
      },
      targetMacros: {
        ...data.settings.targetMacros,
        ...(newSettings.targetMacros || {})
      },
      notifications: {
        ...data.settings.notifications,
        ...sanitizedNotifications
      }
    };
    writeDb(data);
    return data.settings;
  },

  // --- STATS & CONTINUOUS TREND CALCULATION ---
  getContinuousTrends(days = 30) {
    const data = readDb();
    const todayStr = getSystemDateStr();
    const [ty, tm, td] = todayStr.split('-').map(Number);
    const dateList = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(ty, tm - 1, td - i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      dateList.push(`${y}-${m}-${day}`);
    }

    const tdee = data.settings.tdee || 2200;
    const targetCal = data.settings.targetCalories || 1900;

    // Map weights by date
    const weightMap = new Map();
    data.weights.forEach(w => weightMap.set(w.date, w.weightKg));

    // Map calories and macros by date
    const mealMap = new Map();
    data.meals.forEach(m => {
      if (!mealMap.has(m.date)) {
        mealMap.set(m.date, { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, mealCount: 0 });
      }
      const dayData = mealMap.get(m.date);
      dayData.calories += Number(m.calories) || 0;
      dayData.protein += Number(m.macros?.proteinG) || 0;
      dayData.carbs += Number(m.macros?.carbsG) || 0;
      dayData.fat += Number(m.macros?.fatG) || 0;
      dayData.fiber += Number(m.macros?.fiberG) || 0;
      dayData.mealCount += 1;
    });

    // Compute trends and 7-day Moving Average (7-day MA) for weights
    // Sort all known weights historically to allow continuous smoothing
    const allSortedWeights = [...data.weights].sort((a, b) => a.date.localeCompare(b.date));

    const result = dateList.map((dateStr, idx) => {
      const weight = weightMap.get(dateStr) || null;
      const mealInfo = mealMap.get(dateStr) || { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, mealCount: 0 };
      
      // Compute 7-day MA for weight: look at the 7 days ending on dateStr
      let windowSum = 0;
      let windowCount = 0;
      for (let offset = 0; offset < 7; offset++) {
        const [py, pm, pd] = dateStr.split('-').map(Number);
        const pastD = new Date(py, pm - 1, pd - offset);
        const y = pastD.getFullYear();
        const m = String(pastD.getMonth() + 1).padStart(2, '0');
        const day = String(pastD.getDate()).padStart(2, '0');
        const pastDateStr = `${y}-${m}-${day}`;
        const val = weightMap.get(pastDateStr);
        if (val !== undefined && val !== null) {
          windowSum += val;
          windowCount += 1;
        }
      }
      const movingAvg7 = windowCount > 0 ? parseFloat((windowSum / windowCount).toFixed(2)) : null;

      const deficit = mealInfo.calories > 0 ? tdee - mealInfo.calories : 0;

      return {
        date: dateStr,
        weight: weight,
        movingAvg7: movingAvg7,
        calories: mealInfo.calories,
        targetCalories: targetCal,
        tdee: tdee,
        deficit: deficit, // Positive means deficit (burned more than ate), negative means surplus
        isDeficit: deficit >= 0,
        protein: mealInfo.protein,
        carbs: mealInfo.carbs,
        fat: mealInfo.fat,
        fiber: mealInfo.fiber,
        mealCount: mealInfo.mealCount
      };
    });

    return result;
  },

  getDailySummary(dateStr) {
    const data = readDb();
    const date = dateStr || getSystemDateStr();
    const meals = data.meals.filter(m => m.date === date);
    const weightRecord = data.weights.find(w => w.date === date);

    let totalCalories = 0;
    let totalProtein = 0;
    let totalCarbs = 0;
    let totalFat = 0;
    let totalFiber = 0;

    meals.forEach(m => {
      totalCalories += Number(m.calories) || 0;
      totalProtein += Number(m.macros?.proteinG) || 0;
      totalCarbs += Number(m.macros?.carbsG) || 0;
      totalFat += Number(m.macros?.fatG) || 0;
      totalFiber += Number(m.macros?.fiberG) || 0;
    });

    const tdee = data.settings?.tdee || 2200;
    const targetCalories = data.settings?.targetCalories || 1900;
    const deficit = tdee - totalCalories;

    return {
      date,
      weight: weightRecord ? weightRecord.weightKg : null,
      bodyFat: weightRecord ? weightRecord.bodyFatPct : null,
      mealCount: meals.length,
      meals: meals.sort((a, b) => (a.time || '').localeCompare(b.time || '')),
      totalCalories,
      totalProtein,
      totalCarbs,
      totalFat,
      totalFiber,
      tdee,
      targetCalories,
      deficit,
      targetMacros: data.settings.targetMacros
    };
  },

  // --- AI DAILY ADVICE ---
  getDailyAdvice(date) {
    const data = readDb();
    const dateStr = date || getSystemDateStr();
    return data.dailyAdvice ? data.dailyAdvice[dateStr] || null : null;
  },

  saveDailyAdvice(date, advice) {
    const data = readDb();
    if (!data.dailyAdvice) {
      data.dailyAdvice = {};
    }
    const dateStr = date || getSystemDateStr();
    data.dailyAdvice[dateStr] = advice;
    writeDb(data);
    return advice;
  },

  // --- SAVED MEAL COMBOS (我的常用套餐) ---
  getCombos() {
    const data = readDb();
    return [...(data.combos || [])].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  },

  addCombo(combo) {
    const data = readDb();
    if (!Array.isArray(data.combos)) data.combos = [];
    const items = Array.isArray(combo.items) ? combo.items : [];
    const totalCalories = items.reduce((s, i) => s + (Number(i.calories) || 0), 0);
    const totalProteinG = Math.round(items.reduce((s, i) => s + (Number(i.macros?.proteinG ?? i.proteinG) || 0), 0) * 10) / 10;
    const totalCarbsG = Math.round(items.reduce((s, i) => s + (Number(i.macros?.carbsG ?? i.carbsG) || 0), 0) * 10) / 10;
    const totalFatG = Math.round(items.reduce((s, i) => s + (Number(i.macros?.fatG ?? i.fatG) || 0), 0) * 10) / 10;
    const totalFiberG = Math.round(items.reduce((s, i) => s + (Number(i.macros?.fiberG ?? i.fiberG) || 0), 0) * 10) / 10;

    const newCombo = {
      id: `c_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      name: (combo.name || '常用套餐').trim(),
      mealType: combo.mealType || 'lunch',
      items: items.map(i => ({
        foodName: i.foodName || '食物',
        estimatedWeightG: Number(i.estimatedWeightG) || 100,
        calories: Number(i.calories) || 0,
        macros: {
          proteinG: Number(i.macros?.proteinG ?? i.proteinG) || 0,
          carbsG: Number(i.macros?.carbsG ?? i.carbsG) || 0,
          fatG: Number(i.macros?.fatG ?? i.fatG) || 0,
          fiberG: Number(i.macros?.fiberG ?? i.fiberG) || 0
        },
        ingredients: i.ingredients || [],
        confidenceNote: i.confidenceNote || ''
      })),
      totalCalories: Math.round(totalCalories),
      totalProteinG,
      totalCarbsG,
      totalFatG,
      totalFiberG,
      createdAt: new Date().toISOString()
    };

    data.combos.push(newCombo);
    writeDb(data);
    return newCombo;
  },

  deleteCombo(id) {
    const data = readDb();
    if (!Array.isArray(data.combos)) return false;
    const initialLen = data.combos.length;
    data.combos = data.combos.filter(c => c.id !== id);
    if (data.combos.length !== initialLen) {
      writeDb(data);
      return true;
    }
    return false;
  },

  // --- AUTO SYNC & PERSISTENCE ---
  syncData({ meals = [], weights = [], combos = [], settings = null, dailyAdvice = null }) {
    const data = readDb();
    if (!Array.isArray(data.combos)) data.combos = [];
    if (dailyAdvice && typeof dailyAdvice === 'object') {
      data.dailyAdvice = { ...(data.dailyAdvice || {}), ...dailyAdvice };
    }

    // Merge combos by ID
    const comboMap = new Map();
    data.combos.forEach(c => comboMap.set(c.id, c));
    (combos || []).forEach(c => {
      if (c && c.id && !comboMap.has(c.id)) {
        comboMap.set(c.id, c);
      }
    });
    data.combos = Array.from(comboMap.values());

    // Merge meals by ID
    const mealMap = new Map();
    data.meals.forEach(m => mealMap.set(m.id, m));
    meals.forEach(m => {
      if (!mealMap.has(m.id)) {
        mealMap.set(m.id, m);
      } else {
        const existing = mealMap.get(m.id);
        const existingTime = existing.updatedAt || existing.createdAt || '';
        const clientTime = m.updatedAt || m.createdAt || '';
        if (clientTime >= existingTime) {
          mealMap.set(m.id, m);
        }
      }
    });
    data.meals = Array.from(mealMap.values());

    // Merge weights by date
    const weightMap = new Map();
    data.weights.forEach(w => weightMap.set(w.date, w));
    weights.forEach(w => {
      if (!weightMap.has(w.date)) {
        weightMap.set(w.date, w);
      } else {
        const existing = weightMap.get(w.date);
        const existingTime = existing.updatedAt || '';
        const clientTime = w.updatedAt || '';
        if (clientTime >= existingTime) {
          weightMap.set(w.date, w);
        }
      }
    });
    data.weights = Array.from(weightMap.values());

    if (settings) {
      const sanitizedNotifications = { ...(settings.notifications || {}) };
      if (sanitizedNotifications.smtpPass === '********') {
        if (data.settings.notifications?.smtpPass) {
          sanitizedNotifications.smtpPass = data.settings.notifications.smtpPass;
        } else {
          delete sanitizedNotifications.smtpPass;
        }
      }
      data.settings = {
        ...data.settings,
        ...settings,
        isCustomized: true,
        updatedAt: settings.updatedAt || new Date().toISOString(),
        userProfile: { ...data.settings.userProfile, ...(settings.userProfile || {}) },
        targetMacros: { ...data.settings.targetMacros, ...(settings.targetMacros || {}) },
        notifications: {
          ...data.settings.notifications,
          ...sanitizedNotifications
        }
      };
    }

    writeDb(data);
    return {
      meals: data.meals,
      weights: data.weights,
      combos: data.combos || [],
      settings: data.settings
    };
  },

  getAllData() {
    return readDb();
  },

  replaceAllData(imported) {
    if (imported && (Array.isArray(imported.meals) || Array.isArray(imported.weights))) {
      writeDb({
        meals: imported.meals || [],
        weights: imported.weights || [],
        combos: imported.combos || [],
        dailyAdvice: imported.dailyAdvice || {},
        settings: imported.settings || defaultData.settings
      });
      return true;
    }
    return false;
  }
};
