import { db } from './db.js';

let backupTimer = null;

/**
 * Backup entire database (meals, weights, combos, settings, dailyAdvice)
 * to the user's personal Google Drive via their Google Apps Script Webhook URL.
 */
export async function backupToGoogleDrive(overrideWebhookUrl = '') {
  const settings = db.getSettings();
  const gasUrl = (overrideWebhookUrl || settings.notifications?.gasWebhookUrl || '').trim();

  if (!gasUrl || !gasUrl.startsWith('http')) {
    throw new Error('尚未設定 Google Apps Script 網址 (GAS Webhook URL)，請先至「⚙️ 設定 ➔ 通知/備份」貼上網址。');
  }

  const allData = db.getAllData();
  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    meals: allData.meals || [],
    weights: allData.weights || [],
    combos: allData.combos || [],
    dailyAdvice: allData.dailyAdvice || {},
    settings: allData.settings || {}
  };

  const res = await fetch(gasUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'follow',
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      action: 'backup',
      payload
    })
  });

  const text = await res.text();
  let parsed = {};
  try {
    parsed = JSON.parse(text);
  } catch {
    if (text.includes('<!DOCTYPE') || text.includes('<html')) {
      throw new Error('Google Apps Script 尚未更新為支援雲端備份的新版腳本，或未重新部署（請複製新版腳本並選「管理部署作業 ➔ 新版本」）。');
    }
  }

  if (!res.ok || parsed.status === 'error') {
    throw new Error(parsed.message || `Google Drive 備份失敗 (HTTP ${res.status})`);
  }

  const nowIso = new Date().toISOString();
  db.updateSettings({
    notifications: {
      lastDriveBackupAt: nowIso
    }
  });

  return {
    success: true,
    updatedAt: nowIso,
    mealsCount: payload.meals.length,
    weightsCount: payload.weights.length,
    combosCount: payload.combos.length
  };
}

/**
 * Restore database from the user's Google Drive SmartNutritionTracker_Backup.json
 * via their Google Apps Script Webhook URL.
 */
export async function restoreFromGoogleDrive(overrideWebhookUrl = '') {
  const settings = db.getSettings();
  const gasUrl = (overrideWebhookUrl || settings.notifications?.gasWebhookUrl || '').trim();

  if (!gasUrl || !gasUrl.startsWith('http')) {
    throw new Error('請先貼上您的 Google Apps Script 網址 (GAS Webhook URL)。');
  }

  const res = await fetch(gasUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'follow',
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      action: 'restore'
    })
  });

  const text = await res.text();
  let parsed = {};
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('無法解析 Google Drive 回傳資料，請確認 Google Apps Script 已更新為支援備份還原的新版腳本並重新部署。');
  }

  if (parsed.status === 'empty') {
    throw new Error(parsed.message || 'Google Drive 中尚未找到備份檔案 (SmartNutritionTracker_Backup.json)，請先在舊手機執行一次備份。');
  }

  if (!res.ok || parsed.status === 'error' || !parsed.payload) {
    throw new Error(parsed.message || `Google Drive 還原失敗 (HTTP ${res.status})`);
  }

  const imported = parsed.payload;
  const restoredSettings = imported.settings
    ? {
        ...imported.settings,
        notifications: {
          ...(imported.settings.notifications || {}),
          gasWebhookUrl: gasUrl
        }
      }
    : null;

  const synced = db.syncData({
    meals: imported.meals || [],
    weights: imported.weights || [],
    combos: imported.combos || [],
    dailyAdvice: imported.dailyAdvice || {},
    settings: restoredSettings
  });

  return {
    success: true,
    mealsCount: synced.meals.length,
    weightsCount: synced.weights.length,
    combosCount: synced.combos.length,
    exportedAt: imported.exportedAt || null
  };
}

/**
 * Debounced background auto-backup to Google Drive (10s delay after mutations)
 * Never blocks API responses.
 */
export function scheduleAutoDriveBackup() {
  const settings = db.getSettings();
  const notif = settings.notifications || {};
  const enabled = notif.googleDriveBackupEnabled !== false;
  const gasUrl = (notif.gasWebhookUrl || '').trim();

  if (!enabled || !gasUrl || !gasUrl.startsWith('http')) {
    return;
  }

  if (backupTimer) {
    clearTimeout(backupTimer);
  }

  backupTimer = setTimeout(async () => {
    backupTimer = null;
    try {
      const result = await backupToGoogleDrive(gasUrl);
      console.log(`☁️ [Auto-Backup] Google Drive 自動備份成功 (${result.mealsCount} 筆餐點, ${result.weightsCount} 筆體重, ${result.combosCount} 個套餐)`);
    } catch (err) {
      console.warn('☁️ [Auto-Backup] Google Drive 背景備份略過/失敗:', err.message);
    }
  }, 10000);
}
