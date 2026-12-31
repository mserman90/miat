// Tarım Bakanlığı EBYS Giden Evrak Miat Takipçisi - Background Service Worker v1.0
// Periyodik miat kontrolü, rozet (badge) güncelleme ve masaüstü bildirimleri

const STORAGE_KEY = "ebysMiatRecords";
const NOTIFIED_KEY = "ebysMiatNotified";
const ALARM_NAME = "ebys_miat_check";

function getRemainingInfo(miatIso, answered) {
  if (answered) {
    return { status: "answered", diffMs: Infinity, text: "Cevaplandı" };
  }
  if (!miatIso) {
    return { status: "unknown", diffMs: Infinity, text: "Miat Belirtilmedi" };
  }
  const target = new Date(miatIso).getTime();
  if (isNaN(target)) {
    return { status: "unknown", diffMs: Infinity, text: "Geçersiz Tarih" };
  }
  const diffMs = target - Date.now();
  const absMs = Math.abs(diffMs);
  const days = Math.floor(absMs / (1000 * 60 * 60 * 24));
  const hours = Math.floor((absMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

  if (diffMs < 0) {
    return {
      status: "overdue",
      diffMs,
      text: `${days} gün ${hours} saat gecikti`
    };
  }
  if (diffMs <= 24 * 60 * 60 * 1000) {
    return {
      status: "critical",
      diffMs,
      text: `${hours} saat kaldı`
    };
  }
  if (diffMs <= 3 * 24 * 60 * 60 * 1000) {
    return {
      status: "warning",
      diffMs,
      text: `${days} gün ${hours} saat kaldı`
    };
  }
  return {
    status: "normal",
    diffMs,
    text: `${days} gün ${hours} saat kaldı`
  };
}

async function updateBadgeAndNotify(allowNotifications = false) {
  try {
    const data = await chrome.storage.local.get([STORAGE_KEY, NOTIFIED_KEY]);
    const records = Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
    const notifiedMap = data[NOTIFIED_KEY] && typeof data[NOTIFIED_KEY] === "object" ? data[NOTIFIED_KEY] : {};

    let overdueCount = 0;
    let criticalCount = 0;
    let changedNotified = false;

    for (const rec of records) {
      const info = getRemainingInfo(rec.miatIso, rec.answered);
      if (info.status === "overdue") {
        overdueCount++;
        if (allowNotifications && notifiedMap[rec.id] !== "overdue") {
          try {
            chrome.notifications.create(`miat-overdue-${rec.id}`, {
              type: "basic",
              iconUrl: "icons/icon128.png",
              title: "EBYS Miat Süresi Doldu!",
              message: `${rec.evrakNo || rec.evrakSayisi} (${rec.alici || "Alıcı belirtilmedi"}) - ${info.text}`,
              priority: 2
            });
          } catch (e) {}
          notifiedMap[rec.id] = "overdue";
          changedNotified = true;
        }
      } else if (info.status === "critical") {
        criticalCount++;
        if (allowNotifications && !notifiedMap[rec.id]) {
          try {
            chrome.notifications.create(`miat-critical-${rec.id}`, {
              type: "basic",
              iconUrl: "icons/icon128.png",
              title: "EBYS Miat Yaklaşıyor (< 24 Saat)",
              message: `${rec.evrakNo || rec.evrakSayisi} (${rec.alici || "Alıcı belirtilmedi"}) - ${info.text}`,
              priority: 1
            });
          } catch (e) {}
          notifiedMap[rec.id] = "critical";
          changedNotified = true;
        }
      }
    }

    const urgentTotal = overdueCount + criticalCount;
    if (urgentTotal > 0) {
      chrome.action.setBadgeText({ text: String(urgentTotal) });
      chrome.action.setBadgeBackgroundColor({
        color: overdueCount > 0 ? "#d32f2f" : "#ef6c00"
      });
    } else {
      chrome.action.setBadgeText({ text: "" });
    }

    if (changedNotified) {
      await chrome.storage.local.set({ [NOTIFIED_KEY]: notifiedMap });
    }
  } catch (err) {
    console.warn("[EBYS-MIAT-BG] Kontrol hatası:", err);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 15 });
  updateBadgeAndNotify(false);
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 15 });
  updateBadgeAndNotify(true);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    updateBadgeAndNotify(true);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.action) return false;

  if (message.action === "UPDATE_BADGE") {
    updateBadgeAndNotify(Boolean(message.notify)).then(() => {
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.action === "OPEN_DASHBOARD") {
    chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
    sendResponse({ success: true });
    return false;
  }

  return false;
});
