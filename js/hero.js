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

function renderCharacter() {
  if (!character) return;

  const xpNeeded = calcXpNeeded(character.level);
  const xpPct = Math.min(100, Math.round((character.xp / xpNeeded) * 100));

  document.getElementById('hdr-icon').textContent = CLASS_ICONS[character.class] || '⚔️';
  document.getElementById('hdr-name').textContent = character.name;
  document.getElementById('hdr-class').textContent = character.class;
  document.getElementById('hdr-level').textContent = character.level;
  document.getElementById('hdr-xp').textContent = `${formatNum(character.xp)} / ${formatNum(xpNeeded)}`;
  document.getElementById('hdr-xp-bar').style.width = `${xpPct}%`;
  document.getElementById('hdr-gold').textContent = formatNum(character.gold);
  document.getElementById('hdr-shards').textContent = character.rune_shards ?? 0;
  document.getElementById('hdr-energy').textContent = character.energy;
  document.getElementById('hdr-points').textContent = formatNum(character.arena_points);

  const hpMult = character.class === 'Harcos' ? 5.0 : character.class === 'Assassin' ? 4.0 : 3.3;
  const hp = Math.floor(character.constitution * hpMult * (character.level + 1));

  const dmgMult = character.class === 'Harcos' ? 0.55 : character.class === 'Assassin' ? 0.60 : 0.80;
  const pKey = PRIMARY_STAT[character.class];
  const dmg = Math.max(1, Math.floor(character[pKey] * dmgMult * (character.level + 1)));

  const critPct = Math.min(50, (character.luck * 10) / (character.level + 8));
  const luckForCap = (character.level + 8) * 5;
  const critMultLabel = character.class === 'Assassin' ? '2,5×' : '2,0×';

  const passiveText = character.class === 'Harcos'
    ? '🛡️ 25% Pajzsblokk (felezi a sebzést)'
    : character.class === 'Mágus'
      ? '🔥 20% Tűzgolyó (200% sebzés)'
      : '💨 15% Kitérés (0 sebzés)';

  document.getElementById('calc-hp').textContent = formatNum(hp);
  document.getElementById('calc-dmg').textContent = `${formatNum(Math.max(1, Math.floor(dmg * 0.85)))} – ${formatNum(Math.max(1, Math.floor(dmg * 1.15)))}`;
  document.getElementById('calc-crit').textContent = `${critPct.toFixed(1).replace('.', ',')}% (${critMultLabel} • 50%-hoz: ${formatNum(luckForCap)} Sz.)`;

  const passiveEl = document.getElementById('calc-passive');
  if (passiveEl) passiveEl.textContent = passiveText;

  document.getElementById('stats-list').innerHTML = STAT_LABELS.map(s => {
    const val = character[s.key];
    const cost = calcStatCost(val);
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
          <span class="stat-val">${formatNum(val)}</span>
          <button class="btn-rust" ${canAfford ? '' : 'disabled'} onclick="handleUpgradeStat('${s.key}')">
            +1 (${formatNum(cost)} 🪙)
          </button>
        </div>
      </div>
    `;
  }).join('');

  const runesUsed = character.beers_today ?? 0;
  const shards = character.rune_shards ?? 0;
  document.getElementById('beer-count').textContent = `${runesUsed} / 10`;
  document.getElementById('btn-drink-beer').disabled = (runesUsed >= 10 || shards < 1);

  renderKeg();
  renderTavern();
  renderArenaCooldown();
}

async function handleUpgradeStat(statKey) {
  try {
    const { data, error } = await sb.rpc('upgrade_stat', { p_stat: statKey });
    if (error) throw error;
    character = data;
    renderCharacter();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}
