const APP_VERSION = '4.3.3';
const SUPABASE_URL = 'https://tdwkboeyrkhukinezhsi.supabase.co';
const SUPABASE_KEY = 'sb_publishable_zCtZaX_knHV22RAF_ZRz7A_nBCM3bkA';

const CLASS_ICONS = { 'Harcos': '⚔️', 'Mágus': '🔮', 'Assassin': '🗡️' };
const PRIMARY_STAT = { 'Harcos': 'strength', 'Mágus': 'intelligence', 'Assassin': 'dexterity' };

const DIVISION_META = {
  obszidian: { name: 'Obszidián', icon: '🖤', top1Icon: '👑', rule: 'Top 3 (1 050+)' },
  runa:      { name: 'Rúna',      icon: '💠', rule: 'Top 20% (1 020+)' },
  arany:     { name: 'Arany',     icon: '🥇', rule: 'Top 40% (1 000+)' },
  ezust:     { name: 'Ezüst',     icon: '🥈', rule: 'Top 65% (960+)' },
  bronz:     { name: 'Bronz',     icon: '🥉', rule: 'Top 85%' },
  vas:       { name: 'Vas',       icon: '⛓️', rule: 'Top 95%' },
  rozsda:    { name: 'Rozsda',    icon: '🪵', rule: 'Alsó 5% / Inaktív' }
};

const DIVISION_ORDER = ['obszidian', 'runa', 'arany', 'ezust', 'bronz', 'vas', 'rozsda'];

const RACE_META = {
  'Ember': {
    slug: 'human',
    icon: '🛡️',
    bonusShort: '+3% Max HP',
    bonusDesc: 'Szívós túlélő: minden harcban +3% extra maximális életerő.'
  },
  'Ork': {
    slug: 'orc',
    icon: '🪓',
    bonusShort: '+3% Sebzés',
    bonusDesc: 'Nyers erő: minden támadásod +3%-kal nagyobbat sebez.'
  },
  'Élőhalott': {
    slug: 'undead',
    icon: '💀',
    bonusShort: '3,5% Életelszívás',
    bonusDesc: 'Sötét életerő: minden bevitt találatod 3,5%-át visszagyógyulod HP-ként.'
  }
};

const GENDER_SLUGS = { 'Férfi': 'male', 'Nő': 'female' };
const CLASS_SLUGS = { 'Harcos': 'warrior', 'Mágus': 'mage', 'Assassin': 'assassin' };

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

function getPortraitUrl(race, gender, cls) {
  const r = RACE_META[race]?.slug;
  const g = GENDER_SLUGS[gender];
  const c = CLASS_SLUGS[cls];
  if (!r || !g || !c) return null;
  return `portraits/${r}_${g}_${c}.webp`;
}

function formatRacePassiveText(race) {
  const meta = RACE_META[race];
  return meta ? `${meta.icon} ${race}: ${meta.bonusShort}` : 'Még nincs kiválasztva';
}

function calcQualityBonusPct(totalQuality) {
  let pct = 0;
  for (const t of QUALITY_THRESHOLDS) {
    if (totalQuality >= t.min) pct = t.pct;
  }
  return pct;
}

function calcWorkHourlyGold(level, tier) {
  const lv = Math.max(1, Number(level || 1));
  const t = Math.max(1, Math.min(6, Number(tier || 1)));
  const dailyGold = 750 + (600 * lv) + (3 * Math.pow(lv, 3));
  const mult = 1 + ((t - 1) * 0.20);
  return Math.max(10, Math.round(dailyGold * 0.025 * mult));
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
  let maxHp = Math.max(1, Math.floor((baseHp + bonusHp) * qMult));

  const baseDmg = Math.max(1, Math.floor(eff[pKey] * dmgMult * (c.level + 1)));
  let dmg = Math.max(1, Math.floor((baseDmg + bonusDmg) * qMult));

  if (c.race === 'Ember') {
    maxHp = Math.max(1, Math.floor(maxHp * 1.03));
  } else if (c.race === 'Ork') {
    dmg = Math.max(1, Math.floor(dmg * 1.03));
  }

  const lifestealPct = c.race === 'Élőhalott' ? 3.5 : 0;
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
    critPct,
    lifestealPct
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

function formatNum(n) {
  return Number(n || 0).toLocaleString('hu-HU');
}

function calcStatCost(val) {
  return Math.min(10000000, (val * 2) + Math.floor((val * val * val) / 100));
}

function calcXpNeeded(level) {
  return Math.floor(100 * Math.pow(Math.max(1, level), 1.5));
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));
}