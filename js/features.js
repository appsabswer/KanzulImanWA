/* ========================================================
   Kanzul Iman WebApp v2.1.1 (DB v15) - Modular Feature Suite
   Matches Android 2026.v9+ & Windows v2.1.1 Parity
   ======================================================== */

const KI_DB_VERSION = '20261019_v15';
const KI_DAILY_MAX_HISTORY = 25;

const KI_RECITERS = [
  { id: 'Abdul_Basit_Murattal_192kbps', bn: 'শায়খ আবদুল বাসিত (মুরাত্তাল)', ur: 'قاری عبد الباسط (مرتل)', en: 'Abdul Basit (Murattal)', hi: 'क़ारी अब्दुल बासित (मुरत्तल)' },
  { id: 'Alafasy_128kbps', bn: 'মিশারি রাশিদ আল-আফাসী', ur: 'قاری مشاری راشد العفاسی', en: 'Mishary Rashid Alafasy', hi: 'मिशारी राशिद अल-अफ़ासी' },
  { id: 'Abdurrahmaan_As-Sudais_192kbps', bn: 'আবদুর রহমান আস-সুদাইস', ur: 'قاری عبد الرحمن السدیس', en: 'Abdurrahman As-Sudais', hi: 'अब्दुर्रहमान अस-सुदैस' },
  { id: 'Husary_128kbps', bn: 'মাহমুদ খলিল আল-হুসারী', ur: 'قاری محمود خلیل الحصری', en: 'Mahmoud Khalil Al-Husary', hi: 'महमूद ख़लील अल-हुसरी' }
];

function escapeHtml(raw) {
  return String(raw == null ? '' : raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getFieldByLang(obj, prefix, lang = State.activeLang) {
  if (!obj) return '';
  if (lang === 'ur') return obj[`${prefix}_ur`] || obj[`${prefix}_bn`] || obj[`${prefix}_en`] || '';
  if (lang === 'en') return obj[`${prefix}_en`] || obj[`${prefix}_bn`] || obj[`${prefix}_ur`] || '';
  if (lang === 'hi') return obj[`${prefix}_hi`] || obj[`${prefix}_en`] || obj[`${prefix}_bn`] || '';
  return obj[`${prefix}_bn`] || obj[`${prefix}_en`] || obj[`${prefix}_ur`] || '';
}

function normalizeDigitsToAscii(str) {
  if (!str) return '';
  const map = {
    '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
    '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
    '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9'
  };
  return String(str).replace(/[০-৯٠-٩۰-۹०-९]/g, (ch) => map[ch] || ch);
}

function normalizeArabicForSearch(text) {
  if (!text) return '';
  return String(text)
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ک/g, 'ك')
    .replace(/ی/g, 'ي')
    .trim();
}

function normalizeIndicForSearch(text) {
  if (!text) return '';
  return String(text)
    .replace(/[\u200c\u200d]/g, '')
    .replace(/[़্्]/g, '')
    .toLowerCase()
    .trim();
}

function parseQuickJump(rawQuery, suras) {
  const clean = normalizeDigitsToAscii(rawQuery).trim();
  if (!clean) return null;

  // Numeric format: 2:255 or 2 255 or 2/255
  const numMatch = clean.match(/^(\d{1,3})\s*[:/\-\s]\s*(\d{1,3})$/);
  if (numMatch) {
    const s = parseInt(numMatch[1], 10);
    const a = parseInt(numMatch[2], 10);
    if (s >= 1 && s <= 114 && a >= 1) return { suraIndex: s, ayaIndex: a };
  }

  // Pure Surah number
  if (/^\d{1,3}$/.test(clean)) {
    const s = parseInt(clean, 10);
    if (s >= 1 && s <= 114) return { suraIndex: s, ayaIndex: 1 };
  }

  // Name + optional Ayah number (e.g., "Yasin 36", "বাকারা ২৫৫")
  const trailAya = clean.match(/^(.+?)\s+(\d{1,3})$/);
  const namePart = (trailAya ? trailAya[1] : clean).toLowerCase().trim();
  const ayaPart = trailAya ? parseInt(trailAya[2], 10) : 1;
  const sura = (suras || []).find((s) =>
    [s.name_en, s.name_bn, s.name_ur, s.name_hi, s.name_ar].some((n) =>
      n && normalizeIndicForSearch(n).includes(normalizeIndicForSearch(namePart))
    )
  );
  if (sura) {
    return {
      suraIndex: sura.sura_index,
      ayaIndex: Math.min(Math.max(ayaPart, 1), sura.total_ayats || ayaPart)
    };
  }
  return null;
}

// ========================================================
// One-time v15 Browser Cache & State Hygiene Guard
// ========================================================
async function ensureV15BrowserCleanState() {
  try {
    const current = localStorage.getItem('ki_db_version');
    if (current !== KI_DB_VERSION) {
      // Remove any old cached surah / daily / non-v15 state keys while keeping language/theme/user notes
      ['ki_daily_ayah', 'ki_last_read', 'ki_surah_cache'].forEach((k) => localStorage.removeItem(k));
      localStorage.setItem('ki_db_version', KI_DB_VERSION);
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k !== 'kanzuliman-pwa-v15').map((k) => caches.delete(k)));
      }
    }
  } catch (e) {}
}

// ========================================================
// Last Read, Bookmarks & Khatam Managers (localStorage)
// ========================================================
const LastReadManager = {
  KEY: 'ki_last_read_v15',
  load() {
    try {
      const raw = JSON.parse(localStorage.getItem(this.KEY) || 'null');
      if (raw && raw.suraIndex >= 1 && raw.suraIndex <= 114) return raw;
    } catch (e) {}
    return { mode: 'reader', suraIndex: 1, ayaIndex: 1, mushafLayout: '15line', mushafPage: 2 };
  },
  saveReader(suraIndex, ayaIndex = 1) {
    const cur = this.load();
    localStorage.setItem(this.KEY, JSON.stringify({
      ...cur,
      mode: 'reader',
      suraIndex: Math.min(114, Math.max(1, suraIndex)),
      ayaIndex: Math.max(1, ayaIndex)
    }));
  },
  saveMushaf(layout, page, suraIndex = 1, ayaIndex = 1) {
    const cur = this.load();
    localStorage.setItem(this.KEY, JSON.stringify({
      ...cur,
      mode: 'mushaf',
      suraIndex: Math.min(114, Math.max(1, suraIndex)),
      ayaIndex: Math.max(1, ayaIndex),
      mushafLayout: layout || '15line',
      mushafPage: Math.max(1, page || 2)
    }));
  }
};

