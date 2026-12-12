let recentCombatLogs = [];
let combatSpeed = 1;
let combatStepTimeout = null;
let combatStage = null;
let combatStepIndex = 0;
let fxUidCounter = 0;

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

function clearCombatTimers() {
  clearInterval(combatInterval);
  clearTimeout(combatStepTimeout);
  combatInterval = null;
  combatStepTimeout = null;
}

function toggleCombatSpeed() {
  combatSpeed = combatSpeed === 1 ? 2 : 1;
  const btn = document.getElementById('cm-speed');
  if (btn) btn.textContent = combatSpeed === 1 ? '⏱️ 1×' : '⚡ 2×';
}

function inferStageData(data) {
  const entries = data.log || [];
  const leftName = data.attacker;
  const rightName = data.defender;
  const myDiv = myDivisionInfo ? myDivisionInfo.division : null;
  const myTop1 = Boolean(myDivisionInfo && myDivisionInfo.is_top1);

  if (data.mode === 'boss') {
    const leftMaxHp = Math.max(1, Number(data.attacker_max_hp || 100));
    const rightMaxHp = Math.max(1, Number(data.defender_max_hp || 1000));
    const rightStartHp = Math.max(0, Number(data.defender_start_hp ?? rightMaxHp));
    return {
      leftName,
      rightName,
      leftClass: data.attacker_class || (character ? character.class : 'Harcos'),
      rightClass: 'Boss',
      leftRace: data.attacker_race || (character ? character.race : null),
      leftGender: data.attacker_gender || (character ? character.gender : null),
      leftDivision: data.attacker_division || myDiv,
      leftIsTop1: Boolean(data.attacker_is_top1 ?? myTop1),
      rightRace: null,
      rightGender: null,
      rightDivision: null,
      rightIsTop1: false,
      leftMaxHp,
      rightMaxHp,
      leftStartHp: leftMaxHp,
      rightStartHp,
      leftHp: leftMaxHp,
      rightHp: rightStartHp,
      leftResPct: 0,
      rightResPct: 0
    };
  }

  if (data.mode === 'bounty') {
    const heroClass = data.attacker_class || (character ? character.class : 'Harcos');
    const preLevel = data.leveled_up ? Math.max(1, (data.new_level || character.level) - 1) : (character ? character.level : 1);

    let leftMaxHp = data.attacker_max_hp || (character ? calcHeroCombatStats({ ...character, level: preLevel }).maxHp : 100);
    const firstLeftHit = entries.find(e => e.target === leftName && !e.dodged);
    if (firstLeftHit) leftMaxHp = Math.max(leftMaxHp, (firstLeftHit.target_hp || 0) + (firstLeftHit.dmg || 0));

    let rightMaxHp = data.defender_max_hp || Math.floor((8 + preLevel * 3.8) * 3.8 * (preLevel + 1));
    const firstRightHit = entries.find(e => e.target === rightName && !e.dodged);
    if (firstRightHit) rightMaxHp = Math.max(rightMaxHp, (firstRightHit.target_hp || 0) + (firstRightHit.dmg || 0));

    return {
      leftName,
      rightName,
      leftClass: heroClass,
      rightClass: 'Szörny',
      leftRace: data.attacker_race || (character ? character.race : null),
      leftGender: data.attacker_gender || (character ? character.gender : null),
      leftDivision: data.attacker_division || myDiv,
      leftIsTop1: Boolean(data.attacker_is_top1 ?? myTop1),
      rightRace: null,
      rightGender: null,
      rightDivision: null,
      rightIsTop1: false,
      leftMaxHp: Math.max(1, leftMaxHp),
      rightMaxHp: Math.max(1, rightMaxHp),
      leftStartHp: Math.max(1, leftMaxHp),
      rightStartHp: Math.max(1, rightMaxHp),
      leftHp: Math.max(1, leftMaxHp),
      rightHp: Math.max(1, rightMaxHp),
      leftResPct: 0,
      rightResPct: 0
    };
  }

  let leftMaxHp = data.attacker_max_hp || 0;
  if (!leftMaxHp) {
    const firstLeftHit = entries.find(e => e.target === leftName && !e.dodged);
    leftMaxHp = firstLeftHit ? (firstLeftHit.target_hp || 0) + (firstLeftHit.dmg || 0) : 100;
  }

  let rightMaxHp = data.defender_max_hp || 0;
  if (!rightMaxHp) {
    const firstRightHit = entries.find(e => e.target === rightName && !e.dodged);
    rightMaxHp = firstRightHit ? (firstRightHit.target_hp || 0) + (firstRightHit.dmg || 0) : 100;
  }

  return {
    leftName,
    rightName,
    leftClass: data.attacker_class || 'Harcos',
    rightClass: data.defender_class || 'Harcos',
    leftRace: data.attacker_race || null,
    leftGender: data.attacker_gender || null,
    leftDivision: data.attacker_division || myDiv,
    leftIsTop1: Boolean(data.attacker_is_top1 ?? myTop1),
    rightRace: data.defender_race || null,
    rightGender: data.defender_gender || null,
    rightDivision: data.defender_division || null,
    rightIsTop1: Boolean(data.defender_is_top1),
    leftMaxHp: Math.max(1, leftMaxHp),
    rightMaxHp: Math.max(1, rightMaxHp),
    leftStartHp: Math.max(1, leftMaxHp),
    rightStartHp: Math.max(1, rightMaxHp),
    leftHp: Math.max(1, leftMaxHp),
    rightHp: Math.max(1, rightMaxHp),
    leftResPct: data.attacker_res_pct || 0,
    rightResPct: data.defender_res_pct || 0
  };
}

