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
  document.getElementById('hdr-xp').textContent = `${character.xp} / ${xpNeeded}`;
  document.getElementById('hdr-xp-bar').style.width = `${xpPct}%`;
  document.getElementById('hdr-gold').textContent = character.gold;
  document.getElementById('hdr-shards').textContent = character.rune_shards ?? 0;
  document.getElementById('hdr-energy').textContent = character.energy;
  document.getElementById('hdr-points').textContent = character.arena_points;

  const hpMult = character.class === 'Harcos' ? 5.0 : character.class === 'Assassin' ? 4.2 : 3.8;
  const hp = Math.floor(character.constitution * hpMult * (character.level + 1));
  const dmg = character.class === 'Harcos'
    ? Math.floor(character.strength * 2.0)
    : character.class === 'Mágus'
      ? Math.floor(character.intelligence * 2.65)
      : Math.floor(character.dexterity * 2.25);
  const crit = Math.min(50, character.luck + (character.class === 'Assassin' ? 14 : 3));

  document.getElementById('calc-hp').textContent = hp;
  document.getElementById('calc-dmg').textContent = `${Math.max(1, Math.floor(dmg * 0.85))} – ${Math.floor(dmg * 1.15)}`;
  document.getElementById('calc-crit').textContent = `${crit}%`;

  const pKey = PRIMARY_STAT[character.class];
  document.getElementById('stats-list').innerHTML = STAT_LABELS.map(s => {
    const val = character[s.key];
    const cost = val * 2;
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
          <span class="stat-val">${val}</span>
          <button class="btn-rust" ${canAfford ? '' : 'disabled'} onclick="handleUpgradeStat('${s.key}')">
            +1 (${cost} 🪙)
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
