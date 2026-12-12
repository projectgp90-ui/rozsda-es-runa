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
  const shieldBox = document.getElementById('arena-shield-box');
  const shieldTimerEl = document.getElementById('arena-shield-timer');

  const updateArenaTimer = () => {
    const btns = document.querySelectorAll('.arena-fight-btn');
    let keepRunning = false;

    const cdMs = (character && character.arena_cooldown_until)
      ? (new Date(character.arena_cooldown_until).getTime() - Date.now())
      : 0;

    if (cdMs > 0) {
      box.classList.remove('hidden');
      btns.forEach(b => b.disabled = true);
      const totalSec = Math.ceil(cdMs / 1000);
      const min = String(Math.floor(totalSec / 60)).padStart(2, '0');
      const sec = String(totalSec % 60).padStart(2, '0');
      timerEl.textContent = `${min}:${sec}`;
      keepRunning = true;
    } else {
      box.classList.add('hidden');
      btns.forEach(b => b.disabled = false);
    }

    if (shieldBox && shieldTimerEl) {
      const shMs = (character && character.gold_shield_until)
        ? (new Date(character.gold_shield_until).getTime() - Date.now())
        : 0;

      if (shMs > 0) {
        shieldBox.classList.remove('hidden');
        const totalSec = Math.ceil(shMs / 1000);
        const min = String(Math.floor(totalSec / 60)).padStart(2, '0');
        const sec = String(totalSec % 60).padStart(2, '0');
        shieldTimerEl.textContent = `${min}:${sec}`;
        keepRunning = true;
      } else {
        shieldBox.classList.add('hidden');
      }
    }

    return keepRunning;
  };

  if (updateArenaTimer()) {
    arenaInterval = setInterval(() => {
      if (!updateArenaTimer()) clearInterval(arenaInterval);
    }, 500);
  }
}