const BookmarkManager = {
  KEY: 'ki_bookmarks_v2',
  loadAll() {
    try {
      const list = JSON.parse(localStorage.getItem(this.KEY) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  },
  saveAll(list) {
    localStorage.setItem(this.KEY, JSON.stringify(list));
  },
  find(suraIndex, ayaIndex) {
    return this.loadAll().find((b) => b.suraIndex === suraIndex && b.ayaIndex === ayaIndex) || null;
  },
  upsert(item) {
    const list = this.loadAll().filter((b) => !(b.suraIndex === item.suraIndex && b.ayaIndex === item.ayaIndex));
    list.unshift({
      suraIndex: item.suraIndex,
      ayaIndex: item.ayaIndex,
      surahName: item.surahName || `Surah ${item.suraIndex}`,
      folder: ['General', 'Favorites', 'Memorize'].includes(item.folder) ? item.folder : 'General',
      note: String(item.note || '').slice(0, 1200),
      updatedAt: Date.now()
    });
    this.saveAll(list);
    return list;
  },
  remove(suraIndex, ayaIndex) {
    const list = this.loadAll().filter((b) => !(b.suraIndex === suraIndex && b.ayaIndex === ayaIndex));
    this.saveAll(list);
    return list;
  },
  importJson(rawText) {
    const parsed = JSON.parse(rawText);
    const items = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.bookmarks) ? parsed.bookmarks : null);
    if (!items) throw new Error('Invalid bookmark backup format');
    const existing = this.loadAll();
    let count = 0;
    items.forEach((inc) => {
      const s = parseInt(inc.suraIndex, 10);
      const a = parseInt(inc.ayaIndex, 10);
      if (s >= 1 && s <= 114 && a >= 1) {
        const idx = existing.findIndex((e) => e.suraIndex === s && e.ayaIndex === a);
        const cleanItem = {
          suraIndex: s,
          ayaIndex: a,
          surahName: String(inc.surahName || inc.suraNameEn || `Surah ${s}`).slice(0, 120),
          folder: ['General', 'Favorites', 'Memorize'].includes(inc.folder) ? inc.folder : 'General',
          note: String(inc.note || '').slice(0, 1200),
          updatedAt: Number(inc.updatedAt || inc.timestamp || Date.now())
        };
        if (idx >= 0) existing[idx] = cleanItem;
        else existing.push(cleanItem);
        count++;
      }
    });
    this.saveAll(existing);
    return count;
  }
};

const KhatamTracker = {
  KEY: 'ki_khatam_v2',
  load() {
    try {
      const data = JSON.parse(localStorage.getItem(this.KEY) || 'null');
      if (data && Array.isArray(data.completedJuz)) return data;
    } catch (e) {}
    return { completedJuz: [], dailyTargetJuz: 1, streakDays: 0, lastDay: 0 };
  },
  save(state) {
    localStorage.setItem(this.KEY, JSON.stringify(state));
  },
  toggleJuz(juzNo) {
    const st = this.load();
    const set = new Set(st.completedJuz);
    const today = Math.floor(Date.now() / 86400000);
    if (set.has(juzNo)) {
      set.delete(juzNo);
    } else {
      set.add(juzNo);
      if (st.lastDay === today - 1) st.streakDays = (st.streakDays || 0) + 1;
      else if (st.lastDay !== today) st.streakDays = 1;
      st.lastDay = today;
    }
    st.completedJuz = Array.from(set).sort((a, b) => a - b);
    this.save(st);
    return st;
  },
  setDailyTarget(n) {
    const st = this.load();
    st.dailyTargetJuz = Math.min(30, Math.max(1, parseInt(n, 10) || 1));
    this.save(st);
    return st;
  },
  reset() {
    const st = { completedJuz: [], dailyTargetJuz: 1, streakDays: 0, lastDay: 0 };
    this.save(st);
    return st;
  }
};

// ========================================================
// Smart Random Daily Ayah (Anti-Repeat Pool)
// ========================================================
const KI_RECENT_DAILY_KEY = 'ki_recent_daily_idx_v15';

function pickRandomConciseIndex(totalCount, excludeLoc = null, concisePool = null) {
  if (totalCount <= 1) return 0;
  let recent = [];
  try {
    recent = JSON.parse(localStorage.getItem(KI_RECENT_DAILY_KEY) || '[]');
    if (!Array.isArray(recent)) recent = [];
  } catch (e) { recent = []; }

  const validRecent = new Set(recent.filter((i) => Number.isInteger(i) && i >= 0 && i < totalCount));
  if (excludeLoc && Array.isArray(concisePool)) {
    const exIdx = concisePool.findIndex((p) => p[0] === excludeLoc.suraIndex && p[1] === excludeLoc.ayaIndex);
    if (exIdx >= 0) validRecent.add(exIdx);
  }
  const excluded = validRecent.size < totalCount ? Array.from(validRecent).sort((a, b) => a - b) : [];
  const candidates = totalCount - excluded.length;
  let pick = Math.floor(Math.random() * Math.max(1, candidates));
  for (let i = 0; i < excluded.length; i++) {
    if (pick >= excluded[i]) pick++;
    else break;
  }
  pick = Math.min(Math.max(pick, 0), totalCount - 1);
  recent.push(pick);
  while (recent.length > KI_DAILY_MAX_HISTORY) recent.shift();
  try { localStorage.setItem(KI_RECENT_DAILY_KEY, JSON.stringify(recent)); } catch (e) {}
  return pick;
}

async function loadRandomDailyAyah(excludeCurrent = true) {
  const pagesData = State.mushafPages;
  const concise = (pagesData && pagesData.concise) ? pagesData.concise : [[2, 255], [94, 5], [103, 1], [112, 1]];
  const curLoc = excludeCurrent && State.dailyAyah ? { suraIndex: State.dailyAyah.sura.sura_index, ayaIndex: State.dailyAyah.verse.aya } : null;
  const idx = pickRandomConciseIndex(concise.length, curLoc, concise);
  const [sIdx, aIdx] = concise[idx] || [1, 1];
  const sData = await fetchSurahCached(sIdx);
  const verse = (sData.verses || []).find((v) => v.aya === aIdx) || sData.verses[0];
  State.dailyAyah = { sura: sData.sura, verse };
  if (State.activePaneView === 'home') renderHomeDashboard();
}

// Lazy Surah & Search Index Cache
const SurahJsonCache = new Map();
async function fetchSurahCached(suraIndex) {
  if (SurahJsonCache.has(suraIndex)) return SurahJsonCache.get(suraIndex);
  const res = await fetch(`./data/surah/${suraIndex}.json`);
  const data = await res.json();
  SurahJsonCache.set(suraIndex, data);
  return data;
}

let SearchIndexPromise = null;
async function fetchSearchIndex() {
  if (!SearchIndexPromise) {
    SearchIndexPromise = fetch('./data/search_index.json').then((r) => r.json());
  }
  return SearchIndexPromise;
}

