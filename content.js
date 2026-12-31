// Tarım Bakanlığı EBYS Giden Evrak Miat Takipçisi - Content Script v1.0
// PrimeFaces/Belgenet listelerini tarar, kalan gün ve saat bilgisini sürüklenebilir HUD ve satır rozetlerinde gösterir.

(function () {
  "use strict";

  const isTopWindow = (window === window.top);
  const STORAGE_KEY = "ebysMiatRecords";
  const TOP5_STORAGE_KEY = "ebysTop5MiatResult";
  const STATUS_STORAGE_KEY = "ebysMiatStatus";
  let records = [];
  let inlineBadgesEnabled = true;
  let isAutomating = false;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // =========================================================================
  // TÜRKÇE NORMALİZASYONU VE TARİH AYRIŞTIRMA
  // =========================================================================
  function normalizeTr(str) {
    if (!str) return "";
    return String(str)
      .replace(/İ/g, "i")
      .replace(/I/g, "ı")
      .replace(/Ğ/g, "ğ")
      .replace(/Ü/g, "ü")
      .replace(/Ş/g, "ş")
      .replace(/Ö/g, "ö")
      .replace(/Ç/g, "ç")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function extractLastNumberFromEvrakSayisi(str) {
    if (!str) return "";
    const clean = String(str).trim();
    const parts = clean.split("-");
    if (parts.length > 1) {
      const lastPart = parts[parts.length - 1].trim();
      const m = lastPart.match(/\b\d{4,12}\b/);
      if (m) return m[0];
    }
    const allNums = clean.match(/\b\d{5,12}\b/g);
    if (allNums && allNums.length > 0) return allNums[allNums.length - 1];
    return clean;
  }

  // DD.MM.YYYY, DD.MM.YYYY HH:mm, DD/MM/YYYY veya YYYY-MM-DD biçimlerini ISO tarihine çevirir
  function parseTurkishDate(raw) {
    if (!raw) return null;
    const text = String(raw).trim();

    // 1. DD.MM.YYYY [HH:mm] veya DD/MM/YYYY [HH:mm]
    const m1 = text.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (m1) {
      const day = parseInt(m1[1], 10);
      const month = parseInt(m1[2], 10) - 1;
      const year = parseInt(m1[3], 10);
      const hour = m1[4] !== undefined ? parseInt(m1[4], 10) : 17;
      const minute = m1[5] !== undefined ? parseInt(m1[5], 10) : 30;
      const d = new Date(year, month, day, hour, minute, 0, 0);
      if (!isNaN(d.getTime()) && d.getFullYear() === year) {
        return d.toISOString();
      }
    }

    // 2. YYYY-MM-DD [HH:mm]
    const m2 = text.match(/(\d{4})-(\d{2})-(\d{2})(?:[T\s]+(\d{1,2}):(\d{2}))?/);
    if (m2) {
      const year = parseInt(m2[1], 10);
      const month = parseInt(m2[2], 10) - 1;
      const day = parseInt(m2[3], 10);
      const hour = m2[4] !== undefined ? parseInt(m2[4], 10) : 17;
      const minute = m2[5] !== undefined ? parseInt(m2[5], 10) : 30;
      const d = new Date(year, month, day, hour, minute, 0, 0);
      if (!isNaN(d.getTime())) return d.toISOString();
    }

    return null;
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

  function getRemainingInfo(miatIso, answered) {
    if (answered) {
      return { status: "answered", diffMs: Infinity, days: 0, hours: 0, text: "Cevaplandı", color: "#546e7a" };
    }
    if (!miatIso) {
      return { status: "unknown", diffMs: Infinity, days: 0, hours: 0, text: "Miat girilmedi", color: "#78909c" };
    }
    const target = new Date(miatIso).getTime();
    if (isNaN(target)) {
      return { status: "unknown", diffMs: Infinity, days: 0, hours: 0, text: "Geçersiz tarih", color: "#78909c" };
    }
    const diffMs = target - Date.now();
    const absMs = Math.abs(diffMs);
    const days = Math.floor(absMs / (1000 * 60 * 60 * 24));
    const hours = Math.floor((absMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

    if (diffMs < 0) {
      return {
        status: "overdue",
        diffMs,
        days,
        hours,
        text: `${days} gün ${hours} saat gecikti`,
        color: "#d32f2f"
      };
    }
    if (diffMs <= 24 * 60 * 60 * 1000) {
      return {
        status: "critical",
        diffMs,
        days,
        hours,
        text: `${hours} saat kaldı`,
        color: "#ef6c00"
      };
    }
    if (diffMs <= 3 * 24 * 60 * 60 * 1000) {
      return {
        status: "warning",
        diffMs,
        days,
        hours,
        text: `${days} gün ${hours} saat kaldı`,
        color: "#f9a825"
      };
    }
    return {
      status: "normal",
      diffMs,
      days,
      hours,
      text: `${days} gün ${hours} saat kaldı`,
      color: "#2e7d32"
    };
  }

  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden";
  }

  function getAllContexts() {
    const contexts = [document];
    const iframes = Array.from(document.querySelectorAll("iframe, frame"));
    for (const f of iframes) {
      try {
        const d = f.contentDocument || f.contentWindow?.document;
        if (d && !contexts.includes(d)) contexts.push(d);
      } catch (e) {}
    }
    return contexts;
  }

  // =========================================================================
  // VERİ DEPOLAMA
  // =========================================================================
  async function loadRecords() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get([STORAGE_KEY], (res) => {
          records = Array.isArray(res && res[STORAGE_KEY]) ? res[STORAGE_KEY] : [];
          resolve(records);
        });
      } catch (e) {
        records = [];
        resolve(records);
      }
    });
  }

  async function saveRecords(notifyBadge = false) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.set({ [STORAGE_KEY]: records }, () => {
          try {
            chrome.runtime.sendMessage({ action: "UPDATE_BADGE", notify: notifyBadge });
          } catch (e) {}
          resolve();
        });
      } catch (e) {
        resolve();
      }
    });
  }

  // =========================================================================
  // EBYS GİDEN EVRAK TABLOSUNU TARAMA VE SATIR İÇİ ROZET EKLEME
  // =========================================================================
  function scanCurrentPageTables() {
    const contexts = getAllContexts();
    let added = 0;
    let updated = 0;

    for (const ctx of contexts) {
      const tables = Array.from(ctx.querySelectorAll(".ui-datatable, table"));
      for (const tbl of tables) {
        if (!isVisible(tbl)) continue;

        const parentDt = tbl.closest(".ui-datatable") || tbl;
        const ths = Array.from(parentDt.querySelectorAll("thead th, th"));
        if (ths.length === 0) continue;

        let noIdx = -1;
        let sayiIdx = -1;
        let konuIdx = -1;
        let aliciIdx = -1;
        let tarihIdx = -1;
        let miatIdx = -1;

        ths.forEach((th, idx) => {
          const t = normalizeTr(th.innerText || th.textContent || "");
          if (noIdx === -1 && (t === "no" || t === "evrak no" || t.includes("evrak no"))) noIdx = idx;
          if (sayiIdx === -1 && (t.includes("sayi") || t.includes("sayisi"))) sayiIdx = idx;
          if (konuIdx === -1 && t.includes("konu")) konuIdx = idx;
          if (aliciIdx === -1 && (t.includes("alici") || t.includes("gonderilen") || t.includes("kurum") || t.includes("muhatap") || t.includes("dagitim") || t.includes("kisi"))) aliciIdx = idx;
          if (miatIdx === -1 && (t.includes("miat") || t.includes("son cevap") || t.includes("cevap tarih") || t.includes("cevap sure") || t.includes("vade") || t.includes("sure"))) miatIdx = idx;
          if (tarihIdx === -1 && (t.includes("tarih") && !t.includes("miat") && !t.includes("cevap"))) tarihIdx = idx;
        });

        // Evrak tablosu olup olmadığını kontrol et
        if (noIdx === -1 && sayiIdx === -1 && konuIdx === -1) continue;

        const rows = Array.from(tbl.querySelectorAll(".ui-datatable-data tr, tbody tr"))
          .filter(r => !r.classList.contains("ui-datatable-empty-message") && isVisible(r));

        for (const row of rows) {
          const cells = Array.from(row.querySelectorAll("td"));
          if (cells.length < 2) continue;

          const rowText = row.innerText || row.textContent || "";
          let evrakNo = noIdx >= 0 && cells[noIdx] ? (cells[noIdx].innerText || "").trim().split(/[\r\n]+/)[0] : "";
          let evrakSayisi = sayiIdx >= 0 && cells[sayiIdx] ? (cells[sayiIdx].innerText || "").trim().split(/[\r\n]+/)[0] : "";
          if (!evrakSayisi) {
            const mE = rowText.match(/\b(E-[\d\.\-_]+)\b/);
            if (mE) evrakSayisi = mE[1].trim();
          }
          if (!evrakNo) {
            evrakNo = extractLastNumberFromEvrakSayisi(evrakSayisi);
          }
          if (!evrakNo && !evrakSayisi) continue;

          const konu = konuIdx >= 0 && cells[konuIdx] ? (cells[konuIdx].innerText || "").trim().split(/[\r\n]+/)[0] : "";
          const alici = aliciIdx >= 0 && cells[aliciIdx] ? (cells[aliciIdx].innerText || "").trim().split(/[\r\n]+/)[0] : "";
          const gonderimRaw = tarihIdx >= 0 && cells[tarihIdx] ? (cells[tarihIdx].innerText || "").trim() : "";
          const miatRaw = miatIdx >= 0 && cells[miatIdx] ? (cells[miatIdx].innerText || "").trim() : "";

          const gonderimIso = parseTurkishDate(gonderimRaw);
          let miatIso = parseTurkishDate(miatRaw);

          // Eğer hücrede tarih değil de "Miat: 15.01.2027" gibi metin varsa satır metninde ara
          if (!miatIso) {
            const mMiat = rowText.match(/miat\s*[:\s]*(\d{1,2}[./-]\d{1,2}[./-]\d{4}(?:\s+\d{1,2}:\d{2})?)/i);
            if (mMiat) miatIso = parseTurkishDate(mMiat[1]);
          }

          const keyId = String(evrakNo || evrakSayisi).trim();
          const existing = records.find(r => r.id === keyId || (evrakSayisi && r.evrakSayisi === evrakSayisi));

          if (existing) {
            let changed = false;
            if (miatIso && existing.miatIso !== miatIso) { existing.miatIso = miatIso; changed = true; }
            if (alici && !existing.alici) { existing.alici = alici; changed = true; }
            if (konu && !existing.konu) { existing.konu = konu; changed = true; }
            if (gonderimIso && !existing.gonderimIso) { existing.gonderimIso = gonderimIso; changed = true; }
            if (changed) updated++;
          } else if (miatIso) {
            records.push({
              id: keyId,
              evrakNo: evrakNo || keyId,
              evrakSayisi: evrakSayisi || evrakNo || keyId,
              konu: konu || "",
              alici: alici || "",
              gonderimIso: gonderimIso || null,
              miatIso,
              answered: false,
              updatedAt: new Date().toISOString()
            });
            added++;
          }
        }
      }
    }

    return { added, updated };
  }

  function injectInlineBadges() {
    if (!inlineBadgesEnabled) return;
    const contexts = getAllContexts();
    for (const ctx of contexts) {
      ctx.querySelectorAll(".ebys-miat-inline-badge").forEach(el => el.remove());
      if (records.length === 0) continue;

      const rows = Array.from(ctx.querySelectorAll(".ui-datatable-data tr, tbody tr"));
      for (const row of rows) {
        if (!isVisible(row)) continue;
        const text = row.innerText || row.textContent || "";
        const match = records.find(r =>
          (r.evrakNo && r.evrakNo.length >= 4 && text.includes(r.evrakNo)) ||
          (r.evrakSayisi && r.evrakSayisi.length >= 6 && text.includes(r.evrakSayisi))
        );
        if (!match) continue;

        const info = getRemainingInfo(match.miatIso, match.answered);
        const badge = ctx.createElement("span");
        badge.className = "ebys-miat-inline-badge";
        badge.textContent = `⏱ ${info.text}`;
        badge.title = `Miat: ${formatTrDateTime(match.miatIso)}`;
        badge.style.cssText = `
          display: inline-block;
          margin-left: 6px;
          padding: 1px 6px;
          border-radius: 10px;
          font-size: 10px;
          font-weight: 700;
          color: #fff;
          background: ${info.color};
          vertical-align: middle;
        `;
        const targetCell = row.querySelector("td");
        if (targetCell) targetCell.appendChild(badge);
      }
    }
  }

  // =========================================================================
  // SÜRÜKLENEBİLİR ARAYÜZ MOTORU
  // =========================================================================
  function makeDraggable(element, handle) {
    let isDragging = false;
    let startX = 0, startY = 0;
    let initialLeft = 0, initialTop = 0;

    handle.style.cursor = "grab";
    handle.addEventListener("mousedown", (e) => {
      if (e.target.tagName === "BUTTON" || e.target.closest("button")) return;
      isDragging = true;
      handle.style.cursor = "grabbing";
      startX = e.clientX;
      startY = e.clientY;
      const rect = element.getBoundingClientRect();
      element.style.bottom = "auto";
      element.style.right = "auto";
      element.style.left = `${rect.left}px`;
      element.style.top = `${rect.top}px`;
      initialLeft = rect.left;
      initialTop = rect.top;
      e.preventDefault();
    });

    document.addEventListener("mousemove", (e) => {
      if (!isDragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const newLeft = Math.max(10, Math.min(initialLeft + dx, window.innerWidth - element.offsetWidth - 10));
      const newTop = Math.max(10, Math.min(initialTop + dy, window.innerHeight - element.offsetHeight - 10));
      element.style.left = `${newLeft}px`;
      element.style.top = `${newTop}px`;
    });

    document.addEventListener("mouseup", () => {
      if (isDragging) {
        isDragging = false;
        handle.style.cursor = "grab";
      }
    });
  }

  // =========================================================================
  // CSV DIŞA AKTARIM (EXCEL UYUMLU)
  // =========================================================================
  function exportCsv() {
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

    const csvContent = "\uFEFF" + header.join(";") + "\n" + rows.join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `EBYS_Miat_Takip_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // =========================================================================
  // OTOMASYON: BUGÜNKÜ EVRAKLARDAN MİAT TARİHİ EN YAKIN İLK 5 EVRAK
  // =========================================================================
  function getTodayTrDateStr() {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, "0");
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const yyyy = now.getFullYear();
    return `${dd}.${mm}.${yyyy}`;
  }

  function findClickableByText(selector, predicate) {
    for (const ctx of getAllContexts()) {
      const els = Array.from(ctx.querySelectorAll(selector));
      for (const el of els) {
        if (!isVisible(el)) continue;
        const txt = normalizeTr(el.innerText || el.textContent || el.title || el.getAttribute("aria-label") || "");
        if (predicate(txt, el)) return el;
      }
    }
    return null;
  }

  function findEvrakAramaDialog() {
    for (const ctx of getAllContexts()) {
      const dialogs = Array.from(ctx.querySelectorAll(".ui-dialog:not([style*='display: none']), div[role='dialog']"));
      for (const dlg of dialogs) {
        if (!isVisible(dlg)) continue;
        const titleEl = dlg.querySelector(".ui-dialog-title, .ui-dialog-titlebar");
        const titleTxt = normalizeTr(titleEl ? (titleEl.innerText || titleEl.textContent) : "");
        if (titleTxt.includes("evrak arama") || (dlg.innerText || "").includes("Klasörde Arama")) {
          return dlg;
        }
      }
    }
    return null;
  }

  function setStatus(msg, isError = false) {
    try {
      chrome.storage.local.set({
        [STATUS_STORAGE_KEY]: {
          text: msg,
          isError,
          updatedAt: new Date().toISOString()
        }
      });
    } catch (e) {}
  }

  function renderTop5Result(top5, todayStr, scannedCount, matchedTodayCount) {
    const panel = document.getElementById("miat-top5-panel");
    if (!panel) return;
    panel.style.display = "block";
    panel.innerHTML = "";

    const header = document.createElement("div");
    header.style.cssText = "font-weight:700;font-size:11px;color:#1b5e20;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;";
    header.innerHTML = `<span>🎯 İlk 5 Miat (${todayStr})</span><span style="font-weight:400;color:#546e7a;font-size:10px;">${matchedTodayCount}/${scannedCount} evrak</span>`;
    panel.appendChild(header);

    if (!top5 || top5.length === 0) {
      const empty = document.createElement("div");
      empty.style.cssText = "font-size:11px;color:#546e7a;padding:6px 0;";
      empty.textContent = `Oluşturma tarihi ${todayStr} olan ve miat tarihi tanımlı evrak bulunamadı.`;
      panel.appendChild(empty);
      return;
    }

    top5.forEach((item, idx) => {
      const row = document.createElement("div");
      row.style.cssText = `
        background:#fff;
        border:1px solid #e0e0e0;
        border-left:4px solid ${item.color};
        border-radius:4px;
        padding:5px 7px;
        margin-bottom:4px;
        font-size:11px;
      `;
      const title = document.createElement("div");
      title.style.cssText = "font-weight:700;color:#263238;margin-bottom:2px;";
      title.textContent = `${idx + 1}. ${item.konu || "(Konu yok)"}`;

      const meta = document.createElement("div");
      meta.style.cssText = "display:flex;justify-content:space-between;font-size:10px;color:#546e7a;";
      const dateSpan = document.createElement("span");
      dateSpan.textContent = `Miat: ${item.miatRaw}`;
      const remSpan = document.createElement("strong");
      remSpan.style.color = item.color;
      remSpan.textContent = item.dayText;

      meta.appendChild(dateSpan);
      meta.appendChild(remSpan);
      row.appendChild(title);
      row.appendChild(meta);
      panel.appendChild(row);
    });
  }

  async function runTop5MiatAutomation() {
    if (isAutomating) {
      setStatus("Otomasyon zaten çalışıyor...");
      return;
    }
    isAutomating = true;
    const todayStr = getTodayTrDateStr();
    const targetFolderName = "Su Hukuku ve Politikası Daire Başkanlığı";
    const targetFolderNorm = normalizeTr(targetFolderName);

    try {
      // 1. Evrak İşlemleri düğmesine tıkla
      setStatus("1/9: 'Evrak İşlemleri' düğmesine tıklanıyor...");
      const evrakIslemleriBtn = findClickableByText(
        "button, a, span, div.ui-menuitem-text, li.ui-menuitem",
        (t) => t === "evrak islemleri" || (t.includes("evrak islemleri") && t.length < 25)
      );
      if (evrakIslemleriBtn) {
        (evrakIslemleriBtn.closest("button, a, li") || evrakIslemleriBtn).click();
        await sleep(700);
      }

      // 2. Evrak Arama düğmesine tıkla
      setStatus("2/9: 'Evrak Arama' düğmesine tıklanıyor...");
      const evrakAramaBtn = findClickableByText(
        "a, button, span, div",
        (t) => t === "evrak arama" || (t.includes("evrak arama") && t.length < 20)
      );
      if (evrakAramaBtn) {
        (evrakAramaBtn.closest("a, button, li") || evrakAramaBtn).click();
        await sleep(1200);
      }

      // Dialog açılana kadar bekle (gerekirse alt görev çubuğundaki 'Evrak Arama' simgesine tıkla)
      let aramaDlg = null;
      for (let i = 0; i < 8; i++) {
        aramaDlg = findEvrakAramaDialog();
        if (aramaDlg) break;
        if (i === 2) {
          const tbBtn = findClickableByText(
            ".ui-desktop-taskbar-item, div[id*='taskbar'] span, div[id*='taskbar'] a, div[id*='taskbar'] div, div[id*='windowButton']",
            (t) => t.includes("evrak arama")
          );
          if (tbBtn) tbBtn.click();
        }
        await sleep(400);
      }
      if (!aramaDlg) {
        throw new Error("'Evrak Arama' penceresi bulunamadı.");
      }

      // 3. Klasörde Arama sekmesine tıkla
      setStatus("3/9: 'Klasörde Arama' sekmesine tıklanıyor...");
      const tabs = Array.from(aramaDlg.querySelectorAll(".ui-tabs-nav li, .ui-tabs-nav a, div[role='tab'], span"));
      const klasorTab = tabs.find(el => {
        const t = normalizeTr(el.innerText || el.textContent || "");
        return t === "klasorde arama" || t.includes("klasorde arama");
      });
      if (klasorTab) {
        (klasorTab.closest("a, li") || klasorTab).click();
        await sleep(1000);
      }

      // 4. Aranacak Klasörler bölümünde "Ağaç Olarak Kullan" düğmesine tıkla
      setStatus("4/9: 'Ağaç Olarak Kullan' düğmesine tıklanıyor...");
      const treeBtn = Array.from(aramaDlg.querySelectorAll("button, a, span, [title]")).find(el => {
        const title = normalizeTr(el.getAttribute("title") || el.getAttribute("aria-label") || "");
        const txt = normalizeTr(el.innerText || el.textContent || "");
        return title.includes("agac olarak kullan") || txt.includes("agac olarak kullan");
      });
      if (treeBtn) {
        (treeBtn.closest("button, a") || treeBtn).click();
        await sleep(900);
      } else {
        throw new Error("'Ağaç Olarak Kullan' düğmesi bulunamadı.");
      }

      // 5. "Su Hukuku ve Politikası Daire Başkanlığı"nı seç (benzersiz '[Klasör]' metni ile)
      setStatus("5/9: 'Su Hukuku ve Politikası Daire Başkanlığı' seçiliyor...");
      let folderOption = null;
      for (let attempt = 0; attempt < 15; attempt++) {
        for (const ctx of getAllContexts()) {
          // Benzersiz '[Klasör] Su Hukuku ve Politikası Daire Başkanlığı' öğesini bul
          const allEls = Array.from(ctx.querySelectorAll("div, li, span, td, a")).filter(isVisible);
          const klasorMatches = allEls.filter(el => {
            const t = normalizeTr(el.innerText || el.textContent || "");
            return t.includes("[klasor]") && t.includes(targetFolderNorm) && el.children.length <= 4;
          });
          if (klasorMatches.length > 0) {
            // En içteki tıklanabilir öğeyi seç
            folderOption = klasorMatches[klasorMatches.length - 1];
            break;
          }
        }
        if (folderOption) break;
        await sleep(400);
      }

      if (folderOption) {
        const clickTarget = folderOption.closest("li, tr, .ui-treenode-content, a") || folderOption;
        clickTarget.scrollIntoView({ behavior: "instant", block: "center" });
        clickTarget.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true, cancelable: true }));
        clickTarget.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
        clickTarget.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true }));
        clickTarget.click();
        await sleep(800);
      } else {
        throw new Error(`'${targetFolderName}' ([Klasör]) açılan listede bulunamadı.`);
      }

      // 6. Ara düğmesine tıkla (önce aktif 'Klasörde Arama' sekme paneli içindeki gerçek görünür butonu bul)
      setStatus("6/9: 'Ara' düğmesine tıklanıyor...");
      aramaDlg = findEvrakAramaDialog() || aramaDlg;
      let araBtn = null;
      const activePanels = aramaDlg
        ? Array.from(aramaDlg.querySelectorAll(".ui-tabs-panel:not(.ui-helper-hidden), .ui-tabs-panel[aria-hidden='false']"))
        : [];
      const searchScopes = [...activePanels, ...(aramaDlg ? [aramaDlg] : []), ...getAllContexts()];

      for (const scope of searchScopes) {
        const candidates = Array.from(scope.querySelectorAll("button, a, input[type='submit'], input[type='button'], .ui-button, span.ui-button-text"));
        const visibleMatches = candidates.filter(el => {
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0 || !isVisible(el)) return false;
          const t = normalizeTr(el.innerText || el.value || el.textContent || "");
          return t === "ara";
        });
        if (visibleMatches.length > 0) {
          const chosen = visibleMatches[visibleMatches.length - 1];
          araBtn = chosen.closest("button, a, input[type='submit'], input[type='button']") || chosen;
          break;
        }
      }
      if (!araBtn) {
        throw new Error("'Ara' düğmesi bulunamadı.");
      }
      araBtn.scrollIntoView({ behavior: "instant", block: "center" });
      if (typeof araBtn.focus === "function") araBtn.focus();
      araBtn.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
      araBtn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      araBtn.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true }));
      araBtn.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true }));
      araBtn.click();

      // 7. Evrak listesi açılana kadar bekle (AJAX ile DOM yenilenebileceği için her seferinde tekrar bul)
      setStatus("7/9: Evrak listesinin yüklenmesi bekleniyor...");
      let resultsTableFound = false;
      for (let w = 0; w < 20; w++) {
        await sleep(500);
        aramaDlg = findEvrakAramaDialog() || aramaDlg;
        const tablesCheck = Array.from(aramaDlg.querySelectorAll(".ui-datatable, table"));
        for (const tbl of tablesCheck) {
          const parentDt = tbl.closest(".ui-datatable") || tbl;
          const thTexts = Array.from(parentDt.querySelectorAll("thead th, th")).map(th => normalizeTr(th.innerText || th.textContent || ""));
          if (thTexts.some(t => t.includes("konu")) && thTexts.some(t => t.includes("miat"))) {
            const rowsNow = tbl.querySelectorAll(".ui-datatable-data tr, tbody tr");
            if (rowsNow.length > 0) {
              resultsTableFound = true;
              break;
            }
          }
        }
        if (resultsTableFound) break;
      }

      if (!resultsTableFound) {
        throw new Error("Evrak listesi zaman aşımına uğradı veya sonuç bulunamadı.");
      }

      // 8. Ekranın en altına in ve 9-10. sayfa boyutunu 10'dan 100'e çıkar
      setStatus("8/9: Sayfa başına evrak sayısı 100 yapılıyor...");
      try {
        aramaDlg = findEvrakAramaDialog() || aramaDlg;
        const rppSelect = aramaDlg.querySelector("select.ui-paginator-rpp-options, .ui-paginator select, select");
        if (rppSelect) {
          rppSelect.scrollIntoView({ behavior: "instant", block: "end" });
          const opt100 = Array.from(rppSelect.options).find(opt => opt.value === "100" || (opt.text || "").trim() === "100");
          if (opt100 && rppSelect.value !== opt100.value) {
            rppSelect.value = opt100.value;
            rppSelect.dispatchEvent(new Event("change", { bubbles: true }));
            await sleep(2500);
          }
        } else {
          aramaDlg.scrollTop = aramaDlg.scrollHeight;
        }
      } catch (rppErr) {
        console.warn("[EBYS-MIAT] Sayfa boyutu 100 yapılamadı, mevcut liste okunacak:", rppErr);
      }

      // 11. Tabloyu tara: Oluşturma tarihi bugüne eşit olan evrakların Miat tarihlerini al
      aramaDlg = findEvrakAramaDialog() || aramaDlg;
      setStatus(`9/9: Oluşturma tarihi ${todayStr} olan evraklar inceleniyor...`);
      const tables = Array.from(aramaDlg.querySelectorAll(".ui-datatable, table"));
      let matchedToday = [];
      let totalScanned = 0;

      for (const tbl of tables) {
        const parentDt = tbl.closest(".ui-datatable") || tbl;
        const ths = Array.from(parentDt.querySelectorAll("thead th, th"));
        let konuIdx = -1;
        let olusturmaIdx = -1;
        let miatIdx = -1;
        let noIdx = -1;

        ths.forEach((th, idx) => {
          const t = normalizeTr(th.innerText || th.textContent || "");
          if (noIdx === -1 && (t === "no" || t === "evrak no")) noIdx = idx;
          if (konuIdx === -1 && t.includes("konu")) konuIdx = idx;
          if (olusturmaIdx === -1 && t.includes("olusturma")) olusturmaIdx = idx;
          if (miatIdx === -1 && t.includes("miat")) miatIdx = idx;
        });

        if (konuIdx === -1 || olusturmaIdx === -1 || miatIdx === -1) continue;

        const rows = Array.from(tbl.querySelectorAll(".ui-datatable-data tr, tbody tr"))
          .filter(r => !r.classList.contains("ui-datatable-empty-message"));

        totalScanned = rows.length;

        for (const row of rows) {
          const cells = Array.from(row.querySelectorAll("td"));
          if (cells.length <= Math.max(konuIdx, olusturmaIdx, miatIdx)) continue;

          const olusturmaTxt = (cells[olusturmaIdx].innerText || "").trim();
          const miatRaw = (cells[miatIdx].innerText || "").trim();
          const konuTxt = (cells[konuIdx].innerText || "").trim();
          const evrakNo = noIdx >= 0 && cells[noIdx] ? (cells[noIdx].innerText || "").trim() : "";

          if (!miatRaw || miatRaw === "--" || miatRaw === "-") continue;

          const miatIso = parseTurkishDate(miatRaw);
          if (!miatIso) continue;

          const diffMs = new Date(miatIso).getTime() - Date.now();
          const absDays = Math.floor(Math.abs(diffMs) / (1000 * 60 * 60 * 24));
          const dayDiff = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

          let dayText = "";
          let color = "#2e7d32";
          if (diffMs < 0) {
            dayText = `${absDays} gün gecikti`;
            color = "#d32f2f";
          } else if (dayDiff === 0) {
            dayText = "Bugün son gün";
            color = "#ef6c00";
          } else {
            dayText = `${dayDiff} gün kaldı`;
            color = dayDiff <= 3 ? "#f9a825" : "#2e7d32";
          }

          matchedToday.push({
            evrakNo,
            konu: konuTxt,
            olusturmaRaw: olusturmaTxt,
            miatRaw,
            miatIso,
            diffMs,
            dayText,
            color
          });
        }
        break;
      }

      // 12. Miat tarihine göre sırala ve ilk 5 evrağı göster
      matchedToday.sort((a, b) => a.diffMs - b.diffMs);
      const top5 = matchedToday.slice(0, 5);

      await chrome.storage.local.set({
        [TOP5_STORAGE_KEY]: {
          todayStr,
          totalScanned,
          matchedCount: matchedToday.length,
          top5,
          updatedAt: new Date().toISOString()
        }
      });

      setStatus(`Tamamlandı! ${matchedToday.length} miatlı evrak arasından ilk ${top5.length} gösteriliyor.`);
    } catch (err) {
      setStatus(`Hata: ${err.message}`, true);
    } finally {
      isAutomating = false;
    }
  }

  // =========================================================================
  // SÜRÜKLENEBİLİR HUD PANELİ
  // =========================================================================
  function createHud() {
    let hud = document.getElementById("ebys-miat-hud");
    if (hud) {
      hud.style.display = "block";
      renderHudList();
      return hud;
    }

    hud = document.createElement("div");
    hud.id = "ebys-miat-hud";
    hud.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      width: 410px;
      background: #ffffff;
      border: 2px solid #2e7d32;
      border-radius: 8px;
      box-shadow: 0 8px 28px rgba(0,0,0,0.35);
      z-index: 9999999;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 12px;
      color: #263238;
    `;

    hud.innerHTML = `
      <div id="miat-hud-header" style="display:flex;justify-content:space-between;align-items:center;background:#2e7d32;color:#fff;padding:9px 12px;border-top-left-radius:6px;border-top-right-radius:6px;">
        <span style="font-weight:700;font-size:13px;">⏱️ EBYS Giden Evrak Miat Takipçisi</span>
        <div style="display:flex;gap:4px;">
          <button id="miat-min-btn" style="background:rgba(255,255,255,0.22);color:#fff;border:none;border-radius:3px;padding:2px 6px;cursor:pointer;">_</button>
          <button id="miat-close-btn" style="background:rgba(255,255,255,0.25);color:#fff;border:none;border-radius:3px;padding:2px 7px;cursor:pointer;font-weight:bold;">✕</button>
        </div>
      </div>
      <div id="miat-hud-body" style="padding:10px 12px;">
        <button id="miat-auto-top5-btn" style="width:100%;background:#1b5e20;color:#fff;border:none;border-radius:5px;padding:8px;font-weight:700;font-size:11px;cursor:pointer;margin-bottom:6px;">⚡ Miatı Yaklaşanları Listele</button>
        <div id="miat-top5-panel" style="display:none;background:#e8f5e9;border:1px solid #a5d6a7;border-radius:6px;padding:8px;margin-bottom:8px;"></div>
        <div style="display:flex;gap:6px;margin-bottom:8px;">
          <button id="miat-scan-btn" style="flex:1;background:#2e7d32;color:#fff;border:none;border-radius:5px;padding:7px;font-weight:700;font-size:11px;cursor:pointer;">🔍 Açık Listeyi Tara</button>
          <button id="miat-add-toggle-btn" style="background:#0288d1;color:#fff;border:none;border-radius:5px;padding:7px 10px;font-weight:700;font-size:11px;cursor:pointer;">+ Ekle</button>
          <button id="miat-csv-btn" style="background:#546e7a;color:#fff;border:none;border-radius:5px;padding:7px 10px;font-weight:700;font-size:11px;cursor:pointer;" title="CSV olarak indir">📥 CSV</button>
        </div>

        <div id="miat-add-form" style="display:none;background:#f1f8e9;border:1px solid #c5e1a5;border-radius:6px;padding:8px;margin-bottom:8px;">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-bottom:5px;">
            <input id="miat-in-no" type="text" placeholder="Evrak No / Sayı" style="padding:5px;border:1px solid #b0bec5;border-radius:4px;font-size:11px;">
            <input id="miat-in-alici" type="text" placeholder="Gönderilen Kişi / Kurum" style="padding:5px;border:1px solid #b0bec5;border-radius:4px;font-size:11px;">
          </div>
          <input id="miat-in-konu" type="text" placeholder="Konu (opsiyonel)" style="width:100%;padding:5px;border:1px solid #b0bec5;border-radius:4px;font-size:11px;margin-bottom:5px;">
          <div style="display:flex;gap:5px;align-items:center;">
            <input id="miat-in-date" type="datetime-local" style="flex:1;padding:4px;border:1px solid #b0bec5;border-radius:4px;font-size:11px;">
            <button id="miat-save-btn" style="background:#2e7d32;color:#fff;border:none;border-radius:4px;padding:6px 12px;font-weight:700;font-size:11px;cursor:pointer;">Kaydet</button>
          </div>
        </div>

        <div id="miat-hud-status" style="font-size:11px;color:#1b5e20;margin-bottom:6px;font-weight:600;"></div>

        <div id="miat-hud-list" style="max-height:240px;overflow-y:auto;display:flex;flex-direction:column;gap:5px;"></div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;padding-top:6px;border-top:1px solid #eceff1;font-size:10px;color:#546e7a;">
          <label style="display:flex;align-items:center;gap:4px;cursor:pointer;">
            <input type="checkbox" id="miat-inline-toggle" checked> Tabloda kalan süre rozeti göster
          </label>
          <button id="miat-dash-btn" style="background:none;border:none;color:#0288d1;font-weight:700;font-size:10px;cursor:pointer;padding:0;">Tüm Liste ↗</button>
        </div>
      </div>
    `;

    document.body.appendChild(hud);
    makeDraggable(hud, document.getElementById("miat-hud-header"));

    let minimized = false;
    document.getElementById("miat-min-btn").addEventListener("click", () => {
      minimized = !minimized;
      document.getElementById("miat-hud-body").style.display = minimized ? "none" : "block";
      document.getElementById("miat-min-btn").textContent = minimized ? "□" : "_";
    });

    document.getElementById("miat-close-btn").addEventListener("click", () => {
      hud.style.display = "none";
    });

    document.getElementById("miat-auto-top5-btn").addEventListener("click", () => {
      runTop5MiatAutomation();
    });

    document.getElementById("miat-scan-btn").addEventListener("click", async () => {
      const { added, updated } = scanCurrentPageTables();
      await saveRecords(true);
      injectInlineBadges();
      document.getElementById("miat-hud-status").textContent = `Tarama tamamlandı: ${added} yeni evrak, ${updated} güncelleme.`;
      renderHudList();
    });

    document.getElementById("miat-add-toggle-btn").addEventListener("click", () => {
      const form = document.getElementById("miat-add-form");
      form.style.display = form.style.display === "none" ? "block" : "none";
    });

    document.getElementById("miat-save-btn").addEventListener("click", async () => {
      const noVal = document.getElementById("miat-in-no").value.trim();
      const aliciVal = document.getElementById("miat-in-alici").value.trim();
      const konuVal = document.getElementById("miat-in-konu").value.trim();
      const dateVal = document.getElementById("miat-in-date").value;
      if (!noVal || !dateVal) {
        document.getElementById("miat-hud-status").textContent = "Lütfen evrak no ve miat tarih/saatini girin.";
        return;
      }
      const miatIso = new Date(dateVal).toISOString();
      const keyId = extractLastNumberFromEvrakSayisi(noVal);
      const existing = records.find(r => r.id === keyId);
      if (existing) {
        existing.alici = aliciVal || existing.alici;
        existing.konu = konuVal || existing.konu;
        existing.miatIso = miatIso;
        existing.answered = false;
      } else {
        records.push({
          id: keyId,
          evrakNo: keyId,
          evrakSayisi: noVal,
          alici: aliciVal,
          konu: konuVal,
          miatIso,
          gonderimIso: new Date().toISOString(),
          answered: false,
          updatedAt: new Date().toISOString()
        });
      }
      await saveRecords(true);
      injectInlineBadges();
      document.getElementById("miat-in-no").value = "";
      document.getElementById("miat-in-alici").value = "";
      document.getElementById("miat-in-konu").value = "";
      document.getElementById("miat-in-date").value = "";
      document.getElementById("miat-add-form").style.display = "none";
      document.getElementById("miat-hud-status").textContent = `Kaydedildi: ${keyId}`;
      renderHudList();
    });

    document.getElementById("miat-csv-btn").addEventListener("click", exportCsv);

    document.getElementById("miat-inline-toggle").addEventListener("change", (e) => {
      inlineBadgesEnabled = e.target.checked;
      if (inlineBadgesEnabled) injectInlineBadges();
      else getAllContexts().forEach(c => c.querySelectorAll(".ebys-miat-inline-badge").forEach(b => b.remove()));
    });

    document.getElementById("miat-dash-btn").addEventListener("click", () => {
      chrome.runtime.sendMessage({ action: "OPEN_DASHBOARD" });
    });

    renderHudList();
    return hud;
  }

  function renderHudList() {
    const listEl = document.getElementById("miat-hud-list");
    if (!listEl) return;
    listEl.innerHTML = "";

    const sorted = records
      .filter(r => Boolean(r.miatIso))
      .sort((a, b) => {
        const ia = getRemainingInfo(a.miatIso, a.answered);
        const ib = getRemainingInfo(b.miatIso, b.answered);
        return ia.diffMs - ib.diffMs;
      });

    if (sorted.length === 0) {
      const empty = document.createElement("div");
      empty.style.cssText = "padding:14px;text-align:center;color:#607d8b;border:1px dashed #cfd8dc;border-radius:6px;font-size:11px;";
      empty.textContent = "Kayıtlı evrak yok. 'Açık Listeyi Tara' veya '+ Ekle' ile başlayabilirsiniz.";
      listEl.appendChild(empty);
      return;
    }

    for (const rec of sorted) {
      const info = getRemainingInfo(rec.miatIso, rec.answered);
      const card = document.createElement("div");
      card.style.cssText = `
        background:#f9fafb;
        border:1px solid #e0e0e0;
        border-left:4px solid ${info.color};
        border-radius:5px;
        padding:6px 8px;
        font-size:11px;
      `;

      const top = document.createElement("div");
      top.style.cssText = "display:flex;justify-content:space-between;align-items:center;font-weight:700;margin-bottom:2px;";

      const left = document.createElement("span");
      left.textContent = rec.evrakNo || rec.evrakSayisi;
      left.title = "EBYS içinde bu evrakı aç";
      left.style.cssText = "color:#0288d1;text-decoration:underline;cursor:pointer;";
      left.addEventListener("click", () => {
        openDocumentInEbys(rec.evrakNo, rec.evrakSayisi);
      });

      const right = document.createElement("span");
      right.textContent = info.text;
      right.style.color = info.color;

      top.appendChild(left);
      top.appendChild(right);

      const meta = document.createElement("div");
      meta.style.cssText = "font-size:10px;color:#546e7a;margin-bottom:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;";
      meta.textContent = `${rec.alici || "Alıcı belirtilmedi"} • Miat: ${formatTrDateTime(rec.miatIso)}`;

      const actions = document.createElement("div");
      actions.style.cssText = "display:flex;gap:6px;justify-content:flex-end;";

      const btnDone = document.createElement("button");
      btnDone.textContent = rec.answered ? "Geri Al" : "Cevaplandı";
      btnDone.style.cssText = "background:#eceff1;border:none;border-radius:3px;padding:2px 6px;font-size:10px;cursor:pointer;color:#37474f;";
      btnDone.addEventListener("click", async () => {
        rec.answered = !rec.answered;
        await saveRecords(false);
        injectInlineBadges();
        renderHudList();
      });

      const btnDel = document.createElement("button");
      btnDel.textContent = "Sil";
      btnDel.style.cssText = "background:#ffebee;border:none;border-radius:3px;padding:2px 6px;font-size:10px;cursor:pointer;color:#c62828;";
      btnDel.addEventListener("click", async () => {
        records = records.filter(x => x.id !== rec.id);
        await saveRecords(false);
        injectInlineBadges();
        renderHudList();
      });

      actions.appendChild(btnDone);
      actions.appendChild(btnDel);

      card.appendChild(top);
      card.appendChild(meta);
      card.appendChild(actions);
      listEl.appendChild(card);
    }
  }

  // =========================================================================
  // MESAJ DİNLEYİCİ VE CANLI GÜNCELLEME
  // =========================================================================
  chrome.runtime.onMessage.addListener((req, sender, sendResponse) => {
    if (!req || !req.action) return false;
    if (req.action === "TOGGLE_HUD") {
      if (!isTopWindow) {
        sendResponse({ status: "ignored" });
        return false;
      }
      loadRecords().then(() => {
        const hud = document.getElementById("ebys-miat-hud");
        if (!hud) {
          createHud();
        } else {
          hud.style.display = hud.style.display === "none" ? "block" : "none";
          if (hud.style.display === "block") renderHudList();
        }
        injectInlineBadges();
        sendResponse({ status: "ok" });
      });
      return true;
    }
    if (req.action === "RUN_TOP5_MIAT") {
      if (!isTopWindow) {
        sendResponse({ status: "ignored" });
        return false;
      }
      loadRecords().then(() => {
        runTop5MiatAutomation();
        sendResponse({ status: "started" });
      });
      return true;
    }
    return false;
  });

  if (isTopWindow) {
    loadRecords().then(() => {
      injectInlineBadges();
    });
    // Her dakika kalan gün/saat bilgisini otomatik güncelle
    setInterval(() => {
      const hud = document.getElementById("ebys-miat-hud");
      if (hud && hud.style.display !== "none") renderHudList();
      injectInlineBadges();
    }, 60000);
  }
})();