async function loadArenaAndHall() {
  const { data: players, error } = await sb.rpc('get_arena_players');
  if (error || !players) return;

  playerDivisionMap = {};
  players.forEach(p => {
    const info = {
      division: p.division || 'rozsda',
      arena_rank: p.arena_rank ?? null,
      is_top1: Boolean(p.is_top1)
    };
    playerDivisionMap[p.id] = info;
    if (character && p.id === character.id) {
      myDivisionInfo = { ...myDivisionInfo, ...info };
    }
  });
  if (typeof renderMyDivisionUi === 'function') renderMyDivisionUi();

  const legendEl = document.getElementById('arena-division-legend');
  if (legendEl && typeof renderDivisionLegendHtml === 'function') {
    legendEl.innerHTML = renderDivisionLegendHtml();
  }

  document.getElementById('hall-list').innerHTML = players.map((p, idx) => `
    <tr class="clickable-row ${p.id === character.id ? 'me' : ''}" onclick="inspectPlayer('${p.id}')" title="Kattints a statok megtekintéséhez">
      <td><strong>#${idx + 1}</strong></td>
      <td>
        <span class="player-name-cell">
          ${renderMiniAvatarHtml(p.race, p.gender, p.class, p.division, p.is_top1)}
          <span>
            ${p.is_online ? '<span class="online-dot" title="Online (aktív az elmúlt 10 percben)"></span>' : ''}<strong>${escapeHtml(p.name)}</strong>
            ${p.id === character.id ? '<span style="color:var(--rune); font-size:12px;">(Te)</span>' : ''}
          </span>
        </span>
      </td>
      <td>${p.race ? `${escapeHtml(p.race)} ` : ''}${escapeHtml(p.class)}</td>
      <td>${p.level}</td>
      <td style="color:var(--purple); font-weight:700;">
        <div>${formatNum(p.arena_points)}</div>
        <div style="margin-top:3px;">${renderDivisionBadgeHtml(p.division, p.is_top1, p.arena_rank)}</div>
      </td>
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
      const shieldMs = p.gold_shield_until ? (new Date(p.gold_shield_until).getTime() - Date.now()) : 0;
      const isShielded = shieldMs > 0;
      const shieldMin = isShielded ? Math.max(1, Math.ceil(shieldMs / 60000)) : 0;
      const prev = calcArenaPreview(character.arena_points, p.arena_points);
      const lossLabel = prev.loseLoss > 0 ? `-${prev.loseLoss}` : '0';
      return `
        <tr>
          <td>
            <span class="player-name-cell">
              ${renderMiniAvatarHtml(p.race, p.gender, p.class, p.division, p.is_top1)}
              <span>
                <strong>${escapeHtml(p.name)}</strong>
                ${isShielded
                  ? `<span class="shield-badge" title="Aranya védett – csak Aréna pontért támadható">🔒 Zárt erszény (${shieldMin}p)</span>`
                  : `${p.is_rich ? '<span class="rich-badge">💰 Zsíros préda</span>' : ''}${isLowSteal ? '<span class="low-steal-tag">(5% rablás)</span>' : ''}`
                }
              </span>
            </span>
          </td>
          <td>${p.race ? `${escapeHtml(p.race)} ` : ''}${escapeHtml(p.class)}</td>
          <td>${p.level}</td>
          <td style="color:var(--purple);">
            <strong>${formatNum(p.arena_points)}</strong>
            <div style="margin-top:2px;">${renderDivisionBadgeHtml(p.division, p.is_top1, p.arena_rank)}</div>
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
      const isNewDefense = iWasDefender && arenaHighlightCutoff && new Date(l.created_at).getTime() > new Date(arenaHighlightCutoff).getTime();
      const date = new Date(l.created_at).toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      const hasLog = Array.isArray(l.log) && l.log.length > 0;
      let goldTxt = '';
      if (l.gold_won > 0) {
        goldTxt = iWon
          ? ` (+${formatNum(l.gold_won)} 🪙)`
          : ` (-${formatNum(l.gold_won)} 🪙 ${iWasDefender ? 'ellopva' : 'elvesztve'})`;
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
            ${isNewDefense ? '<span class="new-log-badge">ÚJ</span>' : ''}<strong style="color:${iWon ? '#86efac' : '#fca5a5'}">${iWon ? 'GYŐZELEM' : 'VERESÉG'}</strong> –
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

  clearCombatTimers();
  currentCombatData = null;
  combatStage = null;

  const iWon = l.winner_id === character.id;
  const iWasDefender = l.defender_id === character.id;

  document.getElementById('cm-title').textContent = `📜 Harci napló: ${l.attacker_name} vs ${l.defender_name}`;
  document.getElementById('cm-stage').classList.add('hidden');
  document.getElementById('cm-speed').classList.add('hidden');
  document.getElementById('cm-skip').classList.add('hidden');

  const feed = document.getElementById('cm-feed');
  const resBox = document.getElementById('cm-result');

  feed.innerHTML = '';
  l.log.forEach(step => appendCombatLine(feed, step));
  feed.scrollTop = 0;

  resBox.classList.remove('hidden');

  if (iWon) {
    resBox.className = 'banner-win';
    const roleTxt = iWasDefender ? '🛡️ SIKERES VÉDEKEZÉS!' : '🏆 GYŐZELEM (Támadás)!';
    const parts = [];
    if (l.gold_won > 0) parts.push(`+${formatNum(l.gold_won)} arany`);
    if (l.points_won > 0) parts.push(`+${l.points_won} 🏆 pont`);
    resBox.textContent = parts.length > 0 ? `${roleTxt} (${parts.join(' • ')})` : roleTxt;
  } else {
    resBox.className = 'banner-lose';
    const roleTxt = iWasDefender ? '💀 VERESÉG (Védekezés)!' : '💀 VERESÉG (Támadás)!';
    const parts = [];
    if (l.gold_won > 0) parts.push(`-${formatNum(l.gold_won)} arany ${iWasDefender ? 'ellopva' : 'elvesztve'}`);
    if (l.points_lost > 0) parts.push(`-${l.points_lost} 🏆 pont`);
    resBox.textContent = parts.length > 0 ? `${roleTxt} (${parts.join(' • ')})` : roleTxt;
  }

  document.getElementById('combat-modal').classList.remove('hidden');
}

async function handleFight(defenderId) {
  if (character && character.gold_shield_until && new Date(character.gold_shield_until).getTime() > Date.now()) {
    if (!confirm('🔒 A Zárt erszényed még aktív! Ha most megtámadsz valakit, azonnal elveszíted az aranyvédelmet. Biztosan kihívod?')) {
      return;
    }
  }
  const defDiv = playerDivisionMap[defenderId] || null;
  document.querySelectorAll('.arena-fight-btn').forEach(b => b.disabled = true);
  try {
    const { data, error } = await sb.rpc('fight_arena', { p_defender_id: defenderId });
    if (error) throw error;

    openCombatModal({
      mode: 'arena',
      ...data,
      attacker_division: myDivisionInfo ? myDivisionInfo.division : null,
      attacker_is_top1: Boolean(myDivisionInfo && myDivisionInfo.is_top1),
      defender_division: defDiv ? defDiv.division : null,
      defender_is_top1: Boolean(defDiv && defDiv.is_top1)
    });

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