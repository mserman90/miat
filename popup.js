const STORAGE_KEY = "ebysMiatRecords";
const TOP5_STORAGE_KEY = "ebysTop5MiatResult";
const STATUS_STORAGE_KEY = "ebysMiatStatus";

function getRemainingInfo(miatIso, answered) {
  if (answered) return { status: "answered", diffMs: Infinity, text: "Cevaplandı" };
  if (!miatIso) return { status: "unknown", diffMs: Infinity, text: "Miat yok" };
  const target = new Date(miatIso).getTime();
  if (isNaN(target)) return { status: "unknown", diffMs: Infinity, text: "Geçersiz" };

  const diffMs = target - Date.now();
  const absMs = Math.abs(diffMs);
  const days = Math.floor(absMs / (1000 * 60 * 60 * 24));
  const hours = Math.floor((absMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

  if (diffMs < 0) return { status: "overdue", diffMs, text: `${days}g ${hours}s gecikti` };
  if (diffMs <= 24 * 60 * 60 * 1000) return { status: "critical", diffMs, text: `${hours}s kaldı` };
  if (diffMs <= 3 * 24 * 60 * 60 * 1000) return { status: "warning", diffMs, text: `${days}g ${hours}s kaldı` };
  return { status: "normal", diffMs, text: `${days}g ${hours}s kaldı` };
}

function renderStatusAndTop5(statusObj, top5Obj) {
  const statusBox = document.getElementById("statusBox");
  if (statusBox) {
    if (statusObj && statusObj.text && !statusObj.isError) {
      statusBox.style.display = "block";
      statusBox.textContent = statusObj.text;
      statusBox.style.color = "#1b5e20";
      statusBox.style.background = "#e8f5e9";
      statusBox.style.borderColor = "#a5d6a7";
    } else if (statusObj && statusObj.isError && window._showCurrentRunError) {
      statusBox.style.display = "block";
      statusBox.textContent = statusObj.text;
      statusBox.style.color = "#d32f2f";
      statusBox.style.background = "#ffebee";
      statusBox.style.borderColor = "#ef9a9a";
    } else {
      statusBox.style.display = "none";
    }
  }

  const section = document.getElementById("top5Section");
  const titleEl = document.getElementById("top5Title");
  const metaEl = document.getElementById("top5Meta");
  const listEl = document.getElementById("top5List");
  if (!section || !listEl) return;

  if (!top5Obj || !Array.isArray(top5Obj.top5)) {
    section.style.display = "none";
    return;
  }

  section.style.display = "block";
  if (titleEl) titleEl.textContent = `🎯 Miatı En Yakın İlk 5 Evrak`;
  if (metaEl) metaEl.textContent = `${top5Obj.matchedCount || 0}/${top5Obj.totalScanned || 0} evrak`;
  listEl.innerHTML = "";

  if (top5Obj.top5.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "Listede miat tarihi girilmiş evrak bulunamadı.";
    listEl.appendChild(empty);
    return;
  }

  top5Obj.top5.forEach((rec, idx) => {
    const item = document.createElement("div");
    item.className = "item";
    item.style.borderLeftColor = rec.color || "#2e7d32";

    const top = document.createElement("div");
    top.className = "item-top";

    const left = document.createElement("span");
    left.textContent = `${idx + 1}. ${rec.evrakNo || "Evrak"}`;

    const right = document.createElement("span");
    right.style.color = rec.color || "#2e7d32";
    right.textContent = rec.dayText || "";

    top.appendChild(left);
    top.appendChild(right);

    const sub = document.createElement("div");
    sub.className = "item-sub";
    sub.textContent = `${rec.konu || "(Konu yok)"} • Miat: ${rec.miatRaw || "-"}`;

    item.appendChild(top);
    item.appendChild(sub);
    listEl.appendChild(item);
  });
}

async function renderPopup() {
  const data = await chrome.storage.local.get([STORAGE_KEY, TOP5_STORAGE_KEY, STATUS_STORAGE_KEY]);
  const records = Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
  renderStatusAndTop5(data[STATUS_STORAGE_KEY], data[TOP5_STORAGE_KEY]);

  const miatRecords = records.filter(r => Boolean(r.miatIso));

  let overdue = 0, critical = 0, warning = 0, normal = 0;
  const enriched = miatRecords.map(r => {
    const info = getRemainingInfo(r.miatIso, r.answered);
    if (info.status === "overdue") overdue++;
    else if (info.status === "critical") critical++;
    else if (info.status === "warning") warning++;
    else if (info.status === "normal") normal++;
    return { ...r, info };
  });

  document.getElementById("cntOverdue").textContent = overdue;
  document.getElementById("cntCritical").textContent = critical;
  document.getElementById("cntWarning").textContent = warning;
  document.getElementById("cntNormal").textContent = normal;
  document.getElementById("totalLabel").textContent = `${miatRecords.length} miatlı evrak`;

  const listEl = document.getElementById("urgentList");
  listEl.innerHTML = "";

  const active = enriched
    .filter(r => !r.answered)
    .sort((a, b) => a.info.diffMs - b.info.diffMs)
    .slice(0, 6);

  if (active.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "Henüz takip edilen giden evrak yok. EBYS sayfasında 'Sayfada Paneli Aç' butonuna tıklayıp listeyi tarayabilirsiniz.";
    listEl.appendChild(empty);
    return;
  }

  for (const rec of active) {
    const item = document.createElement("div");
    item.className = `item ${rec.info.status}`;

    const top = document.createElement("div");
    top.className = "item-top";

    const noSpan = document.createElement("span");
    noSpan.textContent = rec.evrakNo || rec.evrakSayisi || "Evrak";

    const timeSpan = document.createElement("span");
    timeSpan.textContent = rec.info.text;
    if (rec.info.status === "overdue") timeSpan.style.color = "#d32f2f";
    else if (rec.info.status === "critical") timeSpan.style.color = "#ef6c00";
    else if (rec.info.status === "warning") timeSpan.style.color = "#f9a825";
    else timeSpan.style.color = "#2e7d32";

    top.appendChild(noSpan);
    top.appendChild(timeSpan);

    const sub = document.createElement("div");
    sub.className = "item-sub";
    sub.textContent = rec.alici ? `${rec.alici} • ${rec.konu || "Konu yok"}` : (rec.konu || "Konu yok");

    item.appendChild(top);
    item.appendChild(sub);
    listEl.appendChild(item);
  }
}

const btnClosePopup = document.getElementById("btnClosePopup");
if (btnClosePopup) {
  btnClosePopup.addEventListener("click", () => {
    window.close();
  });
}

const btnHelp = document.getElementById("btnHelp");
const helpPanel = document.getElementById("helpPanel");
if (btnHelp && helpPanel) {
  btnHelp.addEventListener("click", () => {
    helpPanel.style.display = helpPanel.style.display === "none" ? "block" : "none";
  });
}

document.getElementById("btnAutoTop5").addEventListener("click", async () => {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs && tabs[0];
  if (!tab || !tab.url || !tab.url.includes("tarim.gov.tr")) {
    alert("Lütfen önce Tarım Bakanlığı EBYS sekmesini (e-belge.tarim.gov.tr) açınız.");
    return;
  }
  window._showCurrentRunError = true;
  await chrome.storage.local.remove([STATUS_STORAGE_KEY]);
  const statusBox = document.getElementById("statusBox");
  if (statusBox) statusBox.style.display = "none";
  chrome.tabs.sendMessage(tab.id, { action: "RUN_TOP5_MIAT" });
});

document.getElementById("btnOpenDashboard").addEventListener("click", () => {
  chrome.runtime.sendMessage({ action: "OPEN_DASHBOARD" });
  window.close();
});

const btnExportCsv = document.getElementById("btnExportCsv");
if (btnExportCsv) {
  btnExportCsv.addEventListener("click", async () => {
    const data = await chrome.storage.local.get([STORAGE_KEY]);
    const records = (Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : []).filter(r => Boolean(r.miatIso));
    const header = ["Evrak No", "Evrak Sayısı", "Gönderilen Kişi/Kurum", "Konu", "Miat Tarihi", "Kalan Süre", "Durum"];
    const rows = records.map(r => {
      const info = getRemainingInfo(r.miatIso, r.answered);
      return [
        r.evrakNo || "",
        r.evrakSayisi || "",
        r.alici || "",
        r.konu || "",
        new Date(r.miatIso).toLocaleString("tr-TR"),
        info.text,
        r.answered ? "Cevaplandı" : "Bekliyor"
      ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(";");
    });
    const blob = new Blob(["\uFEFF" + header.join(";") + "\n" + rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `EBYS_Miat_Takip_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes[STORAGE_KEY] || changes[TOP5_STORAGE_KEY] || changes[STATUS_STORAGE_KEY])) {
    renderPopup();
  }
});

document.addEventListener("DOMContentLoaded", () => {
  renderPopup();
  setInterval(renderPopup, 30000);
});