function setupCombatStage(stage) {
  combatStage = stage;
  const stageEl = document.getElementById('cm-stage');
  stageEl.classList.remove('hidden');

  document.getElementById('cm-card-left').classList.remove('is-dead');
  document.getElementById('cm-card-right').classList.remove('is-dead');
  document.getElementById('cm-fx-left').innerHTML = '';
  document.getElementById('cm-fx-right').innerHTML = '';
  document.getElementById('cm-float-left').innerHTML = '';
  document.getElementById('cm-float-right').innerHTML = '';
  document.getElementById('cm-projectile-lane').innerHTML = '';

  setAvatarElement(
    document.getElementById('cm-left-icon'),
    stage.leftRace,
    stage.leftGender,
    stage.leftClass,
    null,
    stage.leftDivision,
    stage.leftIsTop1
  );
  document.getElementById('cm-left-name').textContent = stage.leftName;
  document.getElementById('cm-left-class').textContent = stage.leftRace
    ? `${stage.leftRace} ${stage.leftClass}`
    : stage.leftClass;

  const rightIconEl = document.getElementById('cm-right-icon');
  if (stage.rightClass === 'Boss' || stage.rightClass === 'Szörny') {
    rightIconEl.classList.remove('has-portrait');
    applyDivisionFrame(rightIconEl, null, false);
    rightIconEl.textContent = stage.rightClass === 'Boss' ? '👹' : '💀';
  } else {
    setAvatarElement(
      rightIconEl,
      stage.rightRace,
      stage.rightGender,
      stage.rightClass,
      null,
      stage.rightDivision,
      stage.rightIsTop1
    );
  }
  document.getElementById('cm-right-name').textContent = stage.rightName;
  document.getElementById('cm-right-class').textContent = stage.rightRace
    ? `${stage.rightRace} ${stage.rightClass}`
    : stage.rightClass;

  const leftResEl = document.getElementById('cm-left-res');
  if (stage.leftResPct > 0) {
    leftResEl.textContent = `🛡️ -${stage.leftResPct}%`;
    leftResEl.title = `Mellék-stat védelem ${stage.rightClass} ellen`;
    leftResEl.classList.remove('hidden');
  } else {
    leftResEl.classList.add('hidden');
  }

  const rightResEl = document.getElementById('cm-right-res');
  if (stage.rightResPct > 0) {
    rightResEl.textContent = `🛡️ -${stage.rightResPct}%`;
    rightResEl.title = `Mellék-stat védelem ${stage.leftClass} ellen`;
    rightResEl.classList.remove('hidden');
  } else {
    rightResEl.classList.add('hidden');
  }

  setCardHp('left', stage.leftStartHp ?? stage.leftMaxHp, stage.leftMaxHp, true);
  setCardHp('right', stage.rightStartHp ?? stage.rightMaxHp, stage.rightMaxHp, true);
}

function setCardHp(side, hp, maxHp, instant = false) {
  const safeHp = Math.max(0, hp);
  const pct = Math.max(0, Math.min(100, (safeHp / Math.max(1, maxHp)) * 100));
  const fill = document.getElementById(`cm-${side}-hp-fill`);
  const trail = document.getElementById(`cm-${side}-hp-trail`);
  const txt = document.getElementById(`cm-${side}-hp-text`);
  const card = document.getElementById(`cm-card-${side}`);

  if (instant) {
    fill.style.transition = 'none';
    trail.style.transition = 'none';
    fill.style.width = `${pct}%`;
    trail.style.width = `${pct}%`;
    void fill.offsetWidth;
    fill.style.transition = '';
    trail.style.transition = '';
  } else {
    fill.style.width = `${pct}%`;
    trail.style.width = `${pct}%`;
  }

  txt.textContent = `${formatNum(safeHp)} / ${formatNum(maxHp)}`;
  card.classList.toggle('is-dead', safeHp <= 0);
}

function spawnTemporaryEl(container, el, lifetimeMs) {
  container.appendChild(el);
  setTimeout(() => {
    if (el.parentNode) el.parentNode.removeChild(el);
  }, lifetimeMs);
}

function pulseCardClass(side, cssClass, durationMs) {
  const card = document.getElementById(`cm-card-${side}`);
  if (!card) return;
  card.classList.remove('fx-card-lunge-l', 'fx-card-lunge-r', 'fx-card-shake', 'fx-card-shake-heavy', 'fx-card-dodge');
  void card.offsetWidth;
  card.classList.add(cssClass);
  clearTimeout(card._animT);
  card._animT = setTimeout(() => card.classList.remove(cssClass), durationMs);
}

