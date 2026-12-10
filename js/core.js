const APP_VERSION = '3.2';
const SUPABASE_URL = 'https://tdwkboeyrkhukinezhsi.supabase.co';
const SUPABASE_KEY = 'sb_publishable_zCtZaX_knHV22RAF_ZRz7A_nBCM3bkA';

let sb = null;
let currentUser = null;
let character = null;
let serverState = {
  keg_progress: 0,
  keg_goal: 80,
  keg_buff_until: null,
  latest_version: APP_VERSION,
  min_version: APP_VERSION
};

let authMode = 'login';
let selectedClass = 'Harcos';
let questInterval = null;
let arenaInterval = null;
let kegInterval = null;
let combatInterval = null;
let currentCombatData = null;

// Verziófigyelő változók
let initialDeployTag = null;
let lastVersionCheckAt = 0;

const CLASS_ICONS = { 'Harcos': '⚔️', 'Mágus': '🔮', 'Assassin': '🗡️' };
const PRIMARY_STAT = { 'Harcos': 'strength', 'Mágus': 'intelligence', 'Assassin': 'dexterity' };
const STAT_LABELS = [
  { key: 'strength', name: 'Erő', short: 'Erő', desc: 'Harcos fő sebzése • Védelem Harcos ellen (max 25%)' },
  { key: 'dexterity', name: 'Ügyesség', short: 'Ügy', desc: 'Assassin fő sebzése • Védelem Assassin ellen (max 25%)' },
  { key: 'intelligence', name: 'Intelligencia', short: 'Int', desc: 'Mágus fő sebzése • Védelem Mágus ellen (max 25%)' },
  { key: 'constitution', name: 'Kitartás', short: 'Kit', desc: 'Max Életerő (HP) – szinttel és kaszttal skálázódik' },
  { key: 'luck', name: 'Szerencse', short: 'Sz.', desc: 'Kritikus esély (max 50%) – magasabb szinten több kell' }
];

const GEAR_SLOTS = [
  { key: 'weapon', name: 'Fegyver', icon: '⚔️' },
  { key: 'helmet', name: 'Sisak', icon: '🪖' },
  { key: 'chest', name: 'Mellvért', icon: '🛡️' },
  { key: 'legs', name: 'Nadrág', icon: '👖' },
  { key: 'boots', name: 'Cipő', icon: '🥾' }
];

const RARITY_LABELS = {
  common: 'Közönséges',
  rare: 'Ritka',
  epic: 'Epikus'
};

const QUALITY_THRESHOLDS = [
  { min: 175, pct: 3 },
  { min: 275, pct: 7 },
  { min: 360, pct: 12 },
  { min: 435, pct: 18 }
];

function calcQualityBonusPct(totalQuality) {
  let pct = 0;
  for (const t of QUALITY_THRESHOLDS) {
    if (totalQuality >= t.min) pct = t.pct;
  }
  return pct;
}

function calcHeroCombatStats(c) {
  const eq = (c && c.equipment && typeof c.equipment === 'object') ? c.equipment : {};
  const gearBonus = { strength: 0, dexterity: 0, intelligence: 0, constitution: 0, luck: 0 };
  let bonusDmg = 0;
  let bonusHp = 0;
  let totalQuality = 0;

  GEAR_SLOTS.forEach(s => {
    const item = eq[s.key];
    if (!item || typeof item !== 'object') return;
    totalQuality += Number(item.quality || 0);
    bonusDmg += Number(item.bonus_dmg || 0);
    bonusHp += Number(item.bonus_hp || 0);
    const st = item.stats || {};
    Object.keys(gearBonus).forEach(k => {
      gearBonus[k] += Number(st[k] || 0);
    });
  });

  const qualityBonusPct = calcQualityBonusPct(totalQuality);
  const qMult = 1 + (qualityBonusPct / 100);

  const eff = {
    strength: Number(c.strength || 0) + gearBonus.strength,
    dexterity: Number(c.dexterity || 0) + gearBonus.dexterity,
    intelligence: Number(c.intelligence || 0) + gearBonus.intelligence,
    constitution: Number(c.constitution || 0) + gearBonus.constitution,
    luck: Number(c.luck || 0) + gearBonus.luck
  };

  const pKey = PRIMARY_STAT[c.class] || 'strength';
  const hpMult = c.class === 'Harcos' ? 5.0 : c.class === 'Assassin' ? 4.0 : 3.3;
  const dmgMult = c.class === 'Harcos' ? 0.55 : c.class === 'Assassin' ? 0.60 : 0.80;

  const baseHp = Math.floor(eff.constitution * hpMult * (c.level + 1));
  const maxHp = Math.max(1, Math.floor((baseHp + bonusHp) * qMult));

  const baseDmg = Math.max(1, Math.floor(eff[pKey] * dmgMult * (c.level + 1)));
  const dmg = Math.max(1, Math.floor((baseDmg + bonusDmg) * qMult));

  const critPct = Math.min(50, (eff.luck * 10) / (c.level + 8));

  return {
    gearBonus,
    eff,
    bonusDmg,
    bonusHp,
    totalQuality,
    qualityBonusPct,
    maxHp,
    dmg,
    critPct
  };
}

