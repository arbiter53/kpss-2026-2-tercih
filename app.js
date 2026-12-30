const STORAGE_PROFILE = "kpss_2026_2_profile_v1";
const STORAGE_PERIOD = "kpss_active_period_v1";

const PERIOD_CONFIG = {
  "2026_3": {
    file: "data/json/kpss_2026_3.json",
    title: "KPSS-2026/3 Sağlık Bakanlığı Tercih Sistemi",
    dates: "30 Aralık 2026 – 7 Ocak 2027",
    sub: "ÖSYM Resmi Kılavuz (657/4-B & 663/45-A) • Nitelik Kodları • 2025/5 ve 2025/4 Sağlık Bakanlığı Taban Puanları",
  },
  "2026_2": {
    file: "data/json/kpss_2026_2.json",
    title: "KPSS-2026/2 Merkezi Atama Tercih Sistemi",
    dates: "17–24 Aralık 2026",
    sub: "ÖSYM Resmi Kılavuz • Nitelik Kodları • Özel Koşullar • 2026/1, 2025/2, 2025/1 Taban Puan Karşılaştırması",
  },
};

const LICENSE_EQUIV = {
  "6506": new Set(["B", "BE", "C1", "C1E", "C", "CE", "D1", "D1E", "D", "DE"]),
  "6510": new Set(["C", "CE"]),
  "6514": new Set(["D", "DE"]),
  "6516": new Set(["G"]),
};

const YDS_ORDER = { "": 0, "E": 1, "D": 2, "C": 3, "B": 4, "A": 5 };
const YDS_REQ = { "7115": 1, "7113": 2, "7107": 5 };
const IT_CODES = new Set(["7263", "7267", "7271", "7273", "7277", "7279", "7288", "7289"]);

let CURRENT_PERIOD = "2026_3";
const DATASETS = {};
let DATA = null;
let PREV_SCORES = null;
let USED_CODES_SET = new Set();
let PAGE = 1;
const PAGE_SIZE = 40;

let profile = {
  level: "lisans",
  score: "",
  programKod: "",
  programAd: "",
  gender: "",
  license: "",
  yds: "",
  c6225: false,
  c6551: false,
  c7205: false,
  c7207: false,
  cKalorifer: false,
  cIt: false,
  under30: true,
  over21: true,
};

let filters = {
  search: "",
  elig: "eligible",
  il: "",
  istihdam: "",
  sortBy: "fit",
  branchOnly: false,
  reachableOnly: false,
  noSpecialWarn: false,
};

let myList = []; // array of position kod strings

function trLower(s) {
  return String(s || "")
    .replace(/İ/g, "i")
    .replace(/I/g, "ı")
    .replace(/Ğ/g, "ğ")
    .replace(/Ü/g, "ü")
    .replace(/Ş/g, "ş")
    .replace(/Ö/g, "ö")
    .replace(/Ç/g, "ç")
    .toLowerCase();
}

function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function saveProfile() {
  localStorage.setItem(STORAGE_PROFILE, JSON.stringify(profile));
}

function getListStorageKey() {
  return CURRENT_PERIOD === "2026_2" ? "kpss_2026_2_list_v1" : `kpss_${CURRENT_PERIOD}_list_v1`;
}

function saveMyList() {
  localStorage.setItem(getListStorageKey(), JSON.stringify(myList));
  updateListCounters();
}

function loadMyListForPeriod() {
  myList = [];
  try {
    const l = JSON.parse(localStorage.getItem(getListStorageKey()) || "null");
    if (Array.isArray(l)) myList = l.slice(0, 30);
  } catch {}
}

function loadSavedState() {
  try {
    const savedPeriod = localStorage.getItem(STORAGE_PERIOD);
    if (savedPeriod && PERIOD_CONFIG[savedPeriod]) CURRENT_PERIOD = savedPeriod;
  } catch {}
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_PROFILE) || "null");
    if (p && typeof p === "object") profile = { ...profile, ...p };
  } catch {}
  loadMyListForPeriod();
}

function getMatchedEduCodes() {
  if (!DATA || !profile.programKod) return new Set();
  const lvl = profile.level;
  const matched = new Set();
  const anyCode = lvl === "ortaogretim" ? "2001" : lvl === "onlisans" ? "3001" : "4001";
  matched.add(anyCode);

  for (const [kod, info] of Object.entries(DATA.codes)) {
    if (info.tip !== "ogrenim" || info.level !== lvl) continue;
    const pks = info.program_kodlari || [];
    if (lvl === "ortaogretim") {
      const [alan] = profile.programKod.split(":");
      if (pks.includes(profile.programKod) || pks.includes(`${alan}:*`)) {
        matched.add(kod);
      }
    } else {
      if (pks.includes(profile.programKod)) {
        matched.add(kod);
      }
    }
  }
  return matched;
}

function evaluateCode(code, pos) {
  const info = DATA.codes[code];
  if (!info) return { status: "neutral", reason: "Kod bilgisi" };

  if (info.tip === "ogrenim") {
    const anyCode = pos.level === "ortaogretim" ? "2001" : pos.level === "onlisans" ? "3001" : "4001";
    if (code === anyCode) return { status: "ok", reason: "Herhangi bir program" };
    if (!profile.programKod) {
      return { status: "unselected", reason: "Bölüm şartı (program seçin)" };
    }
    const matched = getMatchedEduCodes();
    if (matched.has(code)) return { status: "ok", reason: "Mezuniyetiniz uyuyor" };
    return { status: "bad", reason: "Mezuniyetiniz bu kodu karşılamıyor" };
  }

  // Special conditions
  if (code === "1101") {
    if (profile.gender === "E") return { status: "ok", reason: "Erkek" };
    if (profile.gender === "K") return { status: "bad", reason: "Erkek aday şartı" };
    return { status: "warn", reason: "Cinsiyet seçiniz (Erkek)" };
  }
  if (code === "1103") {
    if (profile.gender === "K") return { status: "ok", reason: "Kadın" };
    if (profile.gender === "E") return { status: "bad", reason: "Kadın aday şartı" };
    return { status: "warn", reason: "Cinsiyet seçiniz (Kadın)" };
  }
  if (LICENSE_EQUIV[code]) {
    if (!profile.license) return { status: "bad", reason: info.aciklama };
    if (LICENSE_EQUIV[code].has(profile.license)) return { status: "ok", reason: `${profile.license} ehliyetiniz karşılıyor` };
    return { status: "bad", reason: `Eksik sürücü belgesi (${info.aciklama})` };
  }
  if (YDS_REQ[code]) {
    const req = YDS_REQ[code];
    if ((YDS_ORDER[profile.yds] || 0) >= req) return { status: "ok", reason: `YDS ${profile.yds} karşılıyor` };
    return { status: "bad", reason: info.aciklama };
  }
  if (code === "6225") {
    return profile.c6225
      ? { status: "ok", reason: "6225 işaretli" }
      : { status: "bad", reason: "Bilgisayar İşletmeni Sertifikası / dersi gerekli" };
  }
  if (code === "6551") {
    return profile.c6551
      ? { status: "ok", reason: "Özel Güvenlik Kimlik Kartı var" }
      : { status: "bad", reason: "Özel Güvenlik Kimlik Kartı gerekli" };
  }
  if (code === "7205") {
    return (profile.c7205 || profile.c7207)
      ? { status: "ok", reason: "Avukatlık ruhsatı var" }
      : { status: "bad", reason: "Avukatlık ruhsatı gerekli" };
  }
  if (code === "7207") {
    return profile.c7207
      ? { status: "ok", reason: "2+ yıl avukatlık deneyimi var" }
      : { status: "bad", reason: "Avukatlık ruhsatı + 2 yıl deneyim gerekli" };
  }
  if (code === "6251" || code === "6297") {
    return profile.cKalorifer
      ? { status: "ok", reason: "Kalorifer sertifikası var" }
      : { status: "bad", reason: info.aciklama };
  }
  if (IT_CODES.has(code)) {
    return profile.cIt
      ? { status: "ok", reason: "Bilişim/yazılım belgesi işaretli" }
      : { status: "bad", reason: info.aciklama };
  }
  if (code === "7315" || code === "7328") {
    return profile.under30
      ? { status: "warn", reason: "30 yaş sınırı (17.12.1996+) — özel şartları okuyun" }
      : { status: "bad", reason: "30 yaşını doldurmamış olma şartı sağlanmıyor" };
  }
  if (code === "7304") {
    return profile.over21
      ? { status: "warn", reason: "21 yaş + silahlı özel güvenlik raporu — özel şartları okuyun" }
      : { status: "bad", reason: "21 yaşını doldurmuş olma şartı sağlanmıyor" };
  }

  return { status: "warn", reason: info.aciklama };
}

