let workOffersEnsuring = false;

async function handleDrinkBeer() {
  const btn = document.getElementById('btn-drink-beer');
  btn.disabled = true;
  try {
    const { data, error } = await sb.rpc('drink_beer');
    if (error) throw error;
    character = data;
    showToast('💠 Rozsdás Rúna aktiválva! (+20 Kalandvágy)', 'success');
    renderCharacter();
  } catch (err) {
    showToast(translateError(err), 'error');
    renderCharacter();
  }
}

function renderKeg() {
  clearInterval(kegInterval);
  const box = document.getElementById('keg-box');
  const title = document.getElementById('keg-title');
  const status = document.getElementById('keg-status');
  const bar = document.getElementById('keg-bar');
  const sub = document.getElementById('keg-sub');

  const updateKeg = () => {
    if (isKegPartyActive()) {
      const diffMs = new Date(serverState.keg_buff_until).getTime() - Date.now();
      const totalSec = Math.max(0, Math.ceil(diffMs / 1000));
      const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
      const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
      const s = String(totalSec % 60).padStart(2, '0');

      box.classList.add('active-party');
      title.textContent = '🎉 KOCSMAI MULATSÁG AKTÍV! (+25% Arany & XP)';
      status.textContent = `⏱️ ${h}:${m}:${s}`;
      status.style.color = '#86efac';
      bar.style.width = '100%';
      sub.textContent = 'Minden befejezett küldetés 25%-kal több aranyat és XP-t ad!';
    } else {
      clearInterval(kegInterval);
      box.classList.remove('active-party');
      const prog = serverState.keg_progress ?? 0;
      const goal = serverState.keg_goal ?? 80;
      const pct = Math.min(100, Math.round((prog / goal) * 100));

      title.textContent = '🛢️ Közös Kocsmai Hordó';
      status.textContent = `${prog} / ${goal} küldetés`;
      status.style.color = 'var(--muted)';
      bar.style.width = `${pct}%`;
      sub.textContent = `${goal} közös küldetés után 2 órára +25% Arany és XP indul az egész szerveren!`;
    }
  };

  updateKeg();
  if (isKegPartyActive()) {
    kegInterval = setInterval(updateKeg, 1000);
  }
}