// ========================================================
// Home Dashboard Renderer (Desktop & Mobile Full Parity)
// ========================================================
function renderHomeDashboard() {
  State.activePaneView = 'home';
  const container = document.getElementById('readerContent');
  if (!container) return;
  const lang = State.activeLang;
  const lastRead = LastReadManager.load();
  const khatam = KhatamTracker.load();
  const pct = Math.round((khatam.completedJuz.length / 30) * 100);
  const bookmarksCount = BookmarkManager.loadAll().length;

  const daily = State.dailyAyah;
  const dSura = daily ? daily.sura : null;
  const dVerse = daily ? daily.verse : null;
  const dSuraName = dSura ? getFieldByLang(dSura, 'name', lang) : '';
  const dTr = dVerse ? getFieldByLang(dVerse, 'tr', lang) : '';

  const lrSura = State.suras.find((s) => s.sura_index === lastRead.suraIndex);
  const lrName = lrSura ? getFieldByLang(lrSura, 'name', lang) : `${t('aya')} ${lastRead.suraIndex}`;
  const lrSubtitle = lastRead.mode === 'mushaf'
    ? `${t('mushafMode')} • ${t('pageLabel')} ${toLocalizedNum(lastRead.mushafPage || 2, lang)}`
    : `${t('aya')} ${toLocalizedNum(lastRead.ayaIndex || 1, lang)}`;

  const tiles = [
    { icon: 'ic_grid_mushaf.webp', title: t('mushafMode'), sub: t('tileMushafSub'), action: `openMushafPage('${lastRead.mushafLayout || '15line'}', ${lastRead.mushafPage || 2})` },
    { icon: 'ic_grid_roots.webp', title: t('tabRoot').replace(/\s*\(.*?\)/, ''), sub: t('tileRootsSub'), action: "openSidebarSection('root')" },
    { icon: 'ic_grid_khatme_quran.webp', title: t('khatamTitle'), sub: t('tileKhatamSub'), action: 'renderKhatamAndDuaView()' },
    { icon: 'ic_grid_sajdah.webp', title: t('tabSajdah').replace(/\s*\(.*?\)/, ''), sub: t('tileSajdahSub'), action: "renderGuidesView('sajdah')" },
    { icon: 'ic_grid_tajweed.webp', title: t('waqfTajweedTitle'), sub: t('tileWaqfSub'), action: "renderGuidesView('tajweed')" },
    { icon: 'ic_grid_about.webp', title: t('bookmarksNotesTitle'), sub: `${toLocalizedNum(bookmarksCount, lang)} ${t('savedLabel')}`, action: 'renderBookmarksAndNotesView()' },
    { icon: null, title: t('onlineTafsirsTitle'), sub: t('tileOnlineSub'), action: "renderGuidesView('online')" },
    { icon: null, title: t('researchArticlesTitle'), sub: t('tileAboutSub'), action: "renderGuidesView('articles')" },
    { icon: null, title: t('globalSearchLabel'), sub: 'Ctrl + F', action: 'openSearch()' }
  ];

  container.innerHTML = `
    <div class="home-dashboard">
      <div class="home-hero-card">
        <div class="home-hero-left">
          <img src="icons/app_logo.png" alt="Logo" class="home-hero-logo">
          <div>
            <h2 style="color:var(--primary-gold); font-size:20px; margin-bottom:2px;">${escapeHtml(t('appTitle'))} — ${escapeHtml(t('appSubtitle'))}</h2>
            <div style="font-size:12.5px; color:var(--text-muted);">${escapeHtml(t('heroAttribution'))}</div>
          </div>
        </div>
        <button class="surah-action-pill active" onclick="openSearch()">
          <span>🔍 ${escapeHtml(t('searchTitle'))} (Ctrl+F)</span>
        </button>
      </div>

      ${daily ? `
        <div class="daily-ayah-card">
          <div class="daily-ayah-top-accent"></div>
          <div class="daily-ayah-inner">
            <div class="daily-ayah-header">
              <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                <span class="daily-ayah-badge">۞ ${escapeHtml(t('dailyAyahTitle'))}</span>
                <strong style="font-size:13.5px; color:var(--text-main);">${escapeHtml(dSuraName)} (${toLocalizedNum(dSura.sura_index, lang)}:${toLocalizedNum(dVerse.aya, lang)})</strong>
              </div>
              <div class="ayat-actions">
                <button class="ayat-btn" onclick="loadRandomDailyAyah(true)" title="${escapeHtml(t('shuffleAyah'))}">🔄 ${escapeHtml(t('shuffleAyahShort'))}</button>
                <button class="ayat-btn" onclick="copyDailyAyah()">${ICONS.copy} ${escapeHtml(t('copy'))}</button>
                <button class="ayat-btn" onclick="openDailyShareCard()">🖼️ ${escapeHtml(t('cardLabel'))}</button>
                <button class="surah-action-pill active" onclick="loadSurah(${dSura.sura_index}, null, ${dVerse.aya})">${escapeHtml(t('readInSurah'))}</button>
              </div>
            </div>
            <div class="daily-ayah-ar">${applyTajweed(dVerse.ar)} <span style="font-size:0.8em;">﴿${toLocalizedNum(dVerse.aya, 'ur')}﴾</span></div>
            <div class="daily-ayah-tr ${lang === 'ur' ? 'dir-rtl' : ''}">${escapeHtml(dTr)}</div>
          </div>
        </div>
      ` : ''}

      <div class="home-two-col">
        <div class="home-summary-card" onclick="${lastRead.mode === 'mushaf' ? `openMushafPage('${lastRead.mushafLayout || '15line'}', ${lastRead.mushafPage || 2})` : `loadSurah(${lastRead.suraIndex}, null, ${lastRead.ayaIndex || 1})`}">
          <div style="font-size:12px; font-weight:700; color:var(--primary-gold); margin-bottom:4px;">📖 ${escapeHtml(t('continueLastRead'))}</div>
          <div style="font-size:16px; font-weight:700; margin-bottom:2px;">${escapeHtml(lrName)}</div>
          <div style="font-size:12.5px; color:var(--text-muted);">${escapeHtml(lrSubtitle)}</div>
        </div>

        <div class="home-summary-card" onclick="renderKhatamAndDuaView()">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span style="font-size:12px; font-weight:700; color:var(--primary-gold);">🕌 ${escapeHtml(t('khatamTitle'))}</span>
            <span style="font-size:12.5px; font-weight:700;">${toLocalizedNum(khatam.completedJuz.length, lang)}/${toLocalizedNum(30, lang)} (${toLocalizedNum(pct, lang)}%)</span>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
          <div style="font-size:12px; color:var(--text-muted);">🔥 ${escapeHtml(t('streakLabel'))}: ${toLocalizedNum(khatam.streakDays || 0, lang)} • 🎯 ${escapeHtml(t('dailyTargetLabel'))}: ${toLocalizedNum(khatam.dailyTargetJuz || 1, lang)}</div>
        </div>
      </div>

      <div class="home-feature-grid">
        ${tiles.map((tile) => `
          <div class="home-tile" onclick="${tile.action}">
            <div class="home-tile-icon">
              ${tile.icon ? `<img src="icons/${tile.icon}" alt="">` : '<span style="font-size:18px;">۞</span>'}
            </div>
            <div style="min-width:0;">
              <div style="font-weight:700; font-size:13.5px; color:var(--text-main);">${escapeHtml(tile.title)}</div>
              <div style="font-size:11.5px; color:var(--text-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(tile.sub)}</div>
            </div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function openSidebarSection(tabName) {
  if (window.innerWidth < 1024) {
    exitMobileReader();
  }
  document.querySelectorAll('.sidebar-tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.target === tabName);
  });
  switchSidebarTab(tabName);
}

