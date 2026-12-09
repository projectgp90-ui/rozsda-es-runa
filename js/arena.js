let recentCombatLogs = [];

function calcArenaPreview(myPts, enemyPts) {
  const diffWin = Math.max(-4000, Math.min(4000, enemyPts - myPts));
  const expWin = 1 / (1 + Math.pow(10, diffWin / 400));
  const winGain = Math.max(1, Math.round(30 * (1 - expWin)));

  const diffLose = Math.max(-4000, Math.min(4000, myPts - enemyPts));
  const expDefWin = 1 / (1 + Math.pow(10, diffLose / 400));
  const defGain = Math.max(1, Math.round(30 * (1 - expDefWin)));
  const loseLoss = Math.floor(defGain * 0.70);

  return { winGain, loseLoss };
}

function renderArenaCooldown() {
  clearInterval(arenaInterval);
  const box = document.getElementById('arena-cooldown-box');
  const timerEl = document.getElementById('arena-cooldown-timer');

  const updateArenaTimer = () => {
    const btns = document.querySelectorAll('.arena-fight-btn');
    if (!character || !character.arena_cooldown_until) {
      box.classList.add('hidden');
      btns.forEach(b => b.disabled = false);
      clearInterval(arenaInterval);
      return;
    }

    const diffMs = new Date(character.arena_cooldown_until).getTime() - Date.now();
    if (diffMs <= 0) {
      box.classList.add('hidden');
      btns.forEach(b => b.disabled = false);
      clearInterval(arenaInterval);
    } else {
      box.classList.remove('hidden');
      btns.forEach(b => b.disabled = true);
      const totalSec = Math.ceil(diffMs / 1000);
      const min = String(Math.floor(totalSec / 60)).padStart(2, '0');
      const sec = String(totalSec % 60).padStart(2, '0');
      timerEl.textContent = `${min}:${sec}`;
    }
  };

  updateArenaTimer();
  arenaInterval = setInterval(updateArenaTimer, 500);
}