function formatWorkCountdown(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getWorkTitleColor(tier) {
  switch (Number(tier || 1)) {
    case 6: return '#d8b4fe';
    case 5: return '#fbbf24';
    case 4: return '#7dd3fc';
    case 3: return '#6ee7b7';
    case 2: return '#fdba74';
    default: return '#e2e8f0';
  }
}

async function ensureWorkOffersLoaded() {
  if (workOffersEnsuring || !sb || !character) return;
  workOffersEnsuring = true;
  try {
    const { data, error } = await sb.rpc('ensure_work_offers');
    if (!error && data) {
      character = data;
      renderTavern();
    }
  } catch (_) {
  } finally {
    workOffersEnsuring = false;
  }
}

function renderWorkChoices(questRunning) {
  const grid = document.getElementById('tavern-work-choices');
  if (!grid) return;

  const offers = Array.isArray(character.work_offers) ? character.work_offers : [];
  if (offers.length === 0) {
    grid.innerHTML = `<div style="color:var(--muted); font-size:13px;">Munkalehetőségek betöltése...</div>`;
    ensureWorkOffersLoaded();
    return;
  }

  grid.innerHTML = offers.map((w, idx) => {
    const tier = Number(w.tier || 1);
    const hours = Number(w.hours || 1);
    const hourly = calcWorkHourlyGold(character.level, tier);
    const totalGold = hourly * hours;
    const titleColor = getWorkTitleColor(tier);
    const bandIcon = w.band === 'Rövid' ? '⚡' : w.band === 'Közepes' ? '⏳' : '🌙';

    return `
      <div class="work-card work-tier-${tier}">
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:8px;">
            <span class="work-band-pill">${bandIcon} ${escapeHtml(w.band || 'Műszak')}</span>
            <span style="font-size:12px; color:var(--muted); font-weight:700;">⏱️ ${hours} óra</span>
          </div>
          <h4 style="color:${titleColor}; font-size:15px; margin-bottom:4px;">
            ${w.icon || '⚒️'} ${escapeHtml(w.name)}
          </h4>
          <p style="font-size:12px; color:var(--muted); line-height:1.35;">${escapeHtml(w.desc || '')}</p>
          <div class="work-pay-row">
            <strong style="color:var(--gold); font-size:15px;">🪙 ${formatNum(totalGold)} Arany</strong>
            <span style="font-size:12px; color:var(--muted);">${formatNum(hourly)} 🪙/óra</span>
          </div>
        </div>
        <button class="btn-rust" style="width:100%; padding:8px 12px; font-size:13px;" ${questRunning ? 'disabled' : ''} onclick="handleStartWork(${idx})">
          ${questRunning ? 'Küldetés folyamatban' : `Munka elvállalása (${hours} óra)`}
        </button>
      </div>
    `;
  }).join('');
}

function renderTavern() {
  clearInterval(questInterval);
  clearInterval(workInterval);

  const activeBox = document.getElementById('tavern-active');
  const choicesBox = document.getElementById('tavern-choices');
  const finishBtn = document.getElementById('btn-finish-quest');

  const workActiveBox = document.getElementById('tavern-work-active');
  const workSection = document.getElementById('tavern-work-section');
  const finishWorkBtn = document.getElementById('btn-finish-work');
  const cancelWorkBtn = document.getElementById('btn-cancel-work');

  const partyOn = isKegPartyActive();

  // 1. HA AKTÍV MUNKA FUT -> FELÜLRE UGRIK
  if (character.active_work_ends_at) {
    activeBox.classList.add('hidden');
    choicesBox.classList.add('hidden');
    if (workSection) workSection.classList.add('hidden');
    if (workActiveBox) workActiveBox.classList.remove('hidden');

    const titleColor = getWorkTitleColor(character.active_work_tier);
    const awName = document.getElementById('aw-name');
    awName.textContent = `${character.active_work_icon || '⚒️'} ${character.active_work_name || 'Munka'}`;
    awName.style.color = titleColor;
    document.getElementById('aw-hours').textContent = `${character.active_work_hours || 1} órás műszak`;
    document.getElementById('aw-gold').textContent = formatNum(character.active_work_gold || 0);

    const updateWorkTimer = () => {
      const diffMs = new Date(character.active_work_ends_at).getTime() - Date.now();
      if (diffMs <= 0) {
        document.getElementById('aw-timer').textContent = 'KÉSZ!';
        if (finishWorkBtn) {
          finishWorkBtn.textContent = `🪙 Bér átvétele (+${formatNum(character.active_work_gold || 0)} Arany)`;
          finishWorkBtn.classList.remove('hidden');
        }
        if (cancelWorkBtn) cancelWorkBtn.classList.add('hidden');
        clearInterval(workInterval);
      } else {
        if (finishWorkBtn) finishWorkBtn.classList.add('hidden');
        if (cancelWorkBtn) cancelWorkBtn.classList.remove('hidden');
        document.getElementById('aw-timer').textContent = formatWorkCountdown(diffMs);
      }
      if (typeof updateTavernBadge === 'function') updateTavernBadge();
    };

    updateWorkTimer();
    workInterval = setInterval(updateWorkTimer, 500);
    return;
  }

  // Nincs aktív munka
  if (workActiveBox) workActiveBox.classList.add('hidden');
  if (finishWorkBtn) finishWorkBtn.classList.add('hidden');
  if (workSection) workSection.classList.remove('hidden');

  // 2. HA AKTÍV KÜLDETÉS FUT
  if (character.active_quest_ends_at) {
    choicesBox.classList.add('hidden');
    activeBox.classList.remove('hidden');

    document.getElementById('aq-badge').textContent = character.active_quest_is_bounty
      ? '💀 VÉRDÍJAS HARC FOLYAMATBAN (+70% jutalom • 10% 💎)'
      : 'Folyamatban lévő küldetés';
    document.getElementById('aq-badge').style.color = character.active_quest_is_bounty ? '#fca5a5' : 'var(--muted)';
    document.getElementById('aq-name').textContent = character.active_quest_name;
    document.getElementById('aq-monster').textContent = character.active_quest_monster;
    document.getElementById('aq-gold').textContent = formatNum(partyOn ? Math.floor(character.active_quest_gold * 1.25) : character.active_quest_gold);
    document.getElementById('aq-xp').textContent = formatNum(partyOn ? Math.floor(character.active_quest_xp * 1.25) : character.active_quest_xp);
    document.getElementById('aq-keg-note').classList.toggle('hidden', !partyOn);

    const updateTimer = () => {
      const diffMs = new Date(character.active_quest_ends_at).getTime() - Date.now();
      if (diffMs <= 0) {
        document.getElementById('aq-timer').textContent = 'KÉSZ!';
        finishBtn.textContent = character.active_quest_is_bounty
          ? '⚔️ Harc megkezdése a szörnnyel!'
          : '🏆 Harc és zsákmány átvétele';
        finishBtn.className = character.active_quest_is_bounty ? 'btn-danger' : 'btn-rune';
        finishBtn.classList.remove('hidden');
        clearInterval(questInterval);
      } else {
        finishBtn.classList.add('hidden');
        const totalSec = Math.ceil(diffMs / 1000);
        const min = String(Math.floor(totalSec / 60)).padStart(2, '0');
        const sec = String(totalSec % 60).padStart(2, '0');
        document.getElementById('aq-timer').textContent = `${min}:${sec}`;
      }
      if (typeof updateTavernBadge === 'function') updateTavernBadge();
    };

    updateTimer();
    questInterval = setInterval(updateTimer, 500);
    renderWorkChoices(true);
    return;
  }

  // 3. SZABAD ÁLLAPOT: 3 KÜLDETÉS + ALATTA 3 MUNKALEHETŐSÉG
  activeBox.classList.add('hidden');
  choicesBox.classList.remove('hidden');

  const offers = character.quest_offers || [];
  choicesBox.innerHTML = offers.map((q, idx) => {
    const displayGold = partyOn ? Math.floor(q.gold * 1.25) : q.gold;
    const displayXp = partyOn ? Math.floor(q.xp * 1.25) : q.xp;
    const canAfford = character.energy >= q.energy_cost;
    const durLabel = String(q.duration_min).replace('.', ',');

    let tagHtml = '';
    if (q.is_bounty) {
      tagHtml = '<span class="pill-tag tag-bounty">💀 VÉRDÍJAS HARC (+70% • 10% 💎)</span>';
    } else if (q.focus === 'Arany') {
      tagHtml = '<span class="pill-tag tag-gold">🪙 Arany-fókusz</span>';
    } else if (q.focus === 'XP') {
      tagHtml = '<span class="pill-tag tag-xp">✨ XP-fókusz</span>';
    } else {
      tagHtml = '<span class="pill-tag tag-mix">⚖️ Kiegyensúlyozott</span>';
    }

    return `
      <div class="card quest-card ${q.is_bounty ? 'bounty' : ''}">
        <div>
          ${tagHtml}
          <h3 style="color:#fff; font-size:16px;">${escapeHtml(q.name)}</h3>
          <p style="font-size:13px; color:var(--muted); margin:5px 0;">Ellenfél: <strong style="color:#fff;">${escapeHtml(q.monster)}</strong></p>
          <div class="quest-meta">
            <span>⏱️ ${durLabel} perc</span>
            <span>⚡ ${q.energy_cost} KV</span>
          </div>
          <div class="quest-rewards" style="margin-top:10px;">
            <span style="color:var(--gold); font-weight:700;">🪙 ${formatNum(displayGold)} Arany</span>
            <span style="color:var(--rune); font-weight:700;">✨ ${formatNum(displayXp)} XP</span>
          </div>
          ${q.is_bounty ? '<div style="font-size:11px; color:#fca5a5; margin-top:6px;">⚠️ Valódi harc! Vereség esetén 0 jutalom.</div>' : ''}
        </div>
        <button class="${q.is_bounty ? 'btn-danger' : 'btn-rust'}" ${canAfford ? '' : 'disabled'} onclick="handleStartQuest(${idx})">
          ${canAfford ? `Indulás (${durLabel} perc)` : 'Nincs elég KV'}
        </button>
      </div>
    `;
  }).join('');

  renderWorkChoices(false);
  if (typeof updateTavernBadge === 'function') updateTavernBadge();
}

async function handleStartQuest(offerIdx) {
  try {
    const { data, error } = await sb.rpc('start_quest', { p_offer_index: offerIdx });
    if (error) throw error;
    character = data;
    showToast('Küldetés elindítva!');
    renderCharacter();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

async function handleFinishQuest() {
  const btn = document.getElementById('btn-finish-quest');
  btn.disabled = true;
  try {
    const { data, error } = await sb.rpc('finish_quest');
    if (error) throw error;

    character = data.character;
    if (data.server_state) {
      serverState = data.server_state;
      evaluateServerVersion(data.server_state);
    }

    if (data.is_bounty) {
      openCombatModal({
        mode: 'bounty',
        won: data.won,
        attacker: data.hero,
        defender: data.monster,
        gold_won: data.gold,
        xp_won: data.xp,
        shards_won: data.shards_won,
        leveled_up: data.leveled_up,
        new_level: character.level,
        log: data.log
      });
    } else {
      let msg = `Legyőzted: ${data.monster}! (+${data.gold} arany, +${data.xp} XP`;
      if (data.shards_won > 0) msg += `, +${data.shards_won} 💎`;
      msg += ')';
      if (data.leveled_up) msg += ` 🎉 SZINTLÉPÉS (Szint ${character.level})!`;
      showToast(msg, 'success');
    }

    if (data.keg_triggered) {
      setTimeout(() => showToast('🍺 MEGTELT A KOCSMAI HORDÓ! 2 óráig +25% Arany és XP mindenkinek!', 'success'), 1200);
    }

    renderCharacter();
  } catch (err) {
    showToast(translateError(err), 'error');
  } finally {
    btn.disabled = false;
  }
}

async function handleStartWork(offerIdx) {
  try {
    const { data, error } = await sb.rpc('start_work', { p_offer_index: offerIdx });
    if (error) throw error;
    character = data;
    showToast(`⚒️ Munka elindítva: ${character.active_work_name} (${character.active_work_hours} óra)!`);
    renderCharacter();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

async function handleFinishWork() {
  const btn = document.getElementById('btn-finish-work');
  if (btn) btn.disabled = true;
  try {
    const { data, error } = await sb.rpc('finish_work');
    if (error) throw error;
    character = data.character;
    showToast(`🪙 Munka elvégezve (${data.work_name}): +${formatNum(data.gold_won)} Arany! Új megbízások érkeztek.`);
    renderCharacter();
  } catch (err) {
    showToast(translateError(err), 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleCancelWork() {
  if (!confirm('Biztosan megszakítod az aktív munkát?\n\nMegszakítás esetén 0 aranyat kapsz, és a 3 munkalehetőség sem frissül!')) {
    return;
  }
  const btn = document.getElementById('btn-cancel-work');
  if (btn) btn.disabled = true;
  try {
    const { data, error } = await sb.rpc('cancel_work');
    if (error) throw error;
    character = data;
    showToast('Munka megszakítva (0 arany).', 'error');
    renderCharacter();
  } catch (err) {
    showToast(translateError(err), 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}