function copyDailyAyah() {
  if (!State.dailyAyah) return;
  const { sura, verse } = State.dailyAyah;
  const lang = State.activeLang;
  const text = `${verse.ar}\n\n${getFieldByLang(verse, 'tr', lang)}\n[${getFieldByLang(sura, 'name', lang)} ${sura.sura_index}:${verse.aya}]`;
  navigator.clipboard.writeText(text).then(() => showToast(t('toastCopied')));
}

function openDailyShareCard() {
  if (!State.dailyAyah) return;
  const { sura, verse } = State.dailyAyah;
  openShareCardModal(sura.sura_index, verse.aya, getFieldByLang(sura, 'name', State.activeLang), verse.ar, getFieldByLang(verse, 'tr', State.activeLang));
}

// ========================================================
// Continuous Flow Ruled Mushaf + Hifz Mode (All 4 Layouts)
// ========================================================
function getMushafPageProp(layout) {
  if (layout === '16line') return 'page_16line';
  if (layout === 'madinah') return 'page_madinah';
  return 'page_15line';
}

async function openMushafPage(layout = State.settings.mushafLayout || '15line', page = State.settings.mushafPage || 2) {
  State.activePaneView = 'mushaf';
  State.viewMode = 'mushaf';
  State.settings.mushafLayout = layout;
  State.settings.mushafPage = Math.max(1, parseInt(page, 10) || 1);
  localStorage.setItem('ki_mushaf_layout', layout);
  localStorage.setItem('ki_mushaf_page', State.settings.mushafPage);

  if (window.innerWidth < 1024) {
    document.body.classList.add('mobile-reader-active');
    const btnBack = document.getElementById('btnMobileBack');
    if (btnBack) btnBack.style.display = 'flex';
  }
  const btnM = document.getElementById('btnMushaf');
  if (btnM) btnM.classList.add('active');

  if (layout === 'flowing') {
    const sIdx = State.currentSurah ? State.currentSurah.sura.sura_index : LastReadManager.load().suraIndex;
    await loadSurah(sIdx, () => renderContinuousMushafFlow(sIdx));
    return;
  }

  const pagesMeta = State.mushafPages && State.mushafPages.layouts && State.mushafPages.layouts[layout];
  if (!pagesMeta) return;
  const maxPage = pagesMeta.maxPage || 611;
  const safePage = Math.min(Math.max(1, State.settings.mushafPage), maxPage);
  const surahIds = pagesMeta.pages[String(safePage)] || pagesMeta.pages[String(layout === 'madinah' ? 1 : 2)] || [1];

  const surahObjs = await Promise.all(surahIds.map((id) => fetchSurahCached(id)));
  const prop = getMushafPageProp(layout);
  const pageVerses = [];
  surahObjs.forEach((sObj) => {
    (sObj.verses || []).forEach((v) => {
      if ((v[prop] || 1) === safePage) {
        pageVerses.push({ sura: sObj.sura, verse: v });
      }
    });
  });

  if (pageVerses.length === 0) {
    const firstValidPage = parseInt(Object.keys(pagesMeta.pages).sort((a, b) => Number(a) - Number(b))[0] || '2', 10);
    if (safePage !== firstValidPage) {
      await openMushafPage(layout, firstValidPage);
      return;
    }
  }

  const firstItem = pageVerses[0];
  if (firstItem) {
    State.currentSurah = surahObjs[0];
    LastReadManager.saveMushaf(layout, safePage, firstItem.sura.sura_index, firstItem.verse.aya);
  }
  renderMushafPageHtml(layout, safePage, maxPage, pageVerses);
}

async function renderContinuousMushafFlow(suraIndex) {
  const sObj = await fetchSurahCached(suraIndex);
  State.currentSurah = sObj;
  State.viewMode = 'mushaf';
  LastReadManager.saveMushaf('flowing', 1, suraIndex, 1);
  const items = (sObj.verses || []).map((v) => ({ sura: sObj.sura, verse: v }));
  renderMushafPageHtml('flowing', suraIndex, 114, items);
}

async function switchMushafLayoutKeepingPlace(newLayout) {
  const curSura = State.currentSurah ? State.currentSurah.sura.sura_index : 1;
  const curAya = LastReadManager.load().ayaIndex || 1;
  if (newLayout === 'flowing') {
    await openMushafPage('flowing', curSura);
    return;
  }
  const sObj = await fetchSurahCached(curSura);
  const verse = (sObj.verses || []).find((v) => v.aya === curAya) || sObj.verses[0];
  const targetPage = verse ? verse[getMushafPageProp(newLayout)] : 2;
  await openMushafPage(newLayout, targetPage);
}

