const STORAGE_KEY = "ebysMiatRecords";
let records = [];

function getRemainingInfo(miatIso, answered) {
  if (answered) return { status: "answered", diffMs: Infinity, text: "Cevaplandı" };
  if (!miatIso) return { status: "unknown", diffMs: Infinity, text: "Miat girilmedi" };
  const target = new Date(miatIso).getTime();
  if (isNaN(target)) return { status: "unknown", diffMs: Infinity, text: "Geçersiz tarih" };

  const diffMs = target - Date.now();
  const absMs = Math.abs(diffMs);
  const days = Math.floor(absMs / (1000 * 60 * 60 * 24));
  const hours = Math.floor((absMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

  if (diffMs < 0) return { status: "overdue", diffMs, text: `${days} gün ${hours} saat gecikti` };
  if (diffMs <= 24 * 60 * 60 * 1000) return { status: "critical", diffMs, text: `${hours} saat kaldı` };
  if (diffMs <= 3 * 24 * 60 * 60 * 1000) return { status: "warning", diffMs, text: `${days} gün ${hours} saat kaldı` };
  return { status: "normal", diffMs, text: `${days} gün ${hours} saat kaldı` };
}

function formatTrDateTime(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "-";
  return d.toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function extractLastNumber(str) {
  const clean = String(str || "").trim();
  const parts = clean.split("-");
  if (parts.length > 1) {
    const m = parts[parts.length - 1].match(/\b\d{4,12}\b/);
    if (m) return m[0];
  }
  const all = clean.match(/\b\d{5,12}\b/g);
  return all && all.length ? all[all.length - 1] : clean;
}

async function loadAndRender() {
  const data = await chrome.storage.local.get([STORAGE_KEY]);
  records = Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
  renderTable();
}

async function saveAndRender() {
  await chrome.storage.local.set({ [STORAGE_KEY]: records });
  chrome.runtime.sendMessage({ action: "UPDATE_BADGE", notify: false });
  renderTable();
}

function renderTable() {
  const q = document.getElementById("searchInput").value.trim().toLowerCase();
  const f = document.getElementById("filterStatus").value;

  const miatRecords = records.filter(r => Boolean(r.miatIso));
  let overdue = 0, critical = 0, warning = 0, normal = 0, answered = 0;
  const enriched = miatRecords.map(r => {
    const info = getRemainingInfo(r.miatIso, r.answered);
    if (info.status === "overdue") overdue++;
    else if (info.status === "critical") critical++;
    else if (info.status === "warning") warning++;
    else if (info.status === "normal") normal++;
    else if (info.status === "answered") answered++;
    return { ...r, info };
  });

  document.getElementById("sTotal").textContent = miatRecords.length;
  document.getElementById("sOverdue").textContent = overdue;
  document.getElementById("sCritical").textContent = critical;
  document.getElementById("sWarning").textContent = warning;
  document.getElementById("sNormal").textContent = normal;
  document.getElementById("sAnswered").textContent = answered;

  const filtered = enriched
    .filter(r => {
      if (f !== "all" && r.info.status !== f) return false;
      if (!q) return true;
      const hay = `${r.evrakNo} ${r.evrakSayisi} ${r.alici} ${r.konu}`.toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => a.info.diffMs - b.info.diffMs);

  const tbody = document.getElementById("tableBody");
  tbody.innerHTML = "";

  if (filtered.length === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 6;
    td.style.cssText = "text-align:center;color:#607d8b;padding:24px;";
    td.textContent = "Gösterilecek evrak bulunamadı.";
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const rec of filtered) {
    const tr = document.createElement("tr");

    const tdNo = document.createElement("td");
    tdNo.innerHTML = `<strong>${rec.evrakNo || "-"}</strong><div style="font-size:11px;color:#78909c;">${rec.evrakSayisi || ""}</div>`;

    const tdAlici = document.createElement("td");
    tdAlici.textContent = rec.alici || "-";

    const tdKonu = document.createElement("td");
    tdKonu.textContent = rec.konu || "-";

    const tdMiat = document.createElement("td");
    tdMiat.textContent = formatTrDateTime(rec.miatIso);

    const tdRem = document.createElement("td");
    const pill = document.createElement("span");
    pill.className = `pill ${rec.info.status}`;
    pill.textContent = rec.info.text;
    tdRem.appendChild(pill);

    const tdAct = document.createElement("td");
    tdAct.style.whiteSpace = "nowrap";

    const btnToggle = document.createElement("button");
    btnToggle.className = rec.answered ? "btn-gray" : "btn-green";
    btnToggle.style.marginRight = "6px";
    btnToggle.textContent = rec.answered ? "Geri Al" : "Cevaplandı";
    btnToggle.addEventListener("click", () => {
      const target = records.find(x => x.id === rec.id);
      if (target) target.answered = !target.answered;
      saveAndRender();
    });

    const btnDel = document.createElement("button");
    btnDel.className = "btn-red";
    btnDel.textContent = "Sil";
    btnDel.addEventListener("click", () => {
      records = records.filter(x => x.id !== rec.id);
      saveAndRender();
    });

    tdAct.appendChild(btnToggle);
    tdAct.appendChild(btnDel);

    tr.appendChild(tdNo);
    tr.appendChild(tdAlici);
    tr.appendChild(tdKonu);
    tr.appendChild(tdMiat);
    tr.appendChild(tdRem);
    tr.appendChild(tdAct);
    tbody.appendChild(tr);
  }
}

document.getElementById("btnToggleAdd").addEventListener("click", () => {
  const p = document.getElementById("addPanel");
  p.style.display = p.style.display === "none" || !p.style.display ? "block" : "none";
});

document.getElementById("btnSaveRecord").addEventListener("click", () => {
  const noVal = document.getElementById("inNo").value.trim();
  const aliciVal = document.getElementById("inAlici").value.trim();
  const konuVal = document.getElementById("inKonu").value.trim();
  const dateVal = document.getElementById("inDate").value;
  if (!noVal || !dateVal) {
    alert("Lütfen Evrak No / Sayı ve Miat tarih/saatini giriniz.");
    return;
  }
  const keyId = extractLastNumber(noVal);
  const existing = records.find(r => r.id === keyId);
  if (existing) {
    existing.alici = aliciVal || existing.alici;
    existing.konu = konuVal || existing.konu;
    existing.miatIso = new Date(dateVal).toISOString();
    existing.answered = false;
  } else {
    records.push({
      id: keyId,
      evrakNo: keyId,
      evrakSayisi: noVal,
      alici: aliciVal,
      konu: konuVal,
      miatIso: new Date(dateVal).toISOString(),
      gonderimIso: new Date().toISOString(),
      answered: false,
      updatedAt: new Date().toISOString()
    });
  }
  document.getElementById("inNo").value = "";
  document.getElementById("inAlici").value = "";
  document.getElementById("inKonu").value = "";
  document.getElementById("inDate").value = "";
  document.getElementById("addPanel").style.display = "none";
  saveAndRender();
});

document.getElementById("btnExportCsv").addEventListener("click", () => {
  const header = ["Evrak No", "Evrak Sayısı", "Gönderilen Kişi/Kurum", "Konu", "Miat Tarihi", "Kalan Süre", "Durum"];
  const rows = records.map(r => {
    const info = getRemainingInfo(r.miatIso, r.answered);
    return [
      r.evrakNo || "",
      r.evrakSayisi || "",
      r.alici || "",
      r.konu || "",
      formatTrDateTime(r.miatIso),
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

document.getElementById("searchInput").addEventListener("input", renderTable);
document.getElementById("filterStatus").addEventListener("change", renderTable);

document.addEventListener("DOMContentLoaded", () => {
  loadAndRender();
  setInterval(renderTable, 60000);
});
