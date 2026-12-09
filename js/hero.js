let lastHeroCharId = null;
let lastHeroLevel = null;
let lastHeroShards = null;
let levelFxTimer = null;

function selectClass(cls) {
  selectedClass = cls;
  document.querySelectorAll('.class-card').forEach(el => {
    el.classList.toggle('selected', el.dataset.class === cls);
  });
}

async function handleCreateCharacter() {
  const name = document.getElementById('create-name').value.trim();
  if (name.length < 3) return showToast('A név legalább 3 karakter legyen!', 'error');

  const btn = document.getElementById('btn-create-char');
  btn.disabled = true;
  try {
    const { data, error } = await sb.rpc('create_character', { p_name: name, p_class: selectedClass });
    if (error) throw error;
    character = data;
    showToast('Hősöd készen áll a harcra!');
    showView('game');
    await refreshServerState();
    renderCharacter();
    loadArenaAndHall();
  } catch (err) {
    showToast(translateError(err), 'error');
  } finally {
    btn.disabled = false;
  }
}

function triggerLevelUpFx() {
  const topbar = document.querySelector('#view-game .topbar');
  const lvlEl = document.getElementById('hdr-level');
  const xpBar = document.getElementById('hdr-xp-bar');

  clearTimeout(levelFxTimer);

  if (topbar) {
    topbar.classList.remove('fx-levelup-topbar');
    void topbar.offsetWidth;
    topbar.classList.add('fx-levelup-topbar');
  }
  if (lvlEl) {
    lvlEl.classList.remove('fx-levelup-num');
    void lvlEl.offsetWidth;
    lvlEl.classList.add('fx-levelup-num');
  }
  if (xpBar) {
    xpBar.classList.add('fx-levelup-bar');
  }

  levelFxTimer = setTimeout(() => {
    if (topbar) topbar.classList.remove('fx-levelup-topbar');
    if (lvlEl) lvlEl.classList.remove('fx-levelup-num');
    if (xpBar) xpBar.classList.remove('fx-levelup-bar');
  }, 2050);
}

function triggerShardDropFx(gained) {
  const shardsEl = document.getElementById('hdr-shards');
  const pill = shardsEl ? shardsEl.closest('.res-pill') : null;
  if (!pill) return;

  pill.classList.remove('fx-shard-glow');
  void pill.offsetWidth;
  pill.classList.add('fx-shard-glow');

  const tag = document.createElement('span');
  tag.className = 'fx-shard-plus';
  tag.textContent = `+${gained} 💎`;
  pill.appendChild(tag);

  setTimeout(() => {
    if (tag.parentNode) tag.parentNode.removeChild(tag);
  }, 1100);
}

function flashCalcRow(valueId, cssClass) {
  const el = document.getElementById(valueId);
  const row = el ? el.closest('div') : null;
  if (!row) return;

  row.classList.remove('fx-calc-hp', 'fx-calc-dmg', 'fx-calc-crit');
  void row.offsetWidth;
  row.classList.add(cssClass);

  clearTimeout(row._fxTimer);
  row._fxTimer = setTimeout(() => {
    row.classList.remove(cssClass);
  }, 700);
}

function triggerStatUpgradeFx(statKey) {
  const valEl = document.querySelector(`#stats-list .stat-val[data-stat="${statKey}"]`);
  if (valEl) {
    valEl.classList.add('fx-stat-pop');
    const wrap = valEl.parentElement;
    if (wrap) {
      const plus = document.createElement('span');
      plus.className = 'fx-stat-plus';
      plus.textContent = '+1';
      wrap.appendChild(plus);
      setTimeout(() => {
        if (plus.parentNode) plus.parentNode.removeChild(plus);
      }, 750);
    }
  }

  if (!character) return;
  const pKey = PRIMARY_STAT[character.class];
  if (statKey === 'constitution') {
    flashCalcRow('calc-hp', 'fx-calc-hp');
  } else if (statKey === pKey) {
    flashCalcRow('calc-dmg', 'fx-calc-dmg');
  } else if (statKey === 'luck') {
    flashCalcRow('calc-crit', 'fx-calc-crit');
  }
}