function evaluatePosition(pos) {
  const eduCodes = [];
  const specCodes = [];
  for (const c of pos.nitelikler) {
    const info = DATA.codes[c];
    if (info && info.tip === "ogrenim") eduCodes.push(c);
    else specCodes.push(c);
  }

  const eduEvals = eduCodes.map((c) => ({ code: c, ...evaluateCode(c, pos) }));
  const specEvals = specCodes.map((c) => ({ code: c, ...evaluateCode(c, pos) }));

  // Education is OR: at least one edu code must be ok (or unselected if no program chosen and no general code)
  let eduOk = false;
  let eduPending = false;
  if (eduCodes.length === 0) {
    eduOk = true;
  } else if (eduEvals.some((e) => e.status === "ok")) {
    eduOk = true;
  } else if (!profile.programKod && eduEvals.some((e) => e.status === "unselected")) {
    eduPending = true;
  }

  const failedSpecs = specEvals.filter((e) => e.status === "bad");
  const warnSpecs = specEvals.filter((e) => e.status === "warn");

  const anyCode = pos.level === "ortaogretim" ? "2001" : pos.level === "onlisans" ? "3001" : "4001";
  const isGeneralOnly = eduCodes.includes(anyCode);

  let eligible = false;
  let statusType = "bad"; // ok, pending, bad
  let reasons = [];

  if (!eduOk && !eduPending) {
    reasons.push("Mezuniyet bölümü uyuşmuyor");
  } else if (eduPending) {
    reasons.push("Bölüm şartı için sol panelden program seçin");
  }

  for (const f of failedSpecs) {
    reasons.push(`${f.code}: ${f.reason}`);
  }

  if (eduOk && failedSpecs.length === 0) {
    eligible = true;
    statusType = "ok";
  } else if (eduPending && failedSpecs.length === 0) {
    eligible = false;
    statusType = "pending";
  } else {
    eligible = false;
    statusType = "bad";
  }

  return {
    eligible,
    statusType,
    isGeneralOnly,
    eduOk,
    eduPending,
    eduEvals,
    specEvals,
    warnCount: warnSpecs.length,
    reasons,
  };
}

function getDatasetTerms() {
  return (DATA && DATA.meta && DATA.meta.gecmis_donemler) || ["2026/1", "2025/2", "2025/1"];
}

function getBestRefScore(pos) {
  const g = pos.gecmis || {};
  const terms = getDatasetTerms();

  if (g.exact) {
    for (const t of terms) {
      if (g.exact[t] && g.exact[t].min != null) {
        return { term: t, min: g.exact[t].min, max: g.exact[t].max, kind: "Birebir Kurum+İl+Ünvan", exact: true };
      }
    }
  }
  if (g.kurum_unvan) {
    for (const t of terms) {
      if (g.kurum_unvan[t] && g.kurum_unvan[t].min != null) {
        return { term: t, min: g.kurum_unvan[t].min, max: g.kurum_unvan[t].max, kind: "Aynı Kurum+Ünvan (Diğer İller)", exact: false };
      }
    }
  }
  if (g.il_unvan) {
    for (const t of terms) {
      if (g.il_unvan[t] && g.il_unvan[t].min != null) {
        return { term: t, min: g.il_unvan[t].min, max: g.il_unvan[t].max, kind: "Aynı İl+Ünvan", exact: false };
      }
    }
  }
  if (g.unvan_genel) {
    for (const t of terms) {
      if (g.unvan_genel[t] && g.unvan_genel[t].min != null) {
        return { term: t, min: g.unvan_genel[t].min, max: g.unvan_genel[t].max, kind: "Türkiye Geneli Ünvan", exact: false };
      }
    }
  }
  return null;
}

function parseScore(val) {
  const s = String(val ?? "").trim().replace(",", ".");
  if (!s) return NaN;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : NaN;
}

function getScoreAssessment(pos) {
  const ref = getBestRefScore(pos);
  const myScore = parseScore(profile.score);
  if (!ref) return { ref: null, diff: null, label: "Geçmiş Veri Yok", badgeClass: "badge-neutral", reachable: true };
  if (isNaN(myScore)) {
    return { ref, diff: null, label: `Taban: ${ref.min.toFixed(2)}`, badgeClass: "badge-info", reachable: true };
  }
  const diff = myScore - ref.min;
  if (diff >= 1.5) return { ref, diff, label: `Yüksek Olasılık (+${diff.toFixed(2)})`, badgeClass: "badge-ok", reachable: true };
  if (diff >= -1.0) return { ref, diff, label: `Rekabetçi (${diff >= 0 ? "+" : ""}${diff.toFixed(2)})`, badgeClass: "badge-info", reachable: true };
  if (diff >= -3.5) return { ref, diff, label: `Sürpriz / Riskli (${diff.toFixed(2)})`, badgeClass: "badge-warn", reachable: true };
  return { ref, diff, label: `Çok Zor (${diff.toFixed(2)})`, badgeClass: "badge-bad", reachable: false };
}