function spawnImpactSparks(fxLayer, actorClass, step) {
  let palette = ['#f8fafc', '#cbd5e1', '#fbbf24'];
  let count = 7;

  if (step.blocked) {
    palette = ['#93c5fd', '#e0f2fe', '#38bdf8'];
    count = 8;
  } else if (step.fireball) {
    palette = ['#fde047', '#fb923c', '#ef4444'];
    count = 13;
  } else if (step.crit) {
    palette = ['#fef08a', '#f59e0b', '#fb923c'];
    count = 11;
  } else if (actorClass === 'Mágus') {
    palette = ['#38bdf8', '#bae6fd', '#818cf8'];
    count = 9;
  } else if (actorClass === 'Assassin') {
    palette = ['#f43f5e', '#fda4af', '#e2e8f0'];
    count = 8;
  } else if (actorClass !== 'Harcos') {
    palette = ['#ef4444', '#f97316', '#fca5a5'];
    count = 9;
  }

  for (let i = 0; i < count; i++) {
    const sp = document.createElement('div');
    sp.className = 'fx-spark';
    const angle = Math.round((360 / count) * i + (Math.random() * 28 - 14));
    const dist = Math.round(34 + Math.random() * 44);
    const width = Math.round(10 + Math.random() * 14);
    const color = palette[i % palette.length];

    sp.style.width = `${width}px`;
    sp.style.background = `linear-gradient(90deg, transparent, ${color}, #ffffff)`;
    sp.style.boxShadow = `0 0 8px ${color}`;
    sp.style.setProperty('--rot', `${angle}deg`);
    sp.style.setProperty('--dist', `${dist}px`);
    sp.style.animationDelay = `${Math.round(Math.random() * 45)}ms`;
    spawnTemporaryEl(fxLayer, sp, 440);
  }
}

function triggerSlashEffect(fxLayer, actorClass, isCrit) {
  const uid = 'fx' + (++fxUidCounter);
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 120 120');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.classList.add('fx-slash-pro');

  let glowColor = '#94a3b8';
  let outerStart = '#e2e8f0';
  let outerEnd = '#64748b';
  let coreColor = '#ffffff';

  if (actorClass === 'Harcos') {
    glowColor = isCrit ? '#f59e0b' : '#38bdf8';
    outerStart = isCrit ? '#fde047' : '#e2e8f0';
    outerEnd = isCrit ? '#ea580c' : '#94a3b8';
  } else if (actorClass === 'Assassin') {
    glowColor = isCrit ? '#f59e0b' : '#e11d48';
    outerStart = isCrit ? '#fef08a' : '#fb7185';
    outerEnd = isCrit ? '#f97316' : '#9f1239';
  } else {
    glowColor = isCrit ? '#f97316' : '#dc2626';
    outerStart = isCrit ? '#fde047' : '#ef4444';
    outerEnd = '#7f1d1d';
    coreColor = '#fecaca';
  }

  let bodyMarkup = '';

  if (actorClass === 'Harcos') {
    bodyMarkup = `
      <g class="fx-blade-group">
        <path d="M 10 104 Q 48 40 112 12 Q 62 56 10 104 Z" fill="url(#${uid}-g)" filter="url(#${uid}-blur)" opacity="0.95" />
        <path d="M 18 98 Q 52 46 108 16 Q 60 54 18 98 Z" fill="${coreColor}" opacity="0.92" />
      </g>
    `;
  } else if (actorClass === 'Assassin') {
    bodyMarkup = `
      <g class="fx-blade-group">
        <path d="M 14 18 Q 62 54 108 102 Q 56 64 14 18 Z" fill="url(#${uid}-g)" filter="url(#${uid}-blur)" />
        <path d="M 20 24 Q 60 56 102 96 Q 57 62 20 24 Z" fill="${coreColor}" opacity="0.95" />
      </g>
      <g class="fx-blade-group delay-1 dir-rtl">
        <path d="M 106 18 Q 58 54 12 102 Q 64 64 106 18 Z" fill="url(#${uid}-g)" filter="url(#${uid}-blur)" />
        <path d="M 100 24 Q 60 56 18 96 Q 63 62 100 24 Z" fill="${coreColor}" opacity="0.95" />
      </g>
    `;
  } else {
    bodyMarkup = `
      <g class="fx-blade-group">
        <path d="M 30 10 Q 72 42 108 86 Q 64 49 30 10 Z" fill="url(#${uid}-g)" filter="url(#${uid}-blur)" />
        <path d="M 37 17 Q 70 43 102 80 Q 65 48 37 17 Z" fill="${coreColor}" opacity="0.88" />
      </g>
      <g class="fx-blade-group delay-1">
        <path d="M 14 24 Q 58 58 98 104 Q 50 66 14 24 Z" fill="url(#${uid}-g)" filter="url(#${uid}-blur)" />
        <path d="M 22 32 Q 56 59 91 98 Q 52 64 22 32 Z" fill="${coreColor}" opacity="0.92" />
      </g>
      <g class="fx-blade-group delay-2">
        <path d="M 8 46 Q 46 76 80 112 Q 39 82 8 46 Z" fill="url(#${uid}-g)" filter="url(#${uid}-blur)" />
        <path d="M 15 53 Q 44 77 73 106 Q 41 81 15 53 Z" fill="${coreColor}" opacity="0.85" />
      </g>
    `;
  }

  svg.innerHTML = `
    <defs>
      <linearGradient id="${uid}-g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${outerStart}" stop-opacity="0.2" />
        <stop offset="48%" stop-color="${outerStart}" stop-opacity="1" />
        <stop offset="100%" stop-color="${outerEnd}" stop-opacity="0.15" />
      </linearGradient>
      <filter id="${uid}-blur" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2.4" result="b" />
        <feDropShadow dx="0" dy="0" stdDeviation="3.2" flood-color="${glowColor}" flood-opacity="0.9" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    ${bodyMarkup}
  `;

  spawnTemporaryEl(fxLayer, svg, 560);
}

