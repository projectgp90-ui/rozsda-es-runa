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
      const goal = serverState.keg_goal ?? 40;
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

function renderTavern() {
  clearInterval(questInterval);
  const activeBox = document.getElementById('tavern-active');
  const choicesBox = document.getElementById('tavern-choices');
  const finishBtn = document.getElementById('btn-finish-quest');
  const partyOn = isKegPartyActive();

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
    };

    updateTimer();
    questInterval = setInterval(updateTimer, 500);
    return;
  }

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