function populateIller() {
  const sel = document.getElementById("filter-il");
  const current = sel.value;
  const counts = {};
  const istCounts = {};
  for (const p of DATA.positions) {
    if (p.level !== profile.level) continue;
    counts[p.il] = (counts[p.il] || 0) + 1;
    istCounts[p.istihdam] = (istCounts[p.istihdam] || 0) + 1;
  }
  const iller = Object.keys(counts).sort((a, b) => a.localeCompare(b, "tr"));
  sel.innerHTML = `<option value="">Tüm İller (${iller.length})</option>` +
    iller.map((il) => `<option value="${escapeHtml(il)}">${escapeHtml(il)} (${counts[il]})</option>`).join("");
  sel.value = counts[current] ? current : "";

  const istSel = document.getElementById("filter-istihdam");
  const currentIst = istSel.value;
  const ists = Object.keys(istCounts).sort((a, b) => a.localeCompare(b, "tr"));
  istSel.innerHTML = `<option value="">Tümü</option>` +
    ists.map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)} (${istCounts[k]})</option>`).join("");
  istSel.value = istCounts[currentIst] ? currentIst : "";
}

function syncProfileUI() {
  document.querySelectorAll("#level-seg .seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.level === profile.level);
  });
  document.getElementById("kpss-score").value = profile.score;
  document.getElementById("gender-select").value = profile.gender;
  document.getElementById("license-select").value = profile.license;
  document.getElementById("yds-select").value = profile.yds;
  document.getElementById("chk-6225").checked = profile.c6225;
  document.getElementById("chk-6551").checked = profile.c6551;
  document.getElementById("chk-7205").checked = profile.c7205;
  document.getElementById("chk-7207").checked = profile.c7207;
  document.getElementById("chk-kalorifer").checked = profile.cKalorifer;
  document.getElementById("chk-it").checked = profile.cIt;
  document.getElementById("chk-under30").checked = profile.under30;
  document.getElementById("chk-over21").checked = profile.over21;

  const selBox = document.getElementById("prog-selected-box");
  const matchedBox = document.getElementById("matched-codes-box");
  if (profile.programKod) {
    selBox.classList.remove("hidden");
    document.getElementById("prog-selected-name").textContent = profile.programAd;
    document.getElementById("prog-selected-code").textContent = `Program Kodu: ${profile.programKod}`;
    const matched = Array.from(getMatchedEduCodes()).sort();
    matchedBox.classList.remove("hidden");
    matchedBox.innerHTML = `<strong>Karşıladığınız Nitelik Kodları (${matched.length}):</strong> ${matched.join(", ")}`;
  } else {
    selBox.classList.add("hidden");
    matchedBox.classList.add("hidden");
  }
}

function updateListCounters() {
  document.getElementById("nav-list-count").textContent = `${myList.length}/30`;
  document.getElementById("stat-mylist").textContent = `${myList.length} / 30`;
  document.getElementById("mylist-count-header").textContent = myList.length;
}

function renderFinder() {
  if (!DATA) return;
  const levelPositions = DATA.positions.filter((p) => p.level === profile.level);
  const totalQuota = levelPositions.reduce((s, p) => s + p.adet, 0);

  const evaluated = levelPositions.map((p) => {
    const ev = evaluatePosition(p);
    const sc = getScoreAssessment(p);
    return { pos: p, ev, sc };
  });

  const eligibleAll = evaluated.filter((x) => x.ev.eligible);
  const eligibleQuota = eligibleAll.reduce((s, x) => s + x.pos.adet, 0);
  const realisticCount = eligibleAll.filter((x) => x.sc.reachable && x.sc.ref).length;

  document.getElementById("stat-total-level").textContent = levelPositions.length.toLocaleString("tr-TR");
  document.getElementById("stat-total-quota").textContent = `${totalQuota.toLocaleString("tr-TR")} kontenjan`;
  document.getElementById("stat-eligible").textContent = eligibleAll.length.toLocaleString("tr-TR");
  document.getElementById("stat-eligible-quota").textContent = `${eligibleQuota.toLocaleString("tr-TR")} kontenjan`;
  document.getElementById("stat-realistic").textContent = isNaN(parseScore(profile.score)) ? "-" : realisticCount.toLocaleString("tr-TR");

  const eligEl = document.getElementById("filter-elig");
  const ilEl = document.getElementById("filter-il");
  const istEl = document.getElementById("filter-istihdam");
  if (eligEl) filters.elig = eligEl.value;
  if (ilEl) filters.il = ilEl.value;
  if (istEl) filters.istihdam = istEl.value;

  const q = trLower(filters.search.trim());
  let filtered = evaluated.filter(({ pos, ev, sc }) => {
    if (filters.elig === "eligible" && !ev.eligible) return false;
    if (filters.elig === "ineligible" && ev.eligible) return false;
    if (filters.il && pos.il !== filters.il) return false;
    if (filters.istihdam && pos.istihdam !== filters.istihdam) return false;
    if (filters.branchOnly && ev.isGeneralOnly) return false;
    if (filters.reachableOnly && !sc.reachable) return false;
    if (filters.noSpecialWarn && ev.warnCount > 0) return false;
    if (q) {
      const hay = trLower(`${pos.kod} ${pos.kurum} ${pos.unvan} ${pos.il} ${pos.ilce} ${pos.birim} ${pos.nitelikler.join(" ")}`);
      const tokens = q.split(/\s+/).filter(Boolean);
      for (const tok of tokens) {
        if (!hay.includes(tok)) return false;
      }
    }
    return true;
  });

  // Sort (read directly from DOM select as source of truth too)
  const sortEl = document.getElementById("sort-by");
  if (sortEl) filters.sortBy = sortEl.value;
  const myScore = parseScore(profile.score);

  const fitKey = (x) => {
    if (isNaN(myScore)) {
      return [x.sc.ref ? 0 : 1, x.sc.ref ? x.sc.ref.min : 999];
    }
    if (x.sc.diff == null) return [3, 999];
    if (x.sc.diff >= 0) return [0, x.sc.diff];
    if (x.sc.diff >= -1.5) return [1, Math.abs(x.sc.diff)];
    return [2, Math.abs(x.sc.diff)];
  };

  filtered.sort((a, b) => {
    if (filters.sortBy === "fit") {
      const [ta, va] = fitKey(a);
      const [tb, vb] = fitKey(b);
      if (ta !== tb) return ta - tb;
      if (va !== vb) return va - vb;
      return b.pos.adet - a.pos.adet || a.pos.kurum.localeCompare(b.pos.kurum, "tr");
    }
    if (filters.sortBy === "min_asc") {
      const amin = a.sc.ref ? a.sc.ref.min : 999;
      const bmin = b.sc.ref ? b.sc.ref.min : 999;
      if (amin !== bmin) return amin - bmin;
      return a.pos.kurum.localeCompare(b.pos.kurum, "tr");
    }
    if (filters.sortBy === "min_desc") {
      const amin = a.sc.ref ? a.sc.ref.min : -1;
      const bmin = b.sc.ref ? b.sc.ref.min : -1;
      if (amin !== bmin) return bmin - amin;
      return a.pos.kurum.localeCompare(b.pos.kurum, "tr");
    }
    if (filters.sortBy === "adet_desc") {
      if (b.pos.adet !== a.pos.adet) return b.pos.adet - a.pos.adet;
      return a.pos.kurum.localeCompare(b.pos.kurum, "tr");
    }
    if (filters.sortBy === "il_asc") {
      const c = a.pos.il.localeCompare(b.pos.il, "tr");
      return c !== 0 ? c : a.pos.kurum.localeCompare(b.pos.kurum, "tr");
    }
    const c = a.pos.kurum.localeCompare(b.pos.kurum, "tr");
    return c !== 0 ? c : a.pos.il.localeCompare(b.pos.il, "tr");
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (PAGE > totalPages) PAGE = totalPages;
  const start = (PAGE - 1) * PAGE_SIZE;
  const slice = filtered.slice(start, start + PAGE_SIZE);

  document.getElementById("results-count-label").textContent = `${filtered.length.toLocaleString("tr-TR")} sonuç gösteriliyor`;
  document.getElementById("page-info").textContent = `Sayfa ${PAGE} / ${totalPages} (Toplam ${filtered.length} ilan)`;
  document.getElementById("prev-page-btn").disabled = PAGE <= 1;
  document.getElementById("next-page-btn").disabled = PAGE >= totalPages;

  const listEl = document.getElementById("positions-list");
  if (slice.length === 0) {
    listEl.innerHTML = `<div style="padding:36px;text-align:center;color:var(--text-muted);">Seçili filtrelere uygun kadro bulunamadı. Sol paneldeki şartları veya filtreleri kontrol edin.</div>`;
    return;
  }

  listEl.innerHTML = slice.map(({ pos, ev, sc }) => renderPositionRow(pos, ev, sc)).join("");
}

function renderPositionRow(pos, ev, sc) {
  const inList = myList.includes(pos.kod);
  const rank = inList ? myList.indexOf(pos.kod) + 1 : null;

  let eligBadge = "";
  if (ev.statusType === "ok") {
    eligBadge = `<span class="badge badge-ok">✓ Başvurabilirsiniz</span>`;
  } else if (ev.statusType === "pending") {
    eligBadge = `<span class="badge badge-warn">? Mezuniyet Seçin</span>`;
  } else {
    eligBadge = `<span class="badge badge-bad">✕ Şartlar Uymuyor</span>`;
  }

  const istBadgeClass = pos.istihdam.includes("KİT") ? "badge-violet" : pos.istihdam.includes("SÖZLEŞMELİ") ? "badge-warn" : "badge-neutral";

  const pillsHtml = pos.nitelikler.map((c) => {
    const info = DATA.codes[c] || {};
    const evalItem = ev.eduEvals.find((x) => x.code === c) || ev.specEvals.find((x) => x.code === c) || { status: "neutral" };
    let cls = "nit-neutral";
    let icon = "";
    if (evalItem.status === "ok") { cls = "nit-ok"; icon = "✓"; }
    else if (evalItem.status === "bad") { cls = "nit-bad"; icon = "✕"; }
    else if (evalItem.status === "warn" || evalItem.status === "unselected") { cls = "nit-warn"; icon = "!"; }
    const shortDesc = escapeHtml((info.aciklama || "").slice(0, 72) + ((info.aciklama || "").length > 72 ? "…" : ""));
    return `<button type="button" class="nit-pill ${cls}" onclick="openDrawer('${pos.kod}')" title="${escapeHtml(info.aciklama || c)}">${icon} <strong>${c}</strong> <span style="font-weight:400;opacity:0.9;">${shortDesc}</span></button>`;
  }).join("");

  // History rows
  const g = pos.gecmis || {};
  const source = g.exact || g.kurum_unvan || g.il_unvan || g.unvan_genel;
  let histHtml = "";
  if (source) {
    const tag = g.exact
      ? "Aynı Kurum+İl+Ünvan"
      : g.kurum_unvan
        ? "Kurum+Ünvan (Diğer İl)"
        : g.il_unvan
          ? `${pos.il} İl Geneli`
          : "Ünvan Geneli";
    const rowsHtml = getDatasetTerms()
      .filter((t) => source[t])
      .map((t) => {
        const d = source[t];
        const minStr = d.min != null ? d.min.toFixed(2) : "Boş kaldı";
        const maxStr = d.max != null && d.max !== d.min ? `–${d.max.toFixed(2)}` : "";
        return `<div class="score-row"><span class="score-term">${t}</span><span class="score-val">${minStr}${maxStr}</span></div>`;
      })
      .join("");
    histHtml = `
      <div class="score-box">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:4px;">
          <span style="font-size:0.71rem;font-weight:700;color:var(--text-light);text-transform:uppercase;">${tag}</span>
          <span class="badge ${sc.badgeClass}">${sc.label}</span>
        </div>
        ${rowsHtml}
      </div>
    `;
  } else {
    histHtml = `
      <div class="score-box">
        <span class="badge badge-neutral">Önceki atamalarda veri yok</span>
        <div style="font-size:0.75rem;color:var(--text-muted);margin-top:4px;">Yeni açılan kurum/ünvan olabilir.</div>
      </div>
    `;
  }

  return `
    <article class="pos-row">
      <div>
        <div class="pos-top">
          <span class="pos-kod">${pos.kod}</span>
          <span class="pos-title">${escapeHtml(pos.unvan)}</span>
          ${eligBadge}
          <span class="badge ${istBadgeClass}">${escapeHtml(pos.istihdam)}</span>
          <span class="badge badge-info">${pos.adet} Kadro</span>
        </div>
        <div class="pos-kurum">${escapeHtml(pos.kurum)}</div>
        <div class="pos-meta">
          <span>📍 <strong>${escapeHtml(pos.il)}</strong>${pos.ilce && pos.ilce !== "-" ? " / " + escapeHtml(pos.ilce) : ""}</span>
          <span>🏛 ${escapeHtml(pos.teskilat)}${pos.birim && pos.birim !== "-" ? " • " + escapeHtml(pos.birim) : ""}</span>
          ${pos.sinif ? `<span>Sınıf: ${escapeHtml(pos.sinif)} ${pos.derece ? "Der: " + escapeHtml(pos.derece) : ""}</span>` : ""}
        </div>
        ${pos.aciklama ? `<div style="font-size:0.78rem;color:#92400e;background:#fffbeb;border:1px solid #fde68a;border-radius:6px;padding:5px 8px;margin-bottom:7px;"><strong>Açıklama:</strong> ${escapeHtml(pos.aciklama.slice(0, 170))}${pos.aciklama.length > 170 ? "…" : ""}</div>` : ""}
        ${!ev.eligible && ev.reasons.length ? `<div style="font-size:0.79rem;color:var(--rose);margin-bottom:7px;"><strong>Uyarı:</strong> ${escapeHtml(ev.reasons.slice(0, 2).join(" • "))}</div>` : ""}
        <div class="nit-pills">${pillsHtml}</div>
      </div>
      <div class="pos-right">
        ${histHtml}
        <div class="pos-actions">
          <button type="button" class="btn btn-sm" onclick="openDrawer('${pos.kod}')" style="flex:1;">Detay &amp; Kodlar</button>
          ${
            inList
              ? `<button type="button" class="btn btn-emerald btn-sm" onclick="toggleMyList('${pos.kod}')" style="flex:1;">✓ Listede (#${rank})</button>`
              : `<button type="button" class="btn btn-primary btn-sm" onclick="toggleMyList('${pos.kod}')" style="flex:1;">+ Listeye Ekle</button>`
          }
        </div>
      </div>
    </article>
  `;
}

window.toggleMyList = function (kod) {
  const idx = myList.indexOf(kod);
  if (idx >= 0) {
    myList.splice(idx, 1);
    showToast(`${kod} tercih listenizden çıkarıldı.`);
  } else {
    if (myList.length >= 30) {
      showToast("ÖSYM en fazla 30 tercihe izin verir!");
      return;
    }
    myList.push(kod);
    showToast(`${kod} tercih listenize eklendi (${myList.length}/30).`);
  }
  saveMyList();
  renderFinder();
  renderMyList();
};

window.openDrawer = function (kod) {
  const pos = DATA.positions.find((p) => p.kod === kod);
  if (!pos) return;
  const ev = evaluatePosition(pos);
  const sc = getScoreAssessment(pos);
  const inList = myList.includes(pos.kod);

  document.getElementById("drawer-kod").textContent = `ÖSYM KODU: ${pos.kod} • ${CURRENT_PERIOD === "2026_3" ? "SB" : "SBB"}: ${pos.sbb}`;
  document.getElementById("drawer-title").textContent = `${pos.unvan} — ${pos.il}${pos.ilce && pos.ilce !== "-" ? " (" + pos.ilce + ")" : ""}`;
  document.getElementById("drawer-sub").textContent = pos.kurum;

  const codesHtml = pos.nitelikler.map((c) => {
    const info = DATA.codes[c] || { kod: c, tip: "ozel", aciklama: "Açıklama bulunamadı" };
    const evalItem = ev.eduEvals.find((x) => x.code === c) || ev.specEvals.find((x) => x.code === c) || { status: "neutral", reason: "" };
    let badge = `<span class="badge badge-neutral">Bilgi</span>`;
    if (evalItem.status === "ok") badge = `<span class="badge badge-ok">✓ Uygun</span>`;
    else if (evalItem.status === "bad") badge = `<span class="badge badge-bad">✕ Sağlanmıyor</span>`;
    else if (evalItem.status === "warn" || evalItem.status === "unselected") badge = `<span class="badge badge-warn">! Kontrol Edin</span>`;

    return `
      <div class="code-detail-card">
        <h4>
          <span class="pos-kod">${c}</span>
          <span>${info.tip === "ogrenim" ? "Öğrenim Koşulu" : "Özel Şart / Nitelik"}</span>
          ${badge}
        </h4>
        <div style="font-size:0.86rem;font-weight:600;margin-bottom:4px;">${escapeHtml(info.aciklama)}</div>
        ${evalItem.reason ? `<div style="font-size:0.78rem;color:var(--primary);margin-bottom:4px;">Durumunuz: ${escapeHtml(evalItem.reason)}</div>` : ""}
        ${info.detay ? `<div class="code-detail-text" style="margin-top:6px;padding-top:6px;border-top:1px dashed var(--border);">${escapeHtml(info.detay)}</div>` : ""}
      </div>
    `;
  }).join("");

  const g = pos.gecmis || {};
  const termsOrder = getDatasetTerms();
  const renderSection = (title, obj) => {
    if (!obj) return "";
    const rows = termsOrder.filter((t) => obj[t]).map((t) => {
      const d = obj[t];
      const entries = (d.entries || []).map((e) =>
        `<div style="font-size:0.77rem;color:var(--text-muted);margin-top:2px;">• ${escapeHtml(e.il || e.kurum)}: Kont ${e.kont}, Boş ${e.bos}, Taban <strong>${e.min != null ? e.min.toFixed(5) : "Boş"}</strong>${e.max != null ? " / Tavan " + e.max.toFixed(5) : ""}</div>`
      ).join("");
      return `
        <div style="padding:8px 10px;border:1px solid var(--border);border-radius:8px;margin-bottom:6px;background:var(--surface-2);">
          <div style="display:flex;justify-content:space-between;font-weight:700;font-size:0.84rem;">
            <span>KPSS-${t} (${d.count} kadro${d.kontenjan != null ? ", " + d.kontenjan + " kont." : ""})</span>
            <span>Taban: ${d.min != null ? d.min.toFixed(5) : "Boş"} ${d.max != null ? "• Tavan: " + d.max.toFixed(5) : ""}</span>
          </div>
          ${entries}
        </div>
      `;
    }).join("");
    return `<h4 style="margin:14px 0 8px;font-size:0.9rem;">${title}</h4>${rows}`;
  };

  let contractWarning = "";
  if (pos.istihdam.includes("KİT")) {
    contractWarning = `<div class="alert alert-warn"><strong>KİT Sözleşmeli Personel Uyarısı:</strong> 1/1/2027 sonrası atananlar 3 yıl geçmedikçe merkezi yerleştirmelere ve diğer kurumlara atanamaz (istisnalar hariç).</div>`;
  } else if (pos.istihdam.includes("663/45-A")) {
    contractWarning = `<div class="alert alert-info"><strong>Sağlık Bakanlığı Sözleşmeli Notu (657/4-B &amp; 663/45-A):</strong> Halen 657/4-B veya 663/45-A kapsamında sözleşmeli çalışanlar (kılavuzdaki istisnalar hariç) başvuramaz; sözleşmesini feshedenlerde 1 yıl bekleme süresi uygulanır.</div>`;
  } else if (pos.istihdam.includes("SÖZLEŞMELİ")) {
    contractWarning = `<div class="alert alert-info"><strong>4/B Sözleşmeli Personel Notu:</strong> Halen 4/B sözleşmeli çalışanlar aynı ünvanlı sözleşmeli pozisyonlara atanamaz; sözleşmesini feshedenler 1 yıl bekleme süresine tabidir.</div>`;
  }

  document.getElementById("drawer-body").innerHTML = `
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
      <span class="badge badge-info">${pos.adet} Kontenjan</span>
      <span class="badge badge-neutral">${escapeHtml(pos.istihdam)}</span>
      <span class="badge badge-neutral">${escapeHtml(pos.teskilat)}</span>
      <span class="badge ${sc.badgeClass}">${sc.label}</span>
    </div>
    ${pos.aciklama ? `<div class="alert alert-warn"><strong>Pozisyon Özel Açıklaması:</strong><br/>${escapeHtml(pos.aciklama)}</div>` : ""}
    ${contractWarning}
    <div style="margin-bottom:16px;">
      <button type="button" class="btn ${inList ? "btn-emerald" : "btn-primary"} btn-full" onclick="toggleMyList('${pos.kod}'); openDrawer('${pos.kod}');">
        ${inList ? "✓ Tercih Listenizde (Çıkarmak için tıklayın)" : "+ Tercih Listeme Ekle"}
      </button>
    </div>
    <h3 style="font-size:0.96rem;margin:0 0 10px;">Aranan Nitelik Kodları ve Detaylı Açıklamalar</h3>
    ${codesHtml}
    <h3 style="font-size:0.96rem;margin:18px 0 8px;">Önceki Yerleştirme Taban &amp; Tavan Puanları (${termsOrder.join(" • ")})</h3>
    ${renderSection("1) Aynı Kurum + İl + Ünvan", g.exact)}
    ${renderSection("2) Aynı Kurum + Ünvan (Tüm İller)", g.kurum_unvan)}
    ${renderSection("3) Aynı İl + Ünvan (İl Geneli)", g.il_unvan)}
    ${renderSection("4) Türkiye Geneli Ünvan İstatistiği", g.unvan_genel)}
    ${!g.exact && !g.kurum_unvan && !g.il_unvan && !g.unvan_genel ? `<div class="alert alert-info">Önceki yerleştirmelerde eşleşen kayıt bulunamadı.</div>` : ""}
  `;

  document.getElementById("detail-backdrop").classList.add("open");
};

function closeDrawer() {
  document.getElementById("detail-backdrop").classList.remove("open");
}

function renderMyList() {
  if (!DATA) return;
  const items = myList.map((k) => DATA.positions.find((p) => p.kod === k)).filter(Boolean);
  const alertsEl = document.getElementById("mylist-alerts");
  const summaryEl = document.getElementById("mylist-summary");
  const listEl = document.getElementById("mylist-items");

  const warnings = [];
  const diffLevel = items.filter((p) => p.level !== profile.level);
  if (diffLevel.length > 0) {
    warnings.push(`Listenizde seçili öğrenim düzeyiniz (${profile.level}) dışında ${diffLevel.length} adet tercih bulunuyor. ÖSYM sisteminde yalnızca kendi KPSS düzeyinizdeki tabloyu seçebilirsiniz.`);
  }
  const ineligibleCount = items.filter((p) => !evaluatePosition(p).eligible).length;
  if (ineligibleCount > 0) {
    warnings.push(`Listenizde mevcut profilinize göre şartları tutmayan veya eksik görünen ${ineligibleCount} adet kadro var.`);
  }
  alertsEl.innerHTML = warnings.length
    ? warnings.map((w) => `<div class="alert alert-warn">⚠ ${escapeHtml(w)}</div>`).join("")
    : items.length
      ? `<div class="alert alert-ok">✓ Listenizdeki tüm tercihler profilinizle uyumlu görünüyor. Sıranızı istek önceliğinize göre yukarı/aşağı taşıyabilirsiniz.</div>`
      : "";

  let safe = 0, comp = 0, risky = 0;
  items.forEach((p) => {
    const sc = getScoreAssessment(p);
    if (sc.diff != null) {
      if (sc.diff >= 1.5) safe++;
      else if (sc.diff >= -1.0) comp++;
      else risky++;
    }
  });

  summaryEl.innerHTML = `
    <div class="stat-card"><div class="stat-label">Toplam Tercih</div><div class="stat-val">${items.length} / 30</div></div>
    <div class="stat-card"><div class="stat-label">Yüksek Olasılık (+1.5 üstü)</div><div class="stat-val" style="color:var(--emerald);">${safe}</div></div>
    <div class="stat-card"><div class="stat-label">Rekabetçi (-1.0 / +1.5)</div><div class="stat-val" style="color:var(--primary);">${comp}</div></div>
    <div class="stat-card"><div class="stat-label">Sürpriz / Zor</div><div class="stat-val" style="color:var(--amber);">${risky}</div></div>
  `;

  if (items.length === 0) {
    listEl.innerHTML = `<div style="padding:36px;text-align:center;color:var(--text-muted);">Tercih listeniz henüz boş. "Kadro &amp; Tercih Bulucu" sekmesinden <strong>+ Listeye Ekle</strong> butonunu kullanarak en fazla 30 tercih ekleyebilirsiniz.</div>`;
    return;
  }

  listEl.innerHTML = items.map((pos, idx) => {
    const ev = evaluatePosition(pos);
    const sc = getScoreAssessment(pos);
    return `
      <div class="pref-item">
        <div class="pref-rank">${idx + 1}</div>
        <div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <span class="pos-kod">${pos.kod}</span>
            <strong>${escapeHtml(pos.unvan)}</strong>
            <span class="badge ${sc.badgeClass}">${sc.label}</span>
            ${ev.eligible ? `<span class="badge badge-ok">✓ Uygun</span>` : `<span class="badge badge-bad">✕ Şart Kontrol</span>`}
          </div>
          <div style="font-size:0.84rem;color:var(--text-muted);margin-top:2px;">
            ${escapeHtml(pos.kurum)} • <strong>${escapeHtml(pos.il)}</strong> / ${escapeHtml(pos.ilce)} • ${pos.adet} Kadro
          </div>
          <div style="font-size:0.78rem;color:var(--text-light);margin-top:2px;">
            Nitelikler: ${pos.nitelikler.join(", ")}
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-sm" onclick="movePref(${idx}, -1)" ${idx === 0 ? "disabled" : ""}>↑</button>
          <button type="button" class="btn btn-sm" onclick="movePref(${idx}, 1)" ${idx === items.length - 1 ? "disabled" : ""}>↓</button>
          <button type="button" class="btn btn-sm" onclick="openDrawer('${pos.kod}')">Detay</button>
          <button type="button" class="btn btn-danger btn-sm" onclick="toggleMyList('${pos.kod}')">✕</button>
        </div>
      </div>
    `;
  }).join("");
}

window.movePref = function (idx, delta) {
  const target = idx + delta;
  if (target < 0 || target >= myList.length) return;
  const tmp = myList[idx];
  myList[idx] = myList[target];
  myList[target] = tmp;
  saveMyList();
  renderMyList();
};

function renderDict() {
  if (!DATA) return;
  const q = trLower(document.getElementById("dict-search").value.trim());
  const f = document.getElementById("dict-filter").value;

  const entries = Object.values(DATA.codes).filter((c) => {
    if (f === "used" && !USED_CODES_SET.has(c.kod)) return false;
    if (f === "ozel" && c.tip !== "ozel") return false;
    if (f === "lisans" && c.level !== "lisans") return false;
    if (f === "onlisans" && c.level !== "onlisans") return false;
    if (f === "ortaogretim" && c.level !== "ortaogretim") return false;
    if (q) {
      const hay = trLower(`${c.kod} ${c.aciklama} ${c.detay || ""}`);
      return q.split(/\s+/).every((tok) => hay.includes(tok));
    }
    return true;
  }).sort((a, b) => a.kod.localeCompare(b.kod));

  const slice = entries.slice(0, 150);
  document.getElementById("dict-tbody").innerHTML = slice.map((c) => {
    const cat = c.tip === "ozel" ? "Özel Koşul" : c.level === "lisans" ? "Lisans (4xxx)" : c.level === "onlisans" ? "Ön Lisans (3xxx)" : "Ortaöğretim (2xxx)";
    const usedBadge = USED_CODES_SET.has(c.kod) ? `<div style="margin-top:4px;"><span class="badge badge-ok">2026/2'de var</span></div>` : "";
    return `
      <tr>
        <td><span class="pos-kod">${c.kod}</span>${usedBadge}</td>
        <td>${cat}</td>
        <td>
          <strong>${escapeHtml(c.aciklama)}</strong>
          ${c.detay ? `<div style="font-size:0.79rem;color:var(--text-muted);margin-top:4px;white-space:pre-line;">${escapeHtml(c.detay.slice(0, 450))}${c.detay.length > 450 ? "…" : ""}</div>` : ""}
        </td>
      </tr>
    `;
  }).join("") || `<tr><td colspan="3" style="text-align:center;color:var(--text-muted);">Eşleşen kod bulunamadı.</td></tr>`;
}