function spawnMageProjectile(lane, isFireball, actorIsLeft, projDur) {
  const uid = 'mp' + (++fxUidCounter);
  const wrap = document.createElement('div');
  wrap.className = `fx-mage-proj-wrap ${isFireball ? 'is-fireball' : ''} ${actorIsLeft ? 'fx-proj-ltr' : 'fx-proj-rtl'}`;
  wrap.style.setProperty('--proj-dur', `${projDur}ms`);

  if (isFireball) {
    wrap.innerHTML = `
      <svg viewBox="0 0 120 56" width="100%" height="100%" style="overflow:visible;">
        <defs>
          <linearGradient id="${uid}-fg" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stop-color="#991b1b" stop-opacity="0" />
            <stop offset="32%" stop-color="#ef4444" stop-opacity="0.78" />
            <stop offset="72%" stop-color="#f97316" stop-opacity="0.96" />
            <stop offset="100%" stop-color="#fef08a" stop-opacity="1" />
          </linearGradient>
          <filter id="${uid}-ff" x="-30%" y="-40%" width="160%" height="180%">
            <feGaussianBlur stdDeviation="2.2" result="b" />
            <feDropShadow dx="0" dy="0" stdDeviation="3.5" flood-color="#f97316" flood-opacity="0.95" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <path d="M 6 28 Q 34 10 66 14 Q 88 8 112 28 Q 88 48 66 42 Q 34 46 6 28 Z" fill="url(#${uid}-fg)" filter="url(#${uid}-ff)" />
        <path d="M 38 28 Q 68 17 104 28 Q 68 39 38 28 Z" fill="#fef08a" opacity="0.92" />
        <path d="M 74 28 Q 92 22 108 28 Q 92 34 74 28 Z" fill="#ffffff" />
        <circle cx="24" cy="18" r="2.2" fill="#fb923c" opacity="0.85" />
        <circle cx="34" cy="40" r="1.8" fill="#fde047" opacity="0.8" />
      </svg>
    `;
  } else {
    wrap.innerHTML = `
      <svg viewBox="0 0 120 44" width="100%" height="100%" style="overflow:visible;">
        <defs>
          <linearGradient id="${uid}-ag" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stop-color="#0284c7" stop-opacity="0" />
            <stop offset="40%" stop-color="#38bdf8" stop-opacity="0.82" />
            <stop offset="82%" stop-color="#bae6fd" stop-opacity="0.98" />
            <stop offset="100%" stop-color="#ffffff" stop-opacity="1" />
          </linearGradient>
          <filter id="${uid}-af" x="-30%" y="-40%" width="160%" height="180%">
            <feGaussianBlur stdDeviation="2.0" result="b" />
            <feDropShadow dx="0" dy="0" stdDeviation="3.2" flood-color="#38bdf8" flood-opacity="0.95" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <path d="M 4 22 L 72 13 L 114 22 L 72 31 Z" fill="url(#${uid}-ag)" filter="url(#${uid}-af)" />
        <path d="M 48 22 L 84 17 L 112 22 L 84 27 Z" fill="#ffffff" opacity="0.95" />
        <polyline points="22,22 42,16 58,24 76,18" fill="none" stroke="#e0f2fe" stroke-width="1.6" stroke-linecap="round" opacity="0.85" />
      </svg>
    `;
  }

  spawnTemporaryEl(lane, wrap, projDur + 50);
}