function renderMushafPageHtml(layout, pageNum, maxNum, items) {
  const container = document.getElementById('readerContent');
  if (!container) return;
  const lang = State.activeLang;
  const paper = State.settings.mushafPaper || 'cream';
  const hifz = Boolean(State.settings.hifzMode);

  let lastSura = -1;
  let rukuCount = 0;
  const flowSegments = items.map(({ sura, verse }) => {
    let prefix = '';
    if (sura.sura_index !== lastSura) {
      lastSura = sura.sura_index;
      if (verse.aya === 1 || layout === 'flowing') {
        const sTitle = getFieldByLang(sura, 'name', lang);
        const bism = (sura.sura_index !== 9 && sura.sura_index !== 1)
          ? '<div style="font-size:0.95em; margin-top:4px;">بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِیْمِ</div>'
          : '';
        prefix += `<div class="mushaf-surah-divider"><strong>${escapeHtml(sura.name_ar)}</strong> — <span style="font-size:13px; font-family:var(--font-bengali);">${escapeHtml(sTitle)}</span>${bism}</div>`;
      }
    }
    const revealed = State.revealedHifzSet.has(`${sura.sura_index}:${verse.aya}`);
    const maskCls = (hifz && !revealed) ? 'hifz-masked' : '';
    const arHtml = applyTajweed(verse.ar);
    const sajdahMark = (verse.is_sajdah || verse.is_sajda_hanafi) ? ' <span title="Sajdah" style="color:#E91E63;">۩</span>' : '';
    const rukuMark = verse.ruku_ayat_no > 0 ? `<span class="mushaf-ruku-marker">﴿ع${toLocalizedNum(verse.ruku_surah || ++rukuCount, 'ur')}﴾</span>` : '';
    const endMarker = `<span class="mushaf-aya-marker" onclick="event.stopPropagation(); handleMushafVerseAction(${sura.sura_index}, ${verse.aya})">﴿${toLocalizedNum(verse.aya, 'ur')}﴾</span>${sajdahMark}${rukuMark}`;
    return `${prefix}<span class="mushaf-aya-span ${maskCls}" onclick="handleMushafSpanClick(${sura.sura_index}, ${verse.aya})">${arHtml}</span> ${endMarker} `;
  }).join('');

  const pageLabel = layout === 'flowing'
    ? `${escapeHtml(t('tabSurah').replace(/\s*\(.*?\)/, ''))} ${toLocalizedNum(pageNum, lang)} / ${toLocalizedNum(114, lang)}`
    : `${escapeHtml(t('pageLabel'))} ${toLocalizedNum(pageNum, lang)} / ${toLocalizedNum(maxNum, lang)}`;
  const juzNo = items[0] ? items[0].verse.juz_number : 1;

  container.innerHTML = `
    <div class="mushaf-toolbar">
      <div class="mushaf-toolbar-group">
        ${['15line', '16line', 'madinah', 'flowing'].map((l) => `
          <button class="filter-chip ${layout === l ? 'active' : ''}" onclick="switchMushafLayoutKeepingPlace('${l}')">${escapeHtml(t(`layout_${l}`))}</button>
        `).join('')}
      </div>
      <div class="mushaf-toolbar-group">
        ${['cream', 'sepia', 'dark'].map((p) => `
          <button class="filter-chip ${paper === p ? 'active' : ''}" onclick="setMushafPaper('${p}')">${escapeHtml(t(`paper_${p}`))}</button>
        `).join('')}
        <button class="filter-chip ${hifz ? 'active' : ''}" onclick="toggleHifzMode()">👁️ ${escapeHtml(t('hifzModeLabel'))}</button>
        <button class="filter-chip ${State.tajweedEnabled ? 'active' : ''}" onclick="toggleTajweed()">🎨 ${escapeHtml(t('tajweed'))}</button>
        <button class="surah-action-pill" onclick="toggleMushafMode()">📖 ${escapeHtml(t('readerModeLabel'))}</button>
      </div>
    </div>

    <div class="mushaf-page-frame paper-${paper}">
      <div class="mushaf-page-meta">
        <span>${pageLabel}</span>
        <span>${escapeHtml(t('tabPara').replace(/\s*\(.*?\)/, ''))} ${toLocalizedNum(juzNo, lang)}</span>
      </div>
      <div class="mushaf-flow-text">${flowSegments}</div>
      <div class="mushaf-pager">
        <button class="ayat-btn" ${pageNum <= 1 ? 'disabled' : ''} onclick="openMushafPage('${layout}', ${pageNum - 1})">◀ ${escapeHtml(t('prevLabel'))}</button>
        <span style="font-size:12px; color:var(--primary-gold); font-weight:700;">${pageLabel}</span>
        <button class="ayat-btn" ${pageNum >= maxNum ? 'disabled' : ''} onclick="openMushafPage('${layout}', ${pageNum + 1})">${escapeHtml(t('nextLabel'))} ▶</button>
      </div>
    </div>
  `;
}

function handleMushafSpanClick(suraIndex, ayaIndex) {
  const key = `${suraIndex}:${ayaIndex}`;
  if (State.settings.hifzMode) {
    if (State.revealedHifzSet.has(key)) State.revealedHifzSet.delete(key);
    else State.revealedHifzSet.add(key);
    openMushafPage(State.settings.mushafLayout, State.settings.mushafPage);
  } else {
    handleMushafVerseAction(suraIndex, ayaIndex);
  }
}

function handleMushafVerseAction(suraIndex, ayaIndex) {
  LastReadManager.saveMushaf(State.settings.mushafLayout, State.settings.mushafPage, suraIndex, ayaIndex);
  playSingleAya(suraIndex, ayaIndex);
}

function setMushafPaper(paper) {
  State.settings.mushafPaper = paper;
  localStorage.setItem('ki_mushaf_paper', paper);
  const sel = document.getElementById('selMushafPaper');
  if (sel) sel.value = paper;
  openMushafPage(State.settings.mushafLayout, State.settings.mushafPage);
}

function toggleHifzMode() {
  State.settings.hifzMode = !State.settings.hifzMode;
  State.revealedHifzSet.clear();
  localStorage.setItem('ki_hifz_mode', State.settings.hifzMode);
  const chk = document.getElementById('chkHifzMode');
  if (chk) chk.checked = State.settings.hifzMode;
  if (State.viewMode === 'mushaf') openMushafPage(State.settings.mushafLayout, State.settings.mushafPage);
}