async function ensurePrevScoresLoaded() {
  if (PREV_SCORES) return PREV_SCORES;
  const res = await fetch("data/json/prev_scores.json");
  PREV_SCORES = await res.json();
  return PREV_SCORES;
}

async function renderArchive() {
  const rows = await ensurePrevScoresLoaded();
  const q = trLower(document.getElementById("arch-search").value.trim());
  const term = document.getElementById("arch-term").value;
  const lvl = document.getElementById("arch-level").value;
  const sort = document.getElementById("arch-sort").value;

  let filtered = rows.filter((r) => {
    if (term && r.term !== term) return false;
    if (lvl && r.level !== lvl) return false;
    if (q) {
      const hay = trLower(`${r.kod} ${r.program_ad} ${r.unvan}`);
      return q.split(/\s+/).every((tok) => hay.includes(tok));
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sort === "min_asc") return ((a.min ?? 999) - (b.min ?? 999)) || a.kurum.localeCompare(b.kurum, "tr");
    if (sort === "min_desc") return ((b.min ?? -1) - (a.min ?? -1)) || a.kurum.localeCompare(b.kurum, "tr");
    return b.term.localeCompare(a.term) || ((a.min ?? 999) - (b.min ?? 999));
  });

  document.getElementById("arch-count").textContent = `Toplam ${filtered.length.toLocaleString("tr-TR")} kayıt bulundu (ilk 150 satır listeleniyor)`;
  const lvlMap = { lisans: "Lisans", onlisans: "Ön Lisans", ortaogretim: "Ortaöğretim" };
  document.getElementById("arch-tbody").innerHTML = filtered.slice(0, 150).map((r) => `
    <tr>
      <td><span class="badge badge-info">${r.term}</span></td>
      <td>${lvlMap[r.level] || r.level}</td>
      <td>
        <div style="font-weight:600;">${escapeHtml(r.kurum)}</div>
        <div style="font-size:0.77rem;color:var(--text-muted);">${escapeHtml(r.il)}${r.teskilat ? " • " + escapeHtml(r.teskilat) : ""} (${r.kod})</div>
      </td>
      <td><strong>${escapeHtml(r.unvan)}</strong></td>
      <td>${r.kontenjan} / ${r.bos > 0 ? `<span style="color:var(--rose);font-weight:700;">${r.bos} boş</span>` : "0"}</td>
      <td class="score-val">${r.min != null ? r.min.toFixed(5) : "Boş kaldı"}</td>
      <td class="score-val">${r.max != null ? r.max.toFixed(5) : "-"}</td>
    </tr>
  `).join("");
}

