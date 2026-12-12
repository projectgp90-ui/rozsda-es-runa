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
            ${p.is_online ? '<span class="online-dot" title="Online (aktív az elmúlt 10 percben)"></span>' : ''}<strong>${escapeHtml(p.name)}</strong>${p.id === character.id ? '<span style="color:var(--rune); font-size:12px;">(Te)</span>' : ''}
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
                <strong>${escapeHtml(p.name)}</strong>${isShielded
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
        ptsTxt = ` (+${l.points_won} 🏆)`; } else if (!iWon && l.points_lost > 0) { ptsTxt = ` (-${l.points_lost} 🏆)`;
      }
      return `
        <div style="padding:6px 0; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <span>
            ${isNewDefense ? '<span class="new-log-badge">ÚJ</span>' : ''}<strong style="color:${iWon ? '#86efac' : '#fca5a5'}">${iWon ? 'GYŐZELEM' : 'VERESÉG'}</strong> –
            ${escapeHtml(l.attacker_name)} vs${escapeHtml(l.defender_name)}<span style="color:var(--gold);">${goldTxt}</span><span style="color:var(--purple);">${ptsTxt}</span>
          </span>
          <span style="display:flex; align-items:center; gap:8px; flex-shrink:0;">
            <span style="color:var(--muted);">${date}</span>${hasLog ? `<button class="btn-ghost" style="padding:3px 8px; font-size:12px;" onclick="openReplayLog(${idx})">📜 Napló</button>` : ''}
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
    ? `${stage.leftRace} ${stage.leftClass}` : stage.leftClass;  const rightIconEl = document.getElementById('cm-right-icon'); if (stage.rightClass === 'Boss' \vert{}\vert{} stage.rightClass === 'Szörny') { rightIconEl.classList.remove('has-portrait'); applyDivisionFrame(rightIconEl, null, false); rightIconEl.textContent = stage.rightClass === 'Boss' ? '👹' : '💀'; } else { setAvatarElement( rightIconEl, stage.rightRace, stage.rightGender, stage.rightClass, null, stage.rightDivision, stage.rightIsTop1 ); } document.getElementById('cm-right-name').textContent = stage.rightName; document.getElementById('cm-right-class').textContent = stage.rightRace ? `${stage.rightRace} ${stage.rightClass}` : stage.rightClass;  const leftResEl = document.getElementById('cm-left-res'); if (stage.leftResPct > 0) { leftResEl.textContent = `🛡️ -${stage.leftResPct}%`;
    leftResEl.title = `Mellék-stat védelem ${stage.rightClass} ellen`; leftResEl.classList.remove('hidden'); } else { leftResEl.classList.add('hidden'); }  const rightResEl = document.getElementById('cm-right-res'); if (stage.rightResPct > 0) { rightResEl.textContent = `🛡️ -${stage.rightResPct}%`;
    rightResEl.title = `Mellék-stat védelem ${stage.leftClass} ellen`; rightResEl.classList.remove('hidden'); } else { rightResEl.classList.add('hidden'); }  setCardHp('left', stage.leftStartHp ?? stage.leftMaxHp, stage.leftMaxHp, true); setCardHp('right', stage.rightStartHp ?? stage.rightMaxHp, stage.rightMaxHp, true); }  function setCardHp(side, hp, maxHp, instant = false) { const safeHp = Math.max(0, hp); const pct = Math.max(0, Math.min(100, (safeHp / Math.max(1, maxHp)) * 100)); const fill = document.getElementById(`cm-${side}-hp-fill`);
  const trail = document.getElementById(`cm-${side}-hp-trail`); const txt = document.getElementById(`cm-${side}-hp-text`);
  const card = document.getElementById(`cm-card-${side}`);  if (instant) { fill.style.transition = 'none'; trail.style.transition = 'none'; fill.style.width = `${pct}%`;
    trail.style.width = `${pct}\%`; void fill.offsetWidth; fill.style.transition = ''; trail.style.transition = ''; } else { fill.style.width = `${pct}%`;
    trail.style.width = `${pct}\%`; }  txt.textContent = `${formatNum(safeHp)} / ${formatNum(maxHp)}`; card.classList.toggle('is-dead', safeHp <= 0); }  function spawnTemporaryEl(container, el, lifetimeMs) { container.appendChild(el); setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, lifetimeMs); }  function pulseCardClass(side, cssClass, durationMs) { const card = document.getElementById(`cm-card-${side}`);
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

    sp.style.width = `${width}px`; sp.style.background = `linear-gradient(90deg, transparent, ${color}, #ffffff)`;
    sp.style.boxShadow = `0 0 8px ${color}`; sp.style.setProperty('--rot', `${angle}deg`);
    sp.style.setProperty('--dist', `${dist}px`); sp.style.animationDelay = `${Math.round(Math.random() * 45)}ms`;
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

// v4.3: Új Mágus lövedék (Rúnaszilánk / Lobogó Tűzüstökös)
function spawnMageProjectile(lane, isFireball, actorIsLeft, projDur) {
  const uid = 'mp' + (++fxUidCounter);
  const wrap = document.createElement('div');
  wrap.className = `fx-mage-proj-wrap ${isFireball ? 'is-fireball' : ''} ${actorIsLeft ? 'fx-proj-ltr' : 'fx-proj-rtl'}`; wrap.style.setProperty('--proj-dur', `${projDur}ms`);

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
        <polyline points="22,22 42,16 58,24 76,1