// ========================================================
// Khatam-ul-Quran Tracker & Dua View
// ========================================================
function renderKhatamAndDuaView() {
  State.activePaneView = 'khatam';
  const container = document.getElementById('readerContent');
  if (!container) return;
  const lang = State.activeLang;
  const st = KhatamTracker.load();
  const doneSet = new Set(st.completedJuz);
  const pct = Math.round((doneSet.size / 30) * 100);
  const duaArticle = (State.about || []).find((a) => a.category === 'guideline_dua');

  container.innerHTML = `
    <div class="home-dashboard">
      <div class="ayat-card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <div>
            <h2 style="color:var(--primary-gold); font-size:20px;">🕌 ${escapeHtml(t('khatamTitle'))}</h2>
            <div style="font-size:13px; color:var(--text-muted);">${toLocalizedNum(doneSet.size, lang)} / ${toLocalizedNum(30, lang)} (${toLocalizedNum(pct, lang)}%) • 🔥 ${escapeHtml(t('streakLabel'))}: ${toLocalizedNum(st.streakDays || 0, lang)}</div>
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <label style="font-size:12px; color:var(--text-muted);">${escapeHtml(t('dailyTargetLabel'))}:</label>
            <select onchange="KhatamTracker.setDailyTarget(this.value); renderKhatamAndDuaView();" class="sidebar-search-input" style="width:82px; padding:4px 8px;">
              ${[1, 2, 3, 5, 10].map((v) => `<option value="${v}" ${st.dailyTargetJuz === v ? 'selected' : ''}>${toLocalizedNum(v, lang)}</option>`).join('')}
            </select>
            <button class="ayat-btn" onclick="KhatamTracker.reset(); renderKhatamAndDuaView();">${escapeHtml(t('resetLabel'))}</button>
          </div>
        </div>
        <div class="progress-track" style="margin:12px 0;"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="juz-grid">
          ${Array.from({ length: 30 }, (_, idx) => idx + 1).map((juzNo) => `
            <div class="juz-tile ${doneSet.has(juzNo) ? 'completed' : ''}" onclick="KhatamTracker.toggleJuz(${juzNo}); renderKhatamAndDuaView();">
              <div style="font-weight:700; font-size:14px;">${doneSet.has(juzNo) ? '✓ ' : ''}${escapeHtml(t('paraWord'))} ${toLocalizedNum(juzNo, lang)}</div>
            </div>
          `).join('')}
        </div>
      </div>

      ${duaArticle ? `
        <div class="ayat-card">
          <h3 style="color:var(--primary-gold); margin-bottom:8px;">${escapeHtml(getFieldByLang(duaArticle, 'title', lang))}</h3>
          <div style="white-space:pre-line; line-height:1.85; font-size:14.5px;">${escapeHtml(getFieldByLang(duaArticle, 'content', lang))}</div>
        </div>
      ` : ''}
    </div>
  `;
}

// ========================================================
// Bookmarks, Personal Notes & JSON Backup View
// ========================================================
let ActiveBookmarkFilter = 'ALL';

function renderBookmarksAndNotesView() {
  State.activePaneView = 'bookmarks';
  const container = document.getElementById('readerContent');
  if (!container) return;
  const lang = State.activeLang;
  const all = BookmarkManager.loadAll();
  const filtered = ActiveBookmarkFilter === 'ALL'
    ? all
    : (ActiveBookmarkFilter === 'NOTES' ? all.filter((b) => b.note.trim()) : all.filter((b) => b.folder === ActiveBookmarkFilter));

  container.innerHTML = `
    <div class="home-dashboard">
      <div class="ayat-card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
          <div>
            <h2 style="color:var(--primary-gold); font-size:20px;">🔖 ${escapeHtml(t('bookmarksNotesTitle'))}</h2>
            <div style="font-size:12.5px; color:var(--text-muted);">${toLocalizedNum(all.length, lang)} ${escapeHtml(t('savedLabel'))}</div>
          </div>
          <div style="display:flex; gap:8px;">
            <button class="ayat-btn" onclick="exportBookmarksJsonDownload()">⬇️ Export JSON</button>
            <label class="surah-action-pill active" style="cursor:pointer;">
              ⬆️ Import JSON
              <input type="file" accept=".json,application/json" style="display:none;" onchange="handleBookmarkImportFile(this)">
            </label>
          </div>
        </div>

        <div class="chip-row">
          ${['ALL', 'NOTES', 'General', 'Favorites', 'Memorize'].map((f) => `
            <button class="filter-chip ${ActiveBookmarkFilter === f ? 'active' : ''}" onclick="ActiveBookmarkFilter='${f}'; renderBookmarksAndNotesView();">${escapeHtml(f)}</button>
          `).join('')}
        </div>

        ${filtered.length === 0 ? `<p style="color:var(--text-muted); padding:20px 0;">${escapeHtml(t('noBookmarksMsg'))}</p>` : filtered.map((b) => `
          <div class="ayat-card" style="margin-bottom:10px; padding:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
              <div>
                <span class="ayat-badge">${toLocalizedNum(b.suraIndex, lang)}:${toLocalizedNum(b.ayaIndex, lang)}</span>
                <strong style="margin-left:8px;">${escapeHtml(b.surahName)}</strong>
                <span class="filter-chip" style="margin-left:6px; padding:2px 8px;">${escapeHtml(b.folder)}</span>
              </div>
              <div class="ayat-actions">
                <button class="ayat-btn" onclick="loadSurah(${b.suraIndex}, null, ${b.ayaIndex})">${escapeHtml(t('readInSurah'))}</button>
                <button class="ayat-btn" onclick="openBookmarkNoteModal(${b.suraIndex}, ${b.ayaIndex}, '${escapeHtml(b.surahName).replace(/'/g, '')}')">✏️ ${escapeHtml(t('noteLabel'))}</button>
                <button class="ayat-btn" style="color:#E91E63;" onclick="BookmarkManager.remove(${b.suraIndex}, ${b.ayaIndex}); renderBookmarksAndNotesView();">🗑️</button>
              </div>
            </div>
            ${b.note ? `<div style="margin-top:8px; padding:8px 10px; border-left:3px solid var(--primary-gold); background:var(--translit-bg); font-size:13px; white-space:pre-line;">${escapeHtml(b.note)}</div>` : ''}
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function exportBookmarksJsonDownload() {
  const data = JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), bookmarks: BookmarkManager.loadAll() }, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'kanzuliman_bookmarks_backup.json';
  a.click();
  URL.revokeObjectURL(a.href);
  showToast(t('toastCopied'));
}

function handleBookmarkImportFile(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const count = BookmarkManager.importJson(reader.result);
      showToast(`${count} imported`);
      renderBookmarksAndNotesView();
    } catch (e) {
      showToast('Invalid JSON backup file');
    }
  };
  reader.readAsText(file, 'utf-8');
}

// Note Modal
let NoteTarget = null;
function openBookmarkNoteModal(suraIndex, ayaIndex, surahName) {
  const existing = BookmarkManager.find(suraIndex, ayaIndex);
  NoteTarget = { suraIndex, ayaIndex, surahName, folder: existing ? existing.folder : 'General' };
  document.getElementById('noteModalVerseLabel').textContent = `${surahName} (${suraIndex}:${ayaIndex})`;
  document.getElementById('noteTextarea').value = existing ? existing.note : '';
  document.querySelectorAll('#noteFolderChips .filter-chip').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.folder === NoteTarget.folder);
    btn.onclick = () => {
      NoteTarget.folder = btn.dataset.folder;
      document.querySelectorAll('#noteFolderChips .filter-chip').forEach((b) => b.classList.toggle('active', b === btn));
    };
  });
  document.getElementById('modalBookmarkNote').classList.add('open');
}

function closeBookmarkNoteModal() {
  document.getElementById('modalBookmarkNote').classList.remove('open');
}