function setupProgramAutocomplete() {
  const input = document.getElementById("prog-search");
  const dd = document.getElementById("prog-dropdown");

  const renderOptions = () => {
    const progs = DATA.programs[profile.level] || [];
    const q = trLower(input.value.trim());
    const matches = q
      ? progs.filter((p) => trLower(`${p.kod} ${p.ad}`).includes(q)).slice(0, 50)
      : progs.slice(0, 40);

    dd.innerHTML = matches.map((p) =>
      `<div class="prog-option" data-kod="${escapeHtml(p.kod)}" data-ad="${escapeHtml(p.ad)}">
        <strong>${escapeHtml(p.ad)}</strong> <span style="color:var(--text-light);">(${escapeHtml(p.kod)})</span>
      </div>`
    ).join("") || `<div class="prog-option" style="color:var(--text-muted);">Eşleşen program yok</div>`;
    dd.classList.add("open");
  };

  input.addEventListener("focus", renderOptions);
  input.addEventListener("input", renderOptions);

  dd.addEventListener("click", (e) => {
    const opt = e.target.closest(".prog-option");
    if (!opt || !opt.dataset.kod) return;
    profile.programKod = opt.dataset.kod;
    profile.programAd = opt.dataset.ad;
    input.value = "";
    dd.classList.remove("open");
    saveProfile();
    syncProfileUI();
    PAGE = 1;
    renderFinder();
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".prog-autocomplete")) dd.classList.remove("open");
  });
}