function triggerMageImpactEffect(fxLayer, isFireball, isCrit) {
  const uid = 'mi' + (++fxUidCounter);
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 120 120');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.classList.add('fx-mage-pro');

  if (isFireball) {
    const glow = isCrit ? '#fde047' : '#f97316';
    svg.innerHTML = `
      <defs>
        <radialGradient id="${uid}-fbg" cx="50%" cy="50%" r="55%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="1" />
          <stop offset="28%" stop-color="#fef08a" stop-opacity="0.98" />
          <stop offset="60%" stop-color="#f97316" stop-opacity="0.92" />
          <stop offset="88%" stop-color="#dc2626" stop-opacity="0.72" />
          <stop offset="100%" stop-color="#7f1d1d" stop-opacity="0" />
        </radialGradient>
        <filter id="${uid}-fbf" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.6" result="b" />
          <feDropShadow dx="0" dy="0" stdDeviation="4.0" flood-color="${glow}" flood-opacity="0.95" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <path class="fx-flame-outer"
        d="M 60 6 L 71 34 L 101 16 L 84 46 L 115 56 L 86 71 L 105 99 L 73 84 L 62 115 L 49 85 L 18 101 L 36 72 L 6 60 L 36 47 L 19 19 L 49 36 Z"
        fill="url(#${uid}-fbg)" filter="url(#${uid}-fbf)" />
      <path class="fx-flame-inner"
        d="M 60 20 L 68 44 L 94 34 L 78 56 L 100 72 L 74 72 L 78 96 L 58 78 L 40 96 L 46 72 L 20 68 L 44 54 L 30 30 L 52 44 Z"
        fill="${isCrit ? '#ffffff' : '#fef08a'}" opacity="0.92" />
    `;
    spawnTemporaryEl(fxLayer, svg, 580);
    return;
  }

  const glow = isCrit ? '#fbbf24' : '#38bdf8';
  const mid = isCrit ? '#fde047' : '#7dd3fc';
  const edge = isCrit ? '#f97316' : '#0284c7';
  const boltColor = isCrit ? '#fef08a' : '#e0f2fe';

  svg.innerHTML = `
    <defs>
      <radialGradient id="${uid}-abg" cx="50%" cy="50%" r="54%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="1" />
        <stop offset="38%" stop-color="${mid}" stop-opacity="0.95" />
        <stop offset="78%" stop-color="${edge}" stop-opacity="0.6" />
        <stop offset="100%" stop-color="${edge}" stop-opacity="0" />
      </radialGradient>
      <filter id="${uid}-abf" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2.2" result="b" />
        <feDropShadow dx="0" dy="0" stdDeviation="3.4" flood-color="${glow}" flood-opacity="0.95" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <path class="fx-arcane-star"
      d="M 60 12 L 66 47 L 98 28 L 73 54 L 108 60 L 73 66 L 94 94 L 66 73 L 60 108 L 54 73 L 26 94 L 47 66 L 12 60 L 47 54 L 24 26 L 54 47 Z"
      fill="url(#${uid}-abg)" filter="url(#${uid}-abf)" />
    <polyline class="fx-arcane-bolt" points="60,60 44,44 48,30 22,16" stroke="${boltColor}" stroke-width="2.6" filter="url(#${uid}-abf)" />
    <polyline class="fx-arcane-bolt" points="60,60 76,48 88,52 108,34" stroke="${boltColor}" stroke-width="2.4" filter="url(#${uid}-abf)" />
    <polyline class="fx-arcane-bolt delay-1" points="60,60 48,78 34,82 18,104" stroke="${mid}" stroke-width="2.4" filter="url(#${uid}-abf)" />
    <polyline class="fx-arcane-bolt delay-1" points="60,60 74,74 70,90 96,106" stroke="${boltColor}" stroke-width="2.2" filter="url(#${uid}-abf)" />
  `;

  spawnTemporaryEl(fxLayer, svg, 520);
}

function triggerSmokeDodge(fxLayer, floatLayer) {
  const wrap = document.createElement('div');
  wrap.className = 'fx-smoke-wrap';
  const puffs = [
    { left: '34%', top: '62%', size: 46, delay: 0 },
    { left: '52%', top: '52%', size: 58, delay: 30 },
    { left: '68%', top: '64%', size: 44, delay: 55 },
    { left: '46%', top: '72%', size: 42, delay: 75 },
    { left: '60%', top: '44%', size: 38, delay: 40 }
  ];
  puffs.forEach(p => {
    const d = document.createElement('div');
    d.className = 'fx-smoke-puff';
    d.style.left = p.left;
    d.style.top = p.top;
    d.style.width = `${p.size}px`;
    d.style.height = `${p.size}px`;
    d.style.animationDelay = `${p.delay}ms`;
    wrap.appendChild(d);
  });
  spawnTemporaryEl(fxLayer, wrap, 660);

  const label = document.createElement('div');
  label.className = 'fx-float-num fx-float-dodge';
  label.textContent = '💨 KITÉRÉS!';
  spawnTemporaryEl(floatLayer, label, 820);
}

function triggerHealVisuals(actorSide, healAmount) {
  const fxLayer = document.getElementById(`cm-fx-${actorSide}`);
  const floatLayer = document.getElementById(`cm-float-${actorSide}`);
  if (!fxLayer || !floatLayer) return;

  const flash = document.createElement('div');
  flash.className = 'fx-flash fx-flash-heal';
  spawnTemporaryEl(fxLayer, flash, 460);

  const num = document.createElement('div');
  num.className = 'fx-float-num fx-float-heal';
  num.innerHTML = `<span class="fx-float-sub">💀 ÉLETELSZÍVÁS</span>+${formatNum(healAmount)} HP`;
  spawnTemporaryEl(floatLayer, num, 920);
}