function syncVerseBookmarkStar(suraIndex, ayaIndex, saved) {
  if (!State.currentSurah || State.currentSurah.sura.sura_index !== suraIndex) return;
  const btn = document.querySelector(`#ayat-${ayaIndex} button[onclick*="openBookmarkNoteModal"]`);
  if (!btn) return;
  btn.classList.toggle('active', saved);
  btn.innerHTML = `${saved ? '★' : '☆'} ${escapeHtml(t('noteLabel'))}`;
}

function saveCurrentBookmarkNote() {
  if (!NoteTarget) return;
  BookmarkManager.upsert({
    ...NoteTarget,
    note: document.getElementById('noteTextarea').value
  });
  syncVerseBookmarkStar(NoteTarget.suraIndex, NoteTarget.ayaIndex, true);
  closeBookmarkNoteModal();
  showToast(t('noteSavedMsg'));
  if (State.activePaneView === 'bookmarks') renderBookmarksAndNotesView();
  if (typeof renderSidebarBookmarks === 'function') renderSidebarBookmarks();
}

function deleteCurrentBookmarkNote() {
  if (!NoteTarget) return;
  BookmarkManager.remove(NoteTarget.suraIndex, NoteTarget.ayaIndex);
  syncVerseBookmarkStar(NoteTarget.suraIndex, NoteTarget.ayaIndex, false);
  closeBookmarkNoteModal();
  if (State.activePaneView === 'bookmarks') renderBookmarksAndNotesView();
  if (typeof renderSidebarBookmarks === 'function') renderSidebarBookmarks();
}

// ========================================================
// PNG Share Card Modal (HTML5 Canvas — 3 Luxury Themes)
// ========================================================
let ShareCardState = null;

function openShareCardModal(suraIndex, ayaIndex, surahName, arabicText, translationText) {
  ShareCardState = { suraIndex, ayaIndex, surahName, arabicText, translationText, theme: 'royal' };
  document.querySelectorAll('#shareThemeChips .filter-chip').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cardTheme === 'royal');
    btn.onclick = () => {
      ShareCardState.theme = btn.dataset.cardTheme;
      document.querySelectorAll('#shareThemeChips .filter-chip').forEach((b) => b.classList.toggle('active', b === btn));
      drawShareCardCanvas();
    };
  });
  drawShareCardCanvas();
  document.getElementById('modalShareCard').classList.add('open');
}

function closeShareCardModal() {
  document.getElementById('modalShareCard').classList.remove('open');
}

function wrapCanvasText(ctx, text, maxWidth, rtl = false) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  words.forEach((word) => {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  });
  if (line) lines.push(line);
  return lines.slice(0, rtl ? 7 : 6);
}

function drawShareCardCanvas() {
  if (!ShareCardState) return;
  const canvas = document.getElementById('shareCardCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const themes = {
    royal: { bg: '#FBF7EE', text: '#241B12', accent: '#B5892E', sub: '#6A5B47' },
    emerald: { bg: '#0E241E', text: '#F5EFE2', accent: '#E3B842', sub: '#AFC5BC' },
    sepia: { bg: '#F2E5CF', text: '#2C2218', accent: '#966107', sub: '#685845' }
  };
  const pal = themes[ShareCardState.theme] || themes.royal;

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(28, 28, W - 56, H - 56);
  ctx.lineWidth = 2;
  ctx.strokeRect(46, 46, W - 92, H - 92);

  // Header
  ctx.fillStyle = pal.accent;
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px Georgia, sans-serif';
  ctx.fillText(`${ShareCardState.surahName} (${ShareCardState.suraIndex}:${ShareCardState.ayaIndex})`, W / 2, 122);

  // Arabic Ayah
  ctx.fillStyle = pal.text;
  ctx.direction = 'rtl';
  ctx.font = '50px AlQalamQuran, SaleemQuran, serif';
  const arLines = wrapCanvasText(ctx, ShareCardState.arabicText, W - 160, true);
  let y = 240;
  arLines.forEach((ln) => {
    ctx.fillText(ln, W / 2, y);
    y += 72;
  });

  // Translation
  ctx.direction = State.activeLang === 'ur' ? 'rtl' : 'ltr';
  ctx.fillStyle = pal.sub;
  ctx.font = '29px KonaBengali, Georgia, sans-serif';
  const trLines = wrapCanvasText(ctx, ShareCardState.translationText, W - 160, false);
  y += 38;
  trLines.forEach((ln) => {
    ctx.fillText(ln, W / 2, y);
    y += 44;
  });

  // Footer Watermark
  ctx.direction = 'ltr';
  ctx.fillStyle = pal.accent;
  ctx.font = 'bold 24px Georgia, sans-serif';
  ctx.fillText('Kanzul Iman Quran & Khazain-ul-Irfan  •  quran.abswer.com', W / 2, H - 78);
}

function downloadShareCardPng() {
  if (!ShareCardState) return;
  const canvas = document.getElementById('shareCardCanvas');
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `KanzulIman_${ShareCardState.suraIndex}_${ShareCardState.ayaIndex}_${ShareCardState.theme}.png`;
  a.click();
  showToast(t('toastCopied'));
}

function copyShareCardText() {
  if (!ShareCardState) return;
  const txt = `${ShareCardState.arabicText}\n\n${ShareCardState.translationText}\n[${ShareCardState.surahName} ${ShareCardState.suraIndex}:${ShareCardState.ayaIndex}]`;
  navigator.clipboard.writeText(txt).then(() => showToast(t('toastCopied')));
}