function renderCharacter() {
  if (!character) return;

  const currentShards = character.rune_shards ?? 0;
  let leveledUp = false;
  let shardsGained = 0;

  if (lastHeroCharId === character.id) {
    if (lastHeroLevel !== null && character.level > lastHeroLevel) {
      leveledUp = true;
    }
    if (lastHeroShards !== null && currentShards > lastHeroShards) {
      shardsGained = currentShards - lastHeroShards;
    }
  }

  lastHeroCharId = character.id;
  lastHeroLevel = character.level;
  lastHeroShards = currentShards;

  const xpNeeded = calcXpNeeded(character.level);
  const xpPct = Math.min(100, Math.round((character.xp / xpNeeded) * 100));

  document.getElementById('hdr-icon').textContent = CLASS_ICONS[character.class] || '⚔️';
  document.getElementById('hdr-name').textContent = character.name;
  document.getElementById('hdr-class').textContent = character.class;
  document.getElementById('hdr-level').textContent = character.level;
  document.getElementById('hdr-xp').textContent = `${formatNum(character.xp)} / ${formatNum(xpNeeded)}`;
  document.getElementById('hdr-xp-bar').style.width = `${xpPct}%`;
  document.getElementById('hdr-gold').textContent = formatNum(character.gold);
  document.getElementById('hdr-shards').textContent = currentShards;
  document.getElementById('hdr-energy').textContent = character.energy;
  document.getElementById('hdr-points').textContent = formatNum(character.arena_points);

  if (leveledUp) triggerLevelUpFx();
  if (shardsGained > 0) triggerShardDropFx(shardsGained);

  const combat = calcHeroCombatStats(character);
  const pKey = PRIMARY_STAT[character.class];
  const luckForCap = (character.level + 8) * 5;
  const critMultLabel = character.class === 'Assassin' ? '2,5×' : '2,0×';

  const passiveText = character.class === 'Harcos'
    ? '🛡️ 25% Pajzsblokk (felezi a sebzést)'
    : character.class === 'Mágus'
      ? '🔥 20% Tűzgolyó (200% sebzés)'
      : '💨 15% Kitérés (0 sebzés)';

  document.getElementById('calc-hp').textContent = formatNum(combat.maxHp);
  document.getElementById('calc-dmg').textContent = `${formatNum(Math.max(1, Math.floor(combat.dmg * 0.85)))} – ${formatNum(Math.max(1, Math.floor(combat.dmg * 1.15)))}`;
  document.getElementById('calc-crit').textContent = `${combat.critPct.toFixed(1).replace('.', ',')}% (${critMultLabel} • 50%-hoz: ${formatNum(luckForCap)} Sz.)`;

  const passiveEl = document.getElementById('calc-passive');
  if (passiveEl) passiveEl.textContent = passiveText;

  const qBonusEl = document.getElementById('calc-quality-bonus');
  if (qBonusEl) {
    qBonusEl.textContent = combat.qualityBonusPct > 0
      ? `✨ +${combat.qualityBonusPct}% HP & Sebzés (Q: ${combat.totalQuality}/500)`
      : `0% (Q: ${combat.totalQuality}/500 • első szint: 175)`;
  }

  document.getElementById('stats-list').innerHTML = STAT_LABELS.map(s => {
    const baseVal = character[s.key];
    const gBonus = combat.gearBonus[s.key] || 0;
    const cost = calcStatCost(baseVal);
    const canAfford = character.gold >= cost;
    const isPrimary = s.key === pKey;
    return `
      <div class="stat-row ${isPrimary ? 'primary' : ''}">
        <div>
          <strong>${s.name}</strong>
          ${isPrimary ? '<span class="badge-primary">Fő stat</span>' : ''}
          <div style="font-size:12px; color:var(--muted);">${s.desc}</div>
        </div>
        <div style="display:flex; align-items:center;">
          <span class="stat-val-wrap">
            <span class="stat-val" data-stat="${s.key}">${formatNum(baseVal)}</span>
            ${gBonus > 0 ? `<span class="stat-gear-bonus" title="Felszerelés bónusz (nem drágítja a fejlesztést)">+${formatNum(gBonus)}</span>` : ''}
          </span>
          <button class="btn-rust" ${canAfford ? '' : 'disabled'} onclick="handleUpgradeStat('${s.key}')">
            +1 (${formatNum(cost)} 🪙)
          </button>
        </div>
      </div>
    `;
  }).join('');

  if (typeof renderGearAndInventory === 'function') renderGearAndInventory();

  const runesUsed = character.beers_today ?? 0;
  document.getElementById('beer-count').textContent = `${runesUsed} / 10`;
  document.getElementById('btn-drink-beer').disabled = (runesUsed >= 10 || currentShards < 1);

  renderKeg();
  const kegBox = document.getElementById('keg-box');
  if (kegBox && typeof isKegPartyActive === 'function') {
    kegBox.classList.toggle('keg-active-glow', isKegPartyActive());
  }

  renderTavern();
  renderArenaCooldown();
}

async function handleUpgradeStat(statKey) {
  try {
    const { data, error } = await sb.rpc('upgrade_stat', { p_stat: statKey });
    if (error) throw error;
    character = data;
    renderCharacter();
    triggerStatUpgradeFx(statKey);
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}