function triggerImpactVisuals(targetSide, actorClass, step) {
  const fxLayer = document.getElementById(`cm-fx-${targetSide}`);
  const floatLayer = document.getElementById(`cm-float-${targetSide}`);

  if (step.dodged) {
    pulseCardClass(targetSide, 'fx-card-dodge', 340);
    triggerSmokeDodge(fxLayer, floatLayer);
    return;
  }

  const isHeavy = Boolean(step.crit || step.fireball);
  pulseCardClass(targetSide, isHeavy ? 'fx-card-shake-heavy' : 'fx-card-shake', isHeavy ? 390 : 300);

  const flash = document.createElement('div');
  let flashClass = 'fx-flash-hit';
  if (step.blocked) flashClass = 'fx-flash-block';
  else if (step.fireball) flashClass = 'fx-flash-fire';
  else if (step.crit) flashClass = 'fx-flash-crit';
  else if (actorClass === 'Mágus') flashClass = 'fx-flash-arcane';
  flash.className = `fx-flash ${flashClass}`;
  spawnTemporaryEl(fxLayer, flash, 500);

  if (actorClass === 'Mágus') {
    triggerMageImpactEffect(fxLayer, Boolean(step.fireball), Boolean(step.crit));
  } else {
    triggerSlashEffect(fxLayer, actorClass, step.crit);
  }

  spawnImpactSparks(fxLayer, actorClass, step);

  if (step.blocked) {
    const shield = document.createElement('div');
    shield.className = 'fx-shield-icon';
    shield.textContent = '🛡️';
    spawnTemporaryEl(fxLayer, shield, 480);
  }

  const num = document.createElement('div');
  let numClass = 'fx-float-num';
  let subLabel = '';

  if (step.crit && actorClass === 'Assassin') {
    numClass += ' fx-float-crit-assa';
    subLabel = '💥 KRIT 2,5×';
  } else if (step.fireball && step.crit) {
    numClass += ' fx-float-crit';
    subLabel = '🔥 TŰZGOLYÓ KRIT!';
  } else if (step.fireball) {
    numClass += ' fx-float-fire';
    subLabel = '🔥 TŰZGOLYÓ';
  } else if (step.crit) {
    numClass += ' fx-float-crit';
    subLabel = '💥 KRIT';
  } else if (step.blocked) {
    numClass += ' fx-float-block';
    subLabel = '🛡️ BLOKK';
  }

  if (step.blocked && subLabel && !subLabel.includes('BLOKK')) {
    subLabel += ' • 🛡️ BLOKK';
  }

  num.className = numClass;
  num.innerHTML = `${subLabel ? `<span class="fx-float-sub">${subLabel}</span>` : ''}-${formatNum(step.dmg)}`;
  spawnTemporaryEl(floatLayer, num, 920);
}

function playStepAnimation(step, feed) {
  if (!combatStage) {
    appendCombatLine(feed, step);
    return;
  }

  const actorIsLeft = (step.actor === combatStage.leftName);
  const actorSide = actorIsLeft ? 'left' : 'right';
  const targetSide = actorIsLeft ? 'right' : 'left';
  const actorClass = actorIsLeft ? combatStage.leftClass : combatStage.rightClass;
  const actorMaxHp = actorSide === 'left' ? combatStage.leftMaxHp : combatStage.rightMaxHp;
  const targetMaxHp = targetSide === 'left' ? combatStage.leftMaxHp : combatStage.rightMaxHp;

  pulseCardClass(actorSide, actorIsLeft ? 'fx-card-lunge-l' : 'fx-card-lunge-r', 250);

  const applyHit = () => {
    appendCombatLine(feed, step);
    triggerImpactVisuals(targetSide, actorClass, step);
    if (!step.dodged) {
      if (targetSide === 'left') combatStage.leftHp = step.target_hp;
      else combatStage.rightHp = step.target_hp;
      setCardHp(targetSide, step.target_hp, targetMaxHp, false);

      if (step.heal > 0) {
        const curActorHp = actorSide === 'left' ? combatStage.leftHp : combatStage.rightHp;
        const nextActorHp = (typeof step.actor_hp === 'number')
          ? step.actor_hp
          : Math.min(actorMaxHp, curActorHp + step.heal);
        if (actorSide === 'left') combatStage.leftHp = nextActorHp;
        else combatStage.rightHp = nextActorHp;
        setCardHp(actorSide, nextActorHp, actorMaxHp, false);
        triggerHealVisuals(actorSide, step.heal);
      }
    }
  };

  if (actorClass === 'Mágus') {
    const lane = document.getElementById('cm-projectile-lane');
    const projDur = combatSpeed === 2 ? 170 : 280;
    spawnMageProjectile(lane, Boolean(step.fireball), actorIsLeft, projDur);

    combatStepTimeout = setTimeout(() => {
      applyHit();
    }, projDur);
  } else {
    applyHit();
  }
}