function compareVersions(a, b) {
  const pa = String(a || '0').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '0').split('.').map(n => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function evaluateServerVersion(state) {
  if (!state) return;
  if (state.min_version && compareVersions(APP_VERSION, state.min_version) < 0) {
    document.getElementById('force-update-modal').classList.remove('hidden');
    document.getElementById('update-banner').classList.add('hidden');
  } else if (state.latest_version && compareVersions(APP_VERSION, state.latest_version) < 0) {
    document.getElementById('update-banner').classList.remove('hidden');
  }
}

async function checkDeployAndVersion(force = false) {
  const now = Date.now();
  if (!force && (now - lastVersionCheckAt) < 15000) return;
  lastVersionCheckAt = now;

  try {
    const res = await fetch('/?vcheck=' + now, { method: 'HEAD', cache: 'no-store' });
    const tag = res.headers.get('etag') || res.headers.get('last-modified');
    if (tag) {
      if (!initialDeployTag) {
        initialDeployTag = tag;
      } else if (tag !== initialDeployTag) {
        document.getElementById('update-banner').classList.remove('hidden');
      }
    }
  } catch (_) {}

  if (sb) {
    try {
      const { data } = await sb.from('server_state').select('*').eq('id', 1).maybeSingle();
      if (data) {
        serverState = data;
        evaluateServerVersion(data);
        if (character && typeof renderKeg === 'function') renderKeg();
      }
    } catch (_) {}
  }

  if (sb && currentUser && document.visibilityState === 'visible') {
    try {
      await sb.rpc('ping_online');
    } catch (_) {}
  }
}

function applyUpdate() {
  window.location.replace(window.location.pathname + '?v=' + Date.now());
}

function formatNum(n) {
  return Number(n || 0).toLocaleString('hu-HU');
}

function calcStatCost(val) {
  return Math.min(10000000, (val * 2) + Math.floor((val * val * val) / 100));
}

function calcXpNeeded(level) {
  return Math.floor(100 * Math.pow(Math.max(1, level), 1.5));
}

function isKegPartyActive() {
  return serverState && serverState.keg_buff_until && new Date(serverState.keg_buff_until).getTime() > Date.now();
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));
}

function showToast(msg, type = 'success') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = type;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 5000);
}

function translateError(err) {
  const m = (err?.message || String(err)).toLowerCase();
  if (m.includes('invalid login')) return 'Hibás email cím vagy jelszó!';
  if (m.includes('already registered')) return 'Ez az email cím már regisztrálva van!';
  if (m.includes('duplicate key') && m.includes('name')) return 'Ez a karakternév már foglalt!';
  if (m.includes('password should be at least')) return 'A jelszó legyen legalább 6 karakter!';
  return err?.message || 'Ismeretlen hiba történt.';
}

function showView(name) {
  ['auth', 'create', 'game'].forEach(v => {
    document.getElementById('view-' + v).classList.toggle('hidden', v !== name);
  });
}

function setAuthMode(mode) {
  authMode = mode;
  document.getElementById('tab-login').className = mode === 'login' ? 'btn-rust' : 'btn-ghost';
  document.getElementById('tab-register').className = mode === 'register' ? 'btn-rust' : 'btn-ghost';
  document.getElementById('auth-submit').textContent = mode === 'login' ? 'Belépés a világba' : 'Fiók létrehozása';
}

async function handleAuth(e) {
  e.preventDefault();
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const btn = document.getElementById('auth-submit');
  btn.disabled = true;

  try {
    const res = authMode === 'login'
      ? await sb.auth.signInWithPassword({ email, password })
      : await sb.auth.signUp({ email, password });

    if (res.error) throw res.error;
    if (!res.data.session) {
      showToast('Ellenőrizd az email fiókodat, vagy kapcsold ki a Confirm email opciót a Supabase-ben!', 'error');
      return;
    }
    currentUser = res.data.user;
    showToast(authMode === 'login' ? 'Üdv újra!' : 'Sikeres regisztráció!');
    await loadCharacterOrCreate();
  } catch (err) {
    showToast(translateError(err), 'error');
  } finally {
    btn.disabled = false;
  }
}

async function handleLogout() {
  clearInterval(questInterval);
  clearInterval(arenaInterval);
  clearInterval(kegInterval);
  await sb.auth.signOut();
  currentUser = null;
  character = null;
  showView('auth');
}

async function loadCharacterOrCreate() {
  const { data, error } = await sb.rpc('sync_character_state');
  if (error) return showToast(translateError(error), 'error');

  if (!data) {
    showView('create');
  } else {
    character = data;
    showView('game');
    try { await sb.rpc('ping_online'); } catch (_) {}
    await refreshServerState();
    renderCharacter();
    loadArenaAndHall();
  }
}

async function refreshServerState() {
  const { data } = await sb.from('server_state').select('*').eq('id', 1).maybeSingle();
  if (data) {
    serverState = data;
    evaluateServerVersion(data);
    renderKeg();
    if (character) renderTavern();
  }
}

function switchTab(tab) {
  ['hero', 'tavern', 'shop', 'arena', 'hall'].forEach(t => {
    const el = document.getElementById('tab-' + t);
    if (el) el.classList.toggle('hidden', t !== tab);
  });
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  if (tab === 'tavern') refreshServerState();
  if (tab === 'shop' && typeof loadShop === 'function') loadShop();
  if (tab === 'arena' || tab === 'hall') loadArenaAndHall();
}

// INDÍTÁS
window.addEventListener('DOMContentLoaded', async () => {
  if (window.location.search.includes('v=')) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  document.getElementById('app-version-label').textContent = 'v' + APP_VERSION;
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  checkDeployAndVersion(true);
  setInterval(() => checkDeployAndVersion(false), 120000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkDeployAndVersion(false);
  });

  const { data: { session } } = await sb.auth.getSession();
  if (session?.user) {
    currentUser = session.user;
    await loadCharacterOrCreate();
  } else {
    showView('auth');
  }
});