async function loadArenaAndHall() {
  const { data: players, error } = await sb.rpc('get_arena_players');
  if (error || !players) return;

  document.getElementById('hall-list').innerHTML = players.map((p, idx) => `
    <tr class="${p.id === character.id ? 'me' : ''}">
      <td><strong>#${idx + 1}</strong></td>
      <td>
        ${p.is_online ? '<span class="online-dot" title="Online (aktív az elmúlt 10 percben)"></span>' : ''}${escapeHtml(p.name)}
        ${p.id === character.id ? '<span style="color:var(--rune); font-size:12px;">(Te)</span>' : ''}
      </td>
      <td>${CLASS_ICONS[p.class] || ''} ${escapeHtml(p.class)}</td>
      <td>${p.level}</td>
      <td style="color:var(--purple); font-weight:700;">${formatNum(p.arena_points)}</td>
    </tr>
  `).join('');

  const enemies = players.filter(p => p.id !== character.id);
  if (enemies.length === 0) {
    document.getElementById('arena-list').innerHTML = `
      <tr><td colspan="5" style="text-align:center; color:var(--muted); padding:20px;">
        Még nincs más játékos a szerveren. Küldd el a linket a többieknek!
      </td></tr>`;
  } else {
    document.getElementById('arena-list').innerHTML = enemies.map(p => {
      const isLowSteal = (character.level - p.level) >= 10;
      const prev = calcArenaPreview(character.arena_points, p.arena_points);
      const lossLabel = prev.loseLoss > 0 ? `-${prev.loseLoss}` : '0';
      return `
        <tr>
          <td>
            <strong>${escapeHtml(p.name)}</strong>
            ${p.is_rich ? '<span class="rich-badge">💰 Zsíros préda</span>' : ''}
            ${isLowSteal ? '<span class="low-steal-tag">(5% rablás)</span>' : ''}
          </td>
          <td>${CLASS_ICONS[p.class] || ''} ${escapeHtml(p.class)}</td>
          <td>${p.level}</td>
          <td style="color:var(--purple);">
            <strong>${formatNum(p.arena_points)}</strong>
            <div style="font-size:11px; margin-top:2px;">
              <span style="color:#86efac;">+${prev.winGain}</span> / <span style="color:#fca5a5;">${lossLabel}</span>
            </div>
          </td>
          <td>
            <button class="btn-rust arena-fight-btn" style="padding:6px 12px; font-size:13px;" onclick="handleFight('${p.id}')">
              ⚔️ Kihívás
            </button>
          </td>
        </tr>
      `;
    }).join('');
  }

  renderArenaCooldown();

  const { data: logs } = await sb
    .from('combat_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(10);

  recentCombatLogs = logs || [];

  const logsEl = document.getElementById('recent-logs');
  if (recentCombatLogs.length === 0) {
    logsEl.textContent = 'Még nem vívtál arénaharcot.';
  } else {
    logsEl.innerHTML = recentCombatLogs.map((l, idx) => {
      const iWon = l.winner_id === character.id;
      const iWasDefender = l.defender_id === character.id;
      const date = new Date(l.created_at).toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      const hasLog = Array.isArray(l.log) && l.log.length > 0;
      let goldTxt = '';
      if (l.gold_won > 0) {
        goldTxt = iWon ? ` (+${formatNum(l.gold_won)} 🪙)` : (iWasDefender ? ` (-${formatNum(l.gold_won)} 🪙 ellopva)` : '');
      }
      let ptsTxt = '';
      if (iWon && l.points_won > 0) {
        ptsTxt = ` (+${l.points_won} 🏆)`;
      } else if (!iWon && l.points_lost > 0) {
        ptsTxt = ` (-${l.points_lost} 🏆)`;
      }
      return `
        <div style="padding:6px 0; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <span>
            <strong style="color:${iWon ? '#86efac' : '#fca5a5'}">${iWon ? 'GYŐZELEM' : 'VERESÉG'}</strong> –
            ${escapeHtml(l.attacker_name)} vs ${escapeHtml(l.defender_name)}<span style="color:var(--gold);">${goldTxt}</span><span style="color:var(--purple);">${ptsTxt}</span>
          </span>
          <span style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
            <span style="color:var(--muted);">${date}</span>
            ${hasLog ? `<button class="btn-ghost" style="padding:3px 8px; font-size:12px;" onclick="openReplayLog(${idx})">📜 Napló</button>` : ''}
          </span>
        </div>
      `;
    }).join('');
  }
}

function openReplayLog(idx) {
  const l = recentCombatLogs[idx];
  if (!l || !Array.isArray(l.log) || l.log.length === 0) return;

  clearInterval(combatInterval);
  currentCombatData = null;

  const iWon = l.winner_id === character.id;
  const iWasDefender = l.defender_id === character.id;

  document.getElementById('cm-title').textContent = `📜 Harci napló: ${l.attacker_name} vs ${l.defender_name}`;

  const feed = document.getElementById('cm-feed');
  const resBox = document.getElementById('cm-result');
  const skipBtn = document.getElementById('cm-skip');

  feed.innerHTML = '';
  l.log.forEach(step => appendCombatLine(feed, step));
  feed.scrollTop = 0;

  skipBtn.classList.add('hidden');
  resBox.classList.remove('hidden');

  if (iWon) {
    resBox.className = 'banner-win';
    const roleTxt = iWasDefender ? '🛡️ SIKERES VÉDEKEZÉS!' : '🏆 GYŐZELEM (Támadás)!';
    const parts = [];
    if (!iWasDefender && l.gold_won > 0) parts.push(`+${formatNum(l.gold_won)} arany`);
    if (l.points_won > 0) parts.push(`+${l.points_won} 🏆 pont`);
    resBox.textContent = parts.length > 0 ? `${roleTxt} (${parts.join(' • ')})` : roleTxt;
  } else {
    resBox.className = 'banner-lose';
    const roleTxt = iWasDefender ? '💀 VERESÉG (Védekezés)!' : '💀 VERESÉG (Támadás)!';
    const parts = [];
    if (iWasDefender && l.gold_won > 0) parts.push(`-${formatNum(l.gold_won)} arany ellopva`);
    if (l.points_lost > 0) parts.push(`-${l.points_lost} 🏆 pont`);
    resBox.textContent = parts.length > 0 ? `${roleTxt} (${parts.join(' • ')})` : roleTxt;
  }

  document.getElementById('combat-modal').classList.remove('hidden');
}

async function handleFight(defenderId) {
  document.querySelectorAll('.arena-fight-btn').forEach(b => b.disabled = true);
  try {
    const { data, error } = await sb.rpc('fight_arena', { p_defender_id: defenderId });
    if (error) throw error;

    openCombatModal({ mode: 'arena', ...data });

    const { data: freshChar } = await sb.rpc('sync_character_state');
    if (freshChar) {
      character = freshChar;
      renderCharacter();
    }
    loadArenaAndHall();
  } catch (err) {
    showToast(translateError(err), 'error');
    renderArenaCooldown();
  }
}

function openCombatModal(data) {
  currentCombatData = data;
  clearInterval(combatInterval);

  document.getElementById('cm-title').textContent = data.mode === 'bounty'
    ? `💀 Vérdíjas Harc: ${data.attacker} ⚔️ ${data.defender}`
    : `⚔️ Aréna: ${data.attacker} vs ${data.defender}`;

  const feed = document.getElementById('cm-feed');
  const resBox = document.getElementById('cm-result');
  const skipBtn = document.getElementById('cm-skip');

  feed.innerHTML = '';
  resBox.classList.add('hidden');
  skipBtn.classList.remove('hidden');
  document.getElementById('combat-modal').classList.remove('hidden');

  let i = 0;
  const entries = data.log || [];

  combatInterval = setInterval(() => {
    if (i >= entries.length) {
      finishCombatDisplay();
      return;
    }
    appendCombatLine(feed, entries[i]);
    i++;
  }, 360);
}

function appendCombatLine(feed, step) {
  const div = document.createElement('div');
  div.className = 'log-line' + ((step.crit || step.fireball) ? ' log-crit' : '');

  if (step.dodged) {
    div.innerHTML = `[${step.round}. kör] <strong>${escapeHtml(step.target)}</strong> <span style="color:var(--rune); font-weight:700;">💨 KITÉRT</span> <strong>${escapeHtml(step.actor)}</strong> támadása elől! (Maradt: ${formatNum(step.target_hp)} HP)`;
  } else {
    let action = 'megütötte';
    if (step.fireball && step.crit) {
      action = '🔥 TŰZGOLYÓ + 💥 KRITIKUS csapást mért';
    } else if (step.fireball) {
      action = '🔥 TŰZGOLYÓT lőtt';
    } else if (step.crit) {
      action = '💥 KRITIKUS csapást mért';
    }

    const blockTag = step.blocked ? ' <span style="color:#93c5fd;">🛡️ PAJZSBLOKK</span>' : '';
    const resTag = step.res_pct > 0 ? ` <span style="color:var(--muted); font-size:12px;">(-${step.res_pct}% ell.)</span>` : '';

    div.innerHTML = `[${step.round}. kör] <strong>${escapeHtml(step.actor)}</strong> ${action} <strong>${escapeHtml(step.target)}</strong> ellenfelére:${blockTag} <strong>-${formatNum(step.dmg)} HP</strong>${resTag} (Maradt: ${formatNum(step.target_hp)} HP)`;
  }

  feed.appendChild(div);
  feed.scrollTop = feed.scrollHeight;
}

function skipCombatAnim() {
  if (!currentCombatData) return;
  clearInterval(combatInterval);
  const feed = document.getElementById('cm-feed');
  feed.innerHTML = '';
  (currentCombatData.log || []).forEach(step => appendCombatLine(feed, step));
  finishCombatDisplay();
}

function finishCombatDisplay() {
  clearInterval(combatInterval);
  document.getElementById('cm-skip').classList.add('hidden');
  const resBox = document.getElementById('cm-result');
  resBox.classList.remove('hidden');

  if (currentCombatData.mode === 'bounty') {
    if (currentCombatData.won) {
      resBox.className = 'banner-win';
      let txt = `🏆 VÉRDÍJ TELJESÍTVE! +${formatNum(currentCombatData.gold_won)} Arany, +${formatNum(currentCombatData.xp_won)} XP`;
      if (currentCombatData.shards_won > 0) txt += `, +${currentCombatData.shards_won} 💎 Szilánk`;
      txt += '!';
      if (currentCombatData.leveled_up) txt += ` 🎉 SZINTLÉPÉS (Szint ${currentCombatData.new_level})!`;
      resBox.textContent = txt;
    } else {
      resBox.className = 'banner-lose';
      resBox.textContent = `💀 VERESÉG! A szörny erősebb volt – üres kézzel tértél vissza a Fogadóba.`;
    }
  } else {
    if (currentCombatData.won) {
      const ptsWon = currentCombatData.points_won ?? 15;
      resBox.className = 'banner-win';
      resBox.textContent = currentCombatData.gold_won > 0
        ? `🏆 GYŐZELEM! Elloptál ${formatNum(currentCombatData.gold_won)} aranyat (${currentCombatData.steal_pct}%) és +${ptsWon} Aréna pontot!`
        : `🏆 GYŐZELEM! Az ellenfél zsebe üres volt (0 arany), de szereztél +${ptsWon} Aréna pontot!`;
    } else {
      const ptsLost = currentCombatData.points_lost ?? 10;
      const lossText = ptsLost > 0 ? `-${ptsLost} Aréna pont` : '0 pont vesztés';
      resBox.className = 'banner-lose';
      resBox.textContent = `💀 VERESÉG! (${lossText}) Fejleszd a statjaidat és vágj vissza!`;
    }
  }
}

function closeCombatModal() {
  clearInterval(combatInterval);
  document.getElementById('combat-modal').classList.add('hidden');
}