function runNextCombatStep() {
  if (!currentCombatData) return;
  const entries = currentCombatData.log || [];
  const feed = document.getElementById('cm-feed');

  if (combatStepIndex >= entries.length) {
    finishCombatDisplay();
    return;
  }

  const step = entries[combatStepIndex];
  combatStepIndex++;
  playStepAnimation(step, feed);

  const delay = combatSpeed === 2 ? 750 : 1500;
  combatInterval = setTimeout(runNextCombatStep, delay);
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

function openCombatModal(data) {
  clearCombatTimers();
  currentCombatData = data;
  combatStepIndex = 0;

  if (data.mode === 'boss') {
    document.getElementById('cm-title').textContent = `👹 Csapat-Boss (Szint ${data.boss_level}): ${data.attacker} ⚔️ ${data.defender}`;
  } else if (data.mode === 'bounty') {
    document.getElementById('cm-title').textContent = `💀 Vérdíjas Harc: ${data.attacker} ⚔️ ${data.defender}`;
  } else {
    document.getElementById('cm-title').textContent = `⚔️ Aréna: ${data.attacker} vs ${data.defender}`;
  }

  const feed = document.getElementById('cm-feed');
  const resBox = document.getElementById('cm-result');
  const skipBtn = document.getElementById('cm-skip');
  const speedBtn = document.getElementById('cm-speed');

  feed.innerHTML = '';
  resBox.classList.add('hidden');
  skipBtn.classList.remove('hidden');
  speedBtn.classList.remove('hidden');
  speedBtn.textContent = combatSpeed === 1 ? '⏱️ 1×' : '⚡ 2×';

  setupCombatStage(inferStageData(data));
  document.getElementById('combat-modal').classList.remove('hidden');

  combatInterval = setTimeout(runNextCombatStep, 320);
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
    const healTag = step.heal > 0 ? ` <span style="color:#4ade80; font-weight:700;">(+${formatNum(step.heal)} HP 💀)</span>` : '';

    div.innerHTML = `[${step.round}. kör] <strong>${escapeHtml(step.actor)}</strong> ${action} <strong>${escapeHtml(step.target)}</strong> ellenfelére:${blockTag} <strong>-${formatNum(step.dmg)} HP</strong>${resTag}${healTag} (Maradt: ${formatNum(step.target_hp)} HP)`;
  }

  feed.appendChild(div);
  feed.scrollTop = feed.scrollHeight;
}

function skipCombatAnim() {
  if (!currentCombatData) return;
  clearCombatTimers();

  const feed = document.getElementById('cm-feed');
  const entries = currentCombatData.log || [];
  feed.innerHTML = '';

  let finalLeftHp = combatStage ? (combatStage.leftStartHp ?? combatStage.leftMaxHp) : 0;
  let finalRightHp = combatStage ? (combatStage.rightStartHp ?? combatStage.rightMaxHp) : 0;

  entries.forEach(step => {
    appendCombatLine(feed, step);
    if (combatStage && !step.dodged) {
      if (step.target === combatStage.leftName) finalLeftHp = step.target_hp;
      else if (step.target === combatStage.rightName) finalRightHp = step.target_hp;

      if (step.heal > 0) {
        if (step.actor === combatStage.leftName) {
          finalLeftHp = (typeof step.actor_hp === 'number') ? step.actor_hp : Math.min(combatStage.leftMaxHp, finalLeftHp + step.heal);
        } else if (step.actor === combatStage.rightName) {
          finalRightHp = (typeof step.actor_hp === 'number') ? step.actor_hp : Math.min(combatStage.rightMaxHp, finalRightHp + step.heal);
        }
      }
    }
  });

  if (combatStage) {
    combatStage.leftHp = finalLeftHp;
    combatStage.rightHp = finalRightHp;
    setCardHp('left', finalLeftHp, combatStage.leftMaxHp, true);
    setCardHp('right', finalRightHp, combatStage.rightMaxHp, true);
    document.getElementById('cm-projectile-lane').innerHTML = '';
  }

  finishCombatDisplay();
}

function finishCombatDisplay() {
  clearCombatTimers();
  document.getElementById('cm-skip').classList.add('hidden');
  document.getElementById('cm-speed').classList.add('hidden');
  const resBox = document.getElementById('cm-result');
  resBox.classList.remove('hidden');

  if (currentCombatData.mode === 'boss') {
    if (currentCombatData.boss_killed) {
      resBox.className = 'banner-win';
      resBox.textContent = `🏆 A CSAPAT-BOSS ELESETT! Bevitt sebzésed: ${formatNum(currentCombatData.damage_dealt)} HP – Nyisd ki a 🎁 Zsákmányládát a Csapat fülön!`;
    } else {
      resBox.className = 'banner-win';
      resBox.textContent = `⚔️ TÁMADÁS BEFEJEZVE! Összesen ${formatNum(currentCombatData.damage_dealt)} sebzést vittél be (Boss maradék HP: ${formatNum(currentCombatData.boss_hp_after)}).`;
    }
    return;
  }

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
        : currentCombatData.defender_shielded
          ? `🏆 GYŐZELEM! Az ellenfél 🔒 Zárt erszénye védte az aranyát (0 arany), de szereztél +${ptsWon} Aréna pontot!`
          : `🏆 GYŐZELEM! Az ellenfél zsebe üres volt (0 arany), de szereztél +${ptsWon} Aréna pontot!`;
    } else {
      const ptsLost = currentCombatData.points_lost ?? 10;
      const lossText = ptsLost > 0 ? `-${ptsLost} Aréna pont` : '0 pont vesztés';
      const goldLost = currentCombatData.gold_won ?? 0;
      resBox.className = 'banner-lose';
      resBox.textContent = goldLost > 0
        ? `💀 VERESÉG! Elvesztettél ${formatNum(goldLost)} aranyat (${currentCombatData.steal_pct}%) és ${lossText}!`
        : `💀 VERESÉG! (${lossText}) Fejleszd a statjaidat és vágj vissza!`;
    }
  }
}

function closeCombatModal() {
  clearCombatTimers();
  document.getElementById('combat-modal').classList.add('hidden');
}