function setupEvents() {
  // Period switcher
  document.querySelectorAll("#period-switcher .period-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pid = btn.dataset.period;
      if (pid && pid !== CURRENT_PERIOD) {
        loadPeriod(pid);
      }
    });
  });

  // Navigation tabs
  document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".nav-tab").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const tab = btn.dataset.tab;
      ["finder", "mylist", "codes", "archive"].forEach((t) => {
        document.getElementById(`tab-${t}`).classList.toggle("hidden", t !== tab);
      });
      if (tab === "mylist") renderMyList();
      if (tab === "codes") renderDict();
      if (tab === "archive") renderArchive();
    });
  });

  // Level segmented
  document.querySelectorAll("#level-seg .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (profile.level === btn.dataset.level) return;
      profile.level = btn.dataset.level;
      profile.programKod = "";
      profile.programAd = "";
      filters.il = "";
      saveProfile();
      syncProfileUI();
      populateIller();
      PAGE = 1;
      renderFinder();
    });
  });

  // Profile inputs
  const bindProfile = (id, key, isCheck = false) => {
    const el = document.getElementById(id);
    const handler = (e) => {
      profile[key] = isCheck ? e.target.checked : e.target.value;
      saveProfile();
      PAGE = 1;
      renderFinder();
    };
    el.addEventListener("input", handler);
    el.addEventListener("change", handler);
  };
  bindProfile("kpss-score", "score");
  bindProfile("gender-select", "gender");
  bindProfile("license-select", "license");
  bindProfile("yds-select", "yds");
  bindProfile("chk-6225", "c6225", true);
  bindProfile("chk-6551", "c6551", true);
  bindProfile("chk-7205", "c7205", true);
  bindProfile("chk-7207", "c7207", true);
  bindProfile("chk-kalorifer", "cKalorifer", true);
  bindProfile("chk-it", "cIt", true);
  bindProfile("chk-under30", "under30", true);
  bindProfile("chk-over21", "over21", true);

  document.getElementById("clear-prog-btn").addEventListener("click", () => {
    profile.programKod = "";
    profile.programAd = "";
    saveProfile();
    syncProfileUI();
    PAGE = 1;
    renderFinder();
  });

  document.getElementById("reset-profile-btn").addEventListener("click", () => {
    profile = {
      level: "lisans", score: "", programKod: "", programAd: "",
      gender: "", license: "", yds: "",
      c6225: false, c6551: false, c7205: false, c7207: false,
      cKalorifer: false, cIt: false, under30: true, over21: true,
    };
    saveProfile();
    syncProfileUI();
    populateIller();
    PAGE = 1;
    renderFinder();
    showToast("Profil sıfırlandı.");
  });

  // Filters
  const bindFilter = (id, key) => {
    const el = document.getElementById(id);
    const handler = (e) => {
      filters[key] = e.target.value;
      PAGE = 1;
      renderFinder();
    };
    el.addEventListener("input", handler);
    el.addEventListener("change", handler);
  };
  bindFilter("search-input", "search");
  bindFilter("filter-elig", "elig");
  bindFilter("filter-il", "il");
  bindFilter("filter-istihdam", "istihdam");
  bindFilter("sort-by", "sortBy");

  const bindChip = (id, key) => {
    const el = document.getElementById(id);
    el.addEventListener("click", () => {
      filters[key] = !filters[key];
      el.classList.toggle("active", filters[key]);
      PAGE = 1;
      renderFinder();
    });
  };
  bindChip("toggle-branch-only", "branchOnly");
  bindChip("toggle-score-reachable", "reachableOnly");
  bindChip("toggle-no-special-warn", "noSpecialWarn");

  document.getElementById("prev-page-btn").addEventListener("click", () => {
    if (PAGE > 1) { PAGE--; renderFinder(); window.scrollTo({ top: 0, behavior: "smooth" }); }
  });
  document.getElementById("next-page-btn").addEventListener("click", () => {
    PAGE++; renderFinder(); window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Drawer
  document.getElementById("close-drawer-btn").addEventListener("click", closeDrawer);
  document.getElementById("detail-backdrop").addEventListener("click", (e) => {
    if (e.target.id === "detail-backdrop") closeDrawer();
  });

  // My list actions
  document.getElementById("copy-codes-btn").addEventListener("click", async () => {
    if (myList.length === 0) return showToast("Liste boş.");
    const lines = myList.map((k, i) => {
      const p = DATA.positions.find((x) => x.kod === k);
      return `${i + 1}. ${k} — ${p ? p.unvan + " (" + p.kurum + " / " + p.il + ")" : ""}`;
    }).join("\n");
    try {
      await navigator.clipboard.writeText(lines);
      showToast("Tercih kodları panoya kopyalandı!");
    } catch {
      showToast("Kopyalama başarısız; CSV olarak indirebilirsiniz.");
    }
  });

  document.getElementById("export-csv-btn").addEventListener("click", () => {
    if (myList.length === 0) return showToast("Liste boş.");
    const header = ["Sira", "OSYM_Kodu", "Kurum", "Unvan", "Il", "Ilce", "Istihdam", "Adet", "Nitelikler"];
    const rows = myList.map((k, i) => {
      const p = DATA.positions.find((x) => x.kod === k);
      if (!p) return [i + 1, k];
      return [i + 1, p.kod, p.kurum, p.unvan, p.il, p.ilce, p.istihdam, p.adet, p.nitelikler.join(" ")];
    });
    const csv = "\uFEFF" + [header, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `kpss_${CURRENT_PERIOD}_tercih_listem.csv`;
    a.click();
  });

  document.getElementById("clear-list-btn").addEventListener("click", () => {
    myList = [];
    saveMyList();
    renderMyList();
    renderFinder();
    showToast("Tercih listesi temizlendi.");
  });

  // Dictionary & Archive
  document.getElementById("dict-search").addEventListener("input", renderDict);
  document.getElementById("dict-filter").addEventListener("change", renderDict);
  document.getElementById("arch-search").addEventListener("input", renderArchive);
  document.getElementById("arch-term").addEventListener("change", renderArchive);
  document.getElementById("arch-level").addEventListener("change", renderArchive);
  document.getElementById("arch-sort").addEventListener("change", renderArchive);
}

async function loadPeriod(periodId) {
  if (!PERIOD_CONFIG[periodId]) return;
  CURRENT_PERIOD = periodId;
  localStorage.setItem(STORAGE_PERIOD, periodId);

  const cfg = PERIOD_CONFIG[periodId];
  document.querySelectorAll("#period-switcher .period-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.period === periodId);
  });
  document.getElementById("header-title").textContent = cfg.title;
  document.getElementById("header-dates").textContent = cfg.dates;
  document.getElementById("header-sub").textContent = cfg.sub;
  document.title = cfg.title;

  if (!DATASETS[periodId]) {
    document.getElementById("loading-banner").className = "alert alert-info";
    document.getElementById("loading-banner").textContent = `${cfg.title} verileri yükleniyor...`;
    document.getElementById("loading-banner").classList.remove("hidden");
    const res = await fetch(cfg.file);
    DATASETS[periodId] = await res.json();
  }

  DATA = DATASETS[periodId];
  USED_CODES_SET = new Set();
  for (const p of DATA.positions) {
    for (const c of p.nitelikler) USED_CODES_SET.add(c);
  }

  loadMyListForPeriod();
  document.getElementById("loading-banner").classList.add("hidden");
  document.getElementById("tab-finder").classList.remove("hidden");

  filters.il = "";
  filters.istihdam = "";
  document.getElementById("filter-il").value = "";
  document.getElementById("filter-istihdam").value = "";

  syncProfileUI();
  populateIller();
  updateListCounters();
  PAGE = 1;
  renderFinder();
  renderMyList();
  renderDict();
}

async function init() {
  loadSavedState();
  setupProgramAutocomplete();
  setupEvents();
  try {
    await loadPeriod(CURRENT_PERIOD);
  } catch (err) {
    document.getElementById("loading-banner").className = "alert alert-warn";
    document.getElementById("loading-banner").textContent =
      "Veri yüklenemedi. Lütfen uygulamayı start.sh veya local HTTP sunucusu üzerinden açın: " + err.message;
  }
}

init();