// ========================================================
// Guides Views: Sajdah+Hanafi, Waqf/Tajweed, Online 14, Articles
// ========================================================
function renderGuidesView(section = 'sajdah') {
  State.activePaneView = `guide_${section}`;
  const container = document.getElementById('readerContent');
  if (!container) return;
  const lang = State.activeLang;
  const about = State.about || [];

  const navTabs = `
    <div class="chip-row" style="margin-bottom:14px;">
      <button class="filter-chip ${section === 'sajdah' ? 'active' : ''}" onclick="renderGuidesView('sajdah')">${escapeHtml(t('tabSajdah').replace(/\s*\(.*?\)/, ''))}</button>
      <button class="filter-chip ${section === 'tajweed' ? 'active' : ''}" onclick="renderGuidesView('tajweed')">${escapeHtml(t('waqfTajweedTitle'))}</button>
      <button class="filter-chip ${section === 'online' ? 'active' : ''}" onclick="renderGuidesView('online')">${escapeHtml(t('onlineTafsirsTitle'))}</button>
      <button class="filter-chip ${section === 'articles' ? 'active' : ''}" onclick="renderGuidesView('articles')">${escapeHtml(t('researchArticlesTitle'))}</button>
    </div>
  `;

  if (section === 'online') {
    const list = State.onlineTafsirs || [];
    container.innerHTML = `<div class="home-dashboard">${navTabs}
      <div class="ayat-card" style="border-color:var(--primary-gold); background:var(--gold-tint);">
        <strong style="color:var(--primary-gold);">📚 ${escapeHtml(t('onlineTafsirsTitle'))} (${toLocalizedNum(list.length, lang)})</strong>
        <p style="font-size:12.5px; color:var(--text-muted); margin-top:4px;">${escapeHtml(t('onlineTafsirCorsNote'))}</p>
      </div>
      ${list.map((o) => `
        <div class="ayat-card" style="padding:14px;">
          <div style="display:flex; justify-content:space-between; gap:10px; align-items:center; flex-wrap:wrap;">
            <div>
              <strong style="color:var(--primary-gold); font-size:15px;">${escapeHtml(getFieldByLang(o, 'name', lang))}</strong>
              <div style="font-size:12.5px; color:var(--text-muted); margin-top:2px;">${escapeHtml(getFieldByLang(o, 'author', lang))} • ${escapeHtml(getFieldByLang(o, 'language', lang))} • ${o.file_size_mb} MB</div>
            </div>
            <a href="${escapeHtml(o.url_db)}" target="_blank" rel="noopener" class="surah-action-pill active" style="text-decoration:none;">⬇️ .DB</a>
          </div>
        </div>
      `).join('')}
    </div>`;
    return;
  }

  if (section === 'sajdah') {
    const hanafiRules = about.find((a) => a.category === 'guideline_sajdah' && a.id === 35);
    const sajdahs = State.sajdahs || [];
    container.innerHTML = `<div class="home-dashboard">${navTabs}
      ${hanafiRules ? `
        <div class="ayat-card" style="border-color:var(--primary-gold); background:var(--gold-tint);">
          <h3 style="color:var(--primary-gold); margin-bottom:6px;">${escapeHtml(getFieldByLang(hanafiRules, 'title', lang))}</h3>
          <div style="white-space:pre-line; line-height:1.75; font-size:13.5px;">${escapeHtml(getFieldByLang(hanafiRules, 'content', lang))}</div>
        </div>
      ` : ''}
      ${sajdahs.map((s) => `
        <div class="ayat-card" style="cursor:pointer;" onclick="loadSurah(${s.sura_index}, null, ${s.aya_index || s.aya_no || 1})">
          <div style="display:flex; justify-content:space-between; margin-bottom:6px;">
            <span class="ayat-badge" style="background:#E91E63; color:#fff; border:none;">#${toLocalizedNum(s.sajdah_no, lang)} • ${escapeHtml(getFieldByLang(s, 'hukm', lang))}</span>
            <span style="font-size:12px; color:var(--text-muted);">${toLocalizedNum(s.sura_index, lang)}:${toLocalizedNum(s.aya_index || s.aya_no, lang)}</span>
          </div>
          <div style="font-weight:700; color:var(--primary-gold); margin-bottom:6px;">${escapeHtml(getFieldByLang(s, 'sura_name', lang))}</div>
          <div class="daily-ayah-ar" style="font-size:22px;">${escapeHtml(s.ar || '')}</div>
          <div style="font-size:13.5px; line-height:1.65;">${escapeHtml(getFieldByLang(s, 'tr', lang) || getFieldByLang(s, 'verse_context', lang))}</div>
        </div>
      `).join('')}
    </div>`;
    return;
  }

  const targetCats = section === 'tajweed'
    ? new Set(['guideline_waqf', 'guideline_tajweed', 'guideline_adab'])
    : new Set(['translator', 'mufassir', 'publisher', 'editor']);
  const filtered = about.filter((a) => targetCats.has(a.category));
  container.innerHTML = `<div class="home-dashboard">${navTabs}
    ${filtered.map((a) => {
      const meth = getFieldByLang(a, 'methodology', lang);
      return `
        <div class="ayat-card">
          <h3 style="color:var(--primary-gold); margin-bottom:4px;">${escapeHtml(getFieldByLang(a, 'title', lang))}</h3>
          <div style="font-size:12px; color:var(--text-muted); margin-bottom:10px;">${escapeHtml(getFieldByLang(a, 'author', lang))}</div>
          <div style="white-space:pre-line; line-height:1.8; font-size:13.5px;">${escapeHtml(getFieldByLang(a, 'content', lang))}</div>
          ${meth ? `<div style="margin-top:10px; padding:10px; background:var(--translit-bg); border-left:3px solid var(--primary-gold); font-size:12.5px; white-space:pre-line;">${escapeHtml(meth)}</div>` : ''}
          ${a.references_list ? `<div style="margin-top:8px; font-size:11.5px; color:var(--text-muted);">📚 ${escapeHtml(a.references_list)}</div>` : ''}
        </div>
      `;
    }).join('')}
  </div>`;
}

// ========================================================
// Quranic Lexicon: Toggle Raw English Details & Verse Match
// ========================================================
async function findRootMatchingVerses(rootId) {
  const root = (State.roots || []).find((r) => r.id === rootId);
  if (!root) return;
  let derivatives = [];
  try { derivatives = JSON.parse(root.derivatives_ar || '[]'); } catch (e) {}
  const normalizedTargets = new Set(derivatives.map((d) => normalizeArabicForSearch(d)).filter(Boolean));
  if (normalizedTargets.size === 0) return;

  showToast(t('searchingVersesMsg'));
  const index = await fetchSearchIndex();
  const matches = [];
  const langCol = State.activeLang === 'ur' ? 4 : (State.activeLang === 'en' ? 5 : (State.activeLang === 'hi' ? 6 : 3));
  for (let i = 0; i < index.length && matches.length < 40; i++) {
    const row = index[i];
    const arWords = normalizeArabicForSearch(row[2]).split(/\s+/);
    if (arWords.some((w) => normalizedTargets.has(w))) {
      matches.push({ s: row[0], a: row[1], ar: row[2], tr: row[langCol] || row[3] });
    }
  }

  const container = document.getElementById('rootModalBody');
  if (!container) return;
  const html = matches.length === 0
    ? `<div style="padding:10px; color:var(--text-muted); font-size:12.5px;">${escapeHtml(t('noRootMatchMsg'))}</div>`
    : `<div style="margin-top:10px; max-height:220px; overflow-y:auto;">${matches.map((m) => `
        <div class="search-item" onclick="loadSurah(${m.s}, null, ${m.a}); closeRootModal();" style="padding:8px;">
          <div style="font-size:12.5px;"><strong style="color:var(--primary-gold);">${toLocalizedNum(m.s, State.activeLang)}:${toLocalizedNum(m.a, State.activeLang)}</strong> — ${escapeHtml(String(m.tr).slice(0, 120))}</div>
        </div>
      `).join('')}</div>`;
  const targetDiv = document.getElementById('rootMatchesContainer');
  if (targetDiv) targetDiv.innerHTML = html;
}