function formatInspectItemStatsHtml(item) {
  const chips = [];
  if (Number(item.bonus_dmg || 0) > 0) {
    chips.push(`<span class="im-stat-chip chip-dmg">⚔️ +${formatNum(item.bonus_dmg)} Sebzés</span>`);
  }
  if (Number(item.bonus_hp || 0) > 0) {
    chips.push(`<span class="im-stat-chip chip-hp">❤️ +${formatNum(item.bonus_hp)} HP</span>`);
  }
  const st = item.stats || {};
  STAT_LABELS.forEach(s => {
    const val = Number(st[s.key] || 0);
    if (val > 0) {
      chips.push(`<span class="im-stat-chip">+${formatNum(val)} ${s.short}</span>`);
    }
  });
  return chips.join('');
}

async function inspectPlayer(playerId) {
  try {
    const { data: p, error } = await sb.rpc('get_player_profile', { p_player_id: playerId });
    if (error) throw error;

    const combat = calcHeroCombatStats(p);
    const pKey = PRIMARY_STAT[p.class];
    const critMultLabel = p.class === 'Assassin' ? '2,5×' : '2,0×';
    const passiveText = p.class === 'Harcos'
      ? '🛡️ 25% Pajzsblokk'
      : p.class === 'Mágus'
        ? '🔥 20% Tűzgolyó (200%)'
        : '💨 15% Kitérés';

    setAvatarElement(
      document.getElementById('im-icon'),
      p.race,
      p.gender,
      p.class,
      null,
      p.division,
      Boolean(p.is_top1)
    );
    document.getElementById('im-name').innerHTML =
      `${p.is_online ? '<span class="online-dot" title="Online"></span>' : ''}${escapeHtml(p.name)}`;

    const metaText = `${p.race ? `${escapeHtml(p.race)} ` : ''}${escapeHtml(p.class)}${p.gender ? ` (${escapeHtml(p.gender)})` : ''} • Szint ${p.level} • 🏆 ${formatNum(p.arena_points)} pont${p.team_name ? ` • 🏰 ${escapeHtml(p.team_name)}` : ''}`;
    document.getElementById('im-meta').innerHTML =
      `<div>${metaText}</div><div style="margin-top:4px;">${renderDivisionBadgeHtml(p.division, p.is_top1, p.arena_rank)}</div>`;

    document.getElementById('im-stats').innerHTML = STAT_LABELS.map(s => {
      const isPrimary = s.key === pKey;
      const gBonus = combat.gearBonus[s.key] || 0;
      return `
        <div class="inspect-stat-box ${isPrimary ? 'primary' : ''}">
          <span style="color:${isPrimary ? 'var(--gold)' : 'var(--muted)'};">
            ${s.name}${isPrimary ? ' ★' : ''}
          </span>
          <strong style="color:#fff;">
            ${formatNum(p[s.key])}${gBonus > 0 ? `<span class="stat-gear-bonus">+${formatNum(gBonus)}</span>` : ''}
          </strong>
        </div>
      `;
    }).join('');

    document.getElementById('im-hp').textContent = formatNum(combat.maxHp);
    document.getElementById('im-dmg').textContent = `${formatNum(Math.max(1, Math.floor(combat.dmg * 0.85)))} – ${formatNum(Math.max(1, Math.floor(combat.dmg * 1.15)))}`;
    document.getElementById('im-crit').textContent = `${combat.critPct.toFixed(1).replace('.', ',')}% (${critMultLabel})`;
    document.getElementById('im-passive').textContent = passiveText;

    const imRace = document.getElementById('im-race-passive');
    if (imRace) imRace.textContent = formatRacePassiveText(p.race);

    const imQ = document.getElementById('im-quality');
    if (imQ) {
      imQ.textContent = combat.qualityBonusPct > 0
        ? `✨ +${combat.qualityBonusPct}% (Q: ${combat.totalQuality}/500)`
        : `0% (Q: ${combat.totalQuality}/500)`;
    }

    const eq = (p.equipment && typeof p.equipment === 'object') ? p.equipment : {};
    const gearEl = document.getElementById('im-gear');
    if (gearEl) {
      gearEl.innerHTML = GEAR_SLOTS.map(slot => {
        const item = eq[slot.key];
        if (!item) {
          return `<div class="inspect-gear-empty">${slot.icon} ${slot.name}: Üres</div>`;
        }
        const rarity = item.rarity || 'common';
        const nameColor = rarity === 'epic' ? '#d8b4fe' : rarity === 'rare' ? '#7dd3fc' : '#e2e8f0';
        const chipsHtml = formatInspectItemStatsHtml(item);
        return `
          <div class="inspect-gear-item rarity-${rarity}">
            <div class="inspect-gear-top">
              <strong class="inspect-gear-name" style="color:${nameColor};">
                ${slot.icon} ${escapeHtml(item.name)}
              </strong>
              <span class="inspect-gear-badges">
                ${item.item_level ? `<span class="im-lvl-tag">Sz.${item.item_level}</span>` : ''}
                <span class="im-q-tag ${item.quality >= 60 ? 'q-high' : ''}">Q ${item.quality}%</span>
              </span>
            </div>
            ${chipsHtml ? `<div class="inspect-gear-chips">${chipsHtml}</div>` : ''}
          </div>
        `;
      }).join('');
    }

    document.getElementById('inspect-modal').classList.remove('hidden');
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

function closeInspectModal() {
  document.getElementById('inspect-modal').classList.add('hidden');
}
