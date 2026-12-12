let sb = null;
let currentUser = null;
let character = null;
let serverState = {
  keg_progress: 0,
  keg_goal: 80,
  keg_buff_until: null,
  latest_version: APP_VERSION,
  min_version: APP_VERSION
};

let authMode = 'login';
let pendingConfirmEmail = '';
let resendCooldownUntil = 0;
let resendInterval = null;
let selectedClass = 'Harcos';
let selectedRace = 'Ember';
let selectedGender = 'Férfi';
let activeTab = 'hero';
let questInterval = null;
let workInterval = null;
let arenaInterval = null;
let kegInterval = null;
let notifyInterval = null;
let bossReadyInterval = null;
let lastBossReadyState = null;

// Menü értesítések & Divízió állapot
let unreadArenaCount = 0;
let unreadTeamCount = 0;
let arenaHighlightCutoff = null;
let lastKnownArenaSeenAt = null;
let lastArenaCheckAt = 0;
let tavernBadgeObserver = null;
let myDivisionInfo = { division: 'rozsda', arena_rank: null, active_total: 0, is_top1: false };
let playerDivisionMap = {};

// Verziófigyelő változók
let initialDeployTag = null;
let lastVersionCheckAt = 0;

function applyDivisionFrame(el, division, isTop1 = false) {
  if (!el) return;
  el.classList.remove(
    'div-frame', 'div-top1',
    'div-rozsda', 'div-vas', 'div-bronz', 'div-ezust', 'div-arany', 'div-runa', 'div-obszidian'
  );
  if (division && DIVISION_META[division]) {
    el.classList.add('div-frame', 'div-' + division);
    if (isTop1 && division === 'obszidian') {
      el.classList.add('div-top1');
    }
  }
}

function renderDivisionBadgeHtml(division, isTop1 = false, rank = null) {
  const key = DIVISION_META[division] ? division : 'rozsda';
  const meta = DIVISION_META[key];
  const top1 = Boolean(isTop1 && key === 'obszidian');
  const icon = top1 ? meta.top1Icon : meta.icon;
  const label = top1
    ? `${meta.name} #1`
    : (key === 'obszidian' && rank ? `${meta.name} #${rank}` : meta.name);
  return `<span class="div-pill div-${key}${top1 ? ' div-top1' : ''}" title="Aréna divízió: ${meta.name} (${meta.rule})">${icon} ${label}</span>`;
}

function renderDivisionLegendHtml() {
  return `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
      <strong style="color:var(--gold);">🏅 Aréna Divíziók (kozmetikai portrékeretek)</strong>
      <span style="color:var(--muted); font-size:11px;">Az elmúlt 14 napban aktív játékosok rangsora alapján • 0 harci bónusz</span>
    </div>
    <div class="div-legend-grid">
      <div class="div-legend-item">
        ${renderDivisionBadgeHtml('obszidian', true, 1)}
        <span>1. hely (extra keret)</span>
      </div>
      ${DIVISION_ORDER.map(key => {
        const m = DIVISION_META[key];
        const ruleTxt = key === 'obszidian' ? '2–3. hely (1 050+)' : m.rule;
        return `
          <div class="div-legend-item">
            ${renderDivisionBadgeHtml(key, false)}
            <span>${ruleTxt}</span>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderMyDivisionUi() {
  const iconEl = document.getElementById('hdr-icon');
  if (iconEl && myDivisionInfo) {
    applyDivisionFrame(iconEl, myDivisionInfo.division, myDivisionInfo.is_top1);
  }
  const pillWrap = document.getElementById('hdr-division');
  if (pillWrap && myDivisionInfo) {
    pillWrap.innerHTML = renderDivisionBadgeHtml(myDivisionInfo.division, myDivisionInfo.is_top1, myDivisionInfo.arena_rank);
  }
}

async function refreshMyDivision() {
  if (!sb || !character) return;
  try {
    const { data, error } = await sb.rpc('get_my_division');
    if (error || !data) return;
    myDivisionInfo = {
      division: data.division || 'rozsda',
      arena_rank: data.arena_rank ?? null,
      active_total: Number(data.active_total || 0),
      is_top1: Boolean(data.is_top1)
    };
    playerDivisionMap[character.id] = myDivisionInfo;
    renderMyDivisionUi();
  } catch (_) {}
}

function setAvatarElement(el, race, gender, cls, fallbackEmoji = null, division = null, isTop1 = false) {
  if (!el) return;
  const url = getPortraitUrl(race, gender, cls);
  if (url) {
    el.classList.add('has-portrait');
    el.innerHTML = `<img src="${url}" class="portrait-img" alt="${escapeHtml((race || '') + ' ' + (cls || ''))}" />`;
  } else {
    el.classList.remove('has-portrait');
    el.textContent = fallbackEmoji || CLASS_ICONS[cls] || '⚔️';
  }

  let effDiv = division;
  let effTop1 = isTop1;
  if (!effDiv && el.id === 'hdr-icon' && myDivisionInfo && myDivisionInfo.division) {
    effDiv = myDivisionInfo.division;
    effTop1 = !!myDivisionInfo.is_top1;
  }
  applyDivisionFrame(el, effDiv, effTop1);
}

function renderMiniAvatarHtml(race, gender, cls, division = null, isTop1 = false) {
  const url = getPortraitUrl(race, gender, cls);
  const divKey = (division && DIVISION_META[division]) ? division : null;
  const divCls = divKey ? ` div-frame div-${divKey}${isTop1 && divKey === 'obszidian' ? ' div-top1' : ''}` : '';
  if (url) {
    return `<span class="mini-avatar${divCls}"><img src="${url}" class="portrait-img" loading="lazy" alt="${escapeHtml(race + ' ' + cls)}" /></span>`;
  }
  return `<span class="mini-avatar${divCls}">${CLASS_ICONS[cls] || '⚔️'}</span>`;
}

function isBossAttackReady() {
  if (!character || !character.team_id) return false;
  if (!character.boss_cooldown_until) return true;
  return new Date(character.boss_cooldown_until).getTime() <= Date.now();
}

function checkBossReadyTick(allowToast = true) {
  if (!character) return;
  const ready = isBossAttackReady();
  if (allowToast && ready && lastBossReadyState === false) {
    showToast('👹 Lejárt a pihenőidőd – a Csapat-Boss újra támadható!');
  }
  lastBossReadyState = ready;
  renderTeamBadge();
}

function startBossReadyWatcher() {
  clearInterval(bossReadyInterval);
  lastBossReadyState = isBossAttackReady();
  renderTeamBadge();
  bossReadyInterval = setInterval(() => {
    checkBossReadyTick(true);
  }, 5000);
}

function updatePageTitleBadge() {
  const tavernBadge = document.getElementById('badge-tavern');
  const tavernReady = tavernBadge && !tavernBadge.classList.contains('hidden');
  const parts = [];
  if (unreadArenaCount > 0) parts.push(`⚔️${unreadArenaCount}`);
  if (unreadTeamCount > 0) parts.push(`🎁${unreadTeamCount}`);
  if (isBossAttackReady()) parts.push('👹');
  if (tavernReady) parts.push('✓');
  document.title = parts.length > 0 ? `(${parts.join(' ')}) Rozsda és Rúna` : 'Rozsda és Rúna';
}

function updateTavernBadge() {
  const badge = document.getElementById('badge-tavern');
  if (!badge) return;

  const activeBox = document.getElementById('tavern-active');
  const finishBtn = document.getElementById('btn-finish-quest');
  const workActiveBox = document.getElementById('tavern-work-active');
  const finishWorkBtn = document.getElementById('btn-finish-work');

  const isQuestReady =
    activeBox && finishBtn &&
    !activeBox.classList.contains('hidden') &&
    activeBox.style.display !== 'none' &&
    !finishBtn.classList.contains('hidden') &&
    finishBtn.style.display !== 'none';

  const isWorkReady =
    workActiveBox && finishWorkBtn &&
    !workActiveBox.classList.contains('hidden') &&
    workActiveBox.style.display !== 'none' &&
    !finishWorkBtn.classList.contains('hidden') &&
    finishWorkBtn.style.display !== 'none';

  badge.classList.toggle('hidden', !(isQuestReady || isWorkReady));
  updatePageTitleBadge();
}

function initTavernBadgeWatcher() {
  if (tavernBadgeObserver) tavernBadgeObserver.disconnect();
  const els = [
    document.getElementById('tavern-active'),
    document.getElementById('btn-finish-quest'),
    document.getElementById('tavern-work-active'),
    document.getElementById('btn-finish-work')
  ].filter(Boolean);

  if (els.length === 0) return;

  tavernBadgeObserver = new MutationObserver(() => updateTavernBadge());
  els.forEach(el => {
    tavernBadgeObserver.observe(el, { attributes: true, attributeFilter: ['class', 'style'] });
  });
  updateTavernBadge();
}

function renderArenaBadge() {
  const badge = document.getElementById('badge-arena');
  if (!badge) return;
  if (unreadArenaCount > 0) {
    badge.textContent = unreadArenaCount > 9 ? '9+' : String(unreadArenaCount);
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
  updatePageTitleBadge();
}

function renderTeamBadge() {
  const badge = document.getElementById('badge-team');
  if (!badge) return;
  const bossReady = isBossAttackReady();
  lastBossReadyState = bossReady;

  if (unreadTeamCount > 0 && bossReady) {
    badge.textContent = `${unreadTeamCount > 9 ? '9+' : unreadTeamCount} 👹`;
    badge.classList.remove('hidden');
    badge.classList.add('nav-badge-boss-ready');
  } else if (unreadTeamCount > 0) {
    badge.textContent = unreadTeamCount > 9 ? '9+' : String(unreadTeamCount);
    badge.classList.remove('hidden');
    badge.classList.remove('nav-badge-boss-ready');
  } else if (bossReady) {
    badge.textContent = '👹';
    badge.classList.remove('hidden');
    badge.classList.add('nav-badge-boss-ready');
  } else {
    badge.classList.add('hidden');
    badge.classList.remove('nav-badge-boss-ready');
  }
  updatePageTitleBadge();
}

async function markArenaAsSeen() {
  if (!sb || !character) return;
  unreadArenaCount = 0;
  renderArenaBadge();
  character.last_arena_seen_at = new Date().toISOString();
  lastKnownArenaSeenAt = character.last_arena_seen_at;
  try {
    await sb.rpc('mark_arena_seen');
  } catch (_) {}
}

async function checkArenaNotifications(isInitial = false, force = false) {
  if (!sb || !currentUser || !character) return;
  const now = Date.now();
  if (!isInitial && !force && (now - lastArenaCheckAt) < 10000) return;
  lastArenaCheckAt = now;

  try {
    const { data, error } = await sb.rpc('check_arena_notifications');
    if (error || !data) return;

    const count = Number(data.unread_count || 0);
    const prevCount = unreadArenaCount;
    if (data.last_seen_at) lastKnownArenaSeenAt = data.last_seen_at;

    const teamCount = Number(data.team_badge_count || 0);
    if (!isInitial && teamCount > unreadTeamCount) {
      showToast('🏰 Új csapatmeghívód vagy átvehető Boss-ládád érkezett!');
    }
    unreadTeamCount = teamCount;
    renderTeamBadge();

    if (activeTab === 'arena') {
      if (count > 0) {
        arenaHighlightCutoff = data.last_seen_at || character.last_arena_seen_at;
        if (!isInitial) {
          showToast('⚔️ Épp megtámadtak az Arénában! Nézd meg a legutóbbi harcaidat.', 'error');
        }
        await markArenaAsSeen();
        const { data: freshChar } = await sb.rpc('sync_character_state');
        if (freshChar) {
          character = freshChar;
          renderCharacter();
        }
        if (typeof loadArenaAndHall === 'function') loadArenaAndHall();
      } else {
        unreadArenaCount = 0;
        renderArenaBadge();
      }
      return;
    }

    unreadArenaCount = count;
    renderArenaBadge();

    if (!isInitial && count > prevCount) {
      showToast(`⚔️ Megtámadtak az Arénában! (${count} új harc)`, 'error');
      const { data: freshChar } = await sb.rpc('sync_character_state');
      if (freshChar) {
        character = freshChar;
        await refreshMyDivision();
        renderCharacter();
      }
    }
  } catch (_) {}
}

function evaluateServerVersion(state) {
  if (!state) return;
  if (state.min_version && compareVersions(APP_VERSION, state.min_version) < 0) {
    document.getElementById('force-update-modal').classList.remove('hidden');
    document.getElementById('update-banner').classList.add('hidden');
  } else if (state.latest_version && compareVersions(APP_VERSION, state.latest_version) < 0) {
    document.getElementById('update-banner').classList.remove('hidden');
  }
}

async function checkDeployAndVersion(force = false) {
  const now = Date.now();
  if (!force && (now - lastVersionCheckAt) < 60000) return;
  lastVersionCheckAt = now;

  try {
    const res = await fetch('/?vcheck=' + now, { method: 'HEAD', cache: 'no-store' });
    const tag = res.headers.get('etag') || res.headers.get('last-modified');
    if (tag) {
      if (!initialDeployTag) {
        initialDeployTag = tag;
      } else if (tag !== initialDeployTag) {
        document.getElementById('update-banner').classList.remove('hidden');
      }
    }
  } catch (_) {}

  if (sb) {
    try {
      const { data } = await sb.from('server_state').select('*').eq('id', 1).maybeSingle();
      if (data) {
        serverState = data;
        evaluateServerVersion(data);
        if (character && typeof renderKeg === 'function') renderKeg();
      }
    } catch (_) {}
  }

  if (sb && currentUser && document.visibilityState === 'visible') {
    try {
      await sb.rpc('ping_online');
    } catch (_) {}
  }
}

function applyUpdate() {
  window.location.replace(window.location.pathname + '?v=' + Date.now());
}

function isKegPartyActive() {
  return serverState && serverState.keg_buff_until && new Date(serverState.keg_buff_until).getTime() > Date.now();
}

function showToast(msg, type = 'success') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = type;
  el.classList.remove('hidden');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add('hidden'), 5000);
}

function translateError(err) {
  const m = (err?.message || String(err)).toLowerCase();
  if (m.includes('email not confirmed')) return 'Az email címed még nincs megerősítve! Kattints a levélben kapott linkre (nézd meg a Spam mappát is).';
  if (m.includes('invalid login')) return 'Hibás email cím vagy jelszó!';
  if (m.includes('already registered')) return 'Ez az email cím már regisztrálva van!';
  if (m.includes('duplicate key') && m.includes('name')) return 'Ez a név már foglalt!';
  if (m.includes('password should be at least')) return 'A jelszó legyen legalább 6 karakter!';
  if (m.includes('rate limit') || m.includes('security purposes')) return 'Túl sok kérés rövid idő alatt – várj egy percet, majd próbáld újra!';
  return err?.message || 'Ismeretlen hiba történt.';
}

function showView(name) {
  ['auth', 'create', 'game'].forEach(v => {
    document.getElementById('view-' + v).classList.toggle('hidden', v !== name);
  });
  if (name === 'create' && typeof updateCreatePreview === 'function') {
    updateCreatePreview();
  }
}

function setAuthMode(mode) {
  authMode = mode;
  document.getElementById('tab-login').className = mode === 'login' ? 'btn-rust' : 'btn-ghost';
  document.getElementById('tab-register').className = mode === 'register' ? 'btn-rust' : 'btn-ghost';
  document.getElementById('auth-submit').textContent = mode === 'login' ? 'Belépés a világba' : 'Fiók létrehozása';

  const hint = document.getElementById('auth-register-hint');
  if (hint) hint.classList.toggle('hidden', mode !== 'register');

  const form = document.getElementById('auth-form');
  const confirmBox = document.getElementById('auth-confirm-box');
  if (form) form.classList.remove('hidden');
  if (confirmBox) confirmBox.classList.add('hidden');
}

function showAuthConfirmBox(email) {
  pendingConfirmEmail = email;
  const emailEl = document.getElementById('auth-confirm-email');
  if (emailEl) emailEl.textContent = email;

  const form = document.getElementById('auth-form');
  const confirmBox = document.getElementById('auth-confirm-box');
  if (form) form.classList.add('hidden');
  if (confirmBox) confirmBox.classList.remove('hidden');
}

function updateResendButtonTimer() {
  const btn = document.getElementById('btn-resend-confirm');
  if (!btn) return;
  const leftSec = Math.ceil((resendCooldownUntil - Date.now()) / 1000);
  if (leftSec > 0) {
    btn.disabled = true;
    btn.textContent = `⏳ Újraküldés (${leftSec} mp)`;
  } else {
    clearInterval(resendInterval);
    btn.disabled = false;
    btn.textContent = '🔄 Megerősítő levél újraküldése';
  }
}

async function handleResendConfirmation() {
  if (!pendingConfirmEmail || Date.now() < resendCooldownUntil) return;
  const btn = document.getElementById('btn-resend-confirm');
  if (btn) btn.disabled = true;

  try {
    const redirectUrl = window.location.origin + window.location.pathname;
    const { error } = await sb.auth.resend({
      type: 'signup',
      email: pendingConfirmEmail,
      options: { emailRedirectTo: redirectUrl }
    });
    if (error) throw error;

    resendCooldownUntil = Date.now() + 60000;
    clearInterval(resendInterval);
    updateResendButtonTimer();
    resendInterval = setInterval(updateResendButtonTimer, 1000);
    showToast('Megerősítő levél újra elküldve! Nézd meg a Spam mappát is.');
  } catch (err) {
    showToast(translateError(err), 'error');
    if (btn) btn.disabled = false;
  }
}

async function handleAuth(e) {
  e.preventDefault();
  const email = document.getElementById('auth-email').value.trim();
  const password = document.getElementById('auth-password').value;
  const btn = document.getElementById('auth-submit');
  btn.disabled = true;

  try {
    const redirectUrl = window.location.origin + window.location.pathname;
    const res = authMode === 'login'
      ? await sb.auth.signInWithPassword({ email, password })
      : await sb.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: redirectUrl }
        });

    if (res.error) throw res.error;

    if (
      authMode === 'register' &&
      res.data?.user &&
      Array.isArray(res.data.user.identities) &&
      res.data.user.identities.length === 0
    ) {
      showToast('Ez az email cím már regisztrálva van! Lépj be, vagy ellenőrizd a postafiókodat.', 'error');
      return;
    }

    if (!res.data.session) {
      showAuthConfirmBox(email);
      showToast('Elküldtük a megerősítő levelet! Nézd meg a Spam mappát is.', 'success');
      return;
    }

    currentUser = res.data.user;
    showToast(authMode === 'login' ? 'Üdv újra!' : 'Sikeres regisztráció!');
    await loadCharacterOrCreate();
  } catch (err) {
    const msg = (err?.message || '').toLowerCase();
    if (msg.includes('email not confirmed')) {
      showAuthConfirmBox(email);
    }
    showToast(translateError(err), 'error');
  } finally {
    btn.disabled = false;
  }
}

async function handleLogout() {
  clearInterval(questInterval);
  clearInterval(workInterval);
  clearInterval(arenaInterval);
  clearInterval(kegInterval);
  clearInterval(notifyInterval);
  clearInterval(bossReadyInterval);
  clearInterval(resendInterval);
  if (typeof clearCombatTimers === 'function') clearCombatTimers();
  if (typeof bossCooldownInterval !== 'undefined') clearInterval(bossCooldownInterval);
  if (tavernBadgeObserver) tavernBadgeObserver.disconnect();
  unreadArenaCount = 0;
  unreadTeamCount = 0;
  lastBossReadyState = null;
  arenaHighlightCutoff = null;
  lastKnownArenaSeenAt = null;
  myDivisionInfo = { division: 'rozsda', arena_rank: null, active_total: 0, is_top1: false };
  playerDivisionMap = {};
  activeTab = 'hero';
  character = null;
  renderArenaBadge();
  renderTeamBadge();
  const tb = document.getElementById('badge-tavern');
  if (tb) tb.classList.add('hidden');
  const rpm = document.getElementById('race-picker-modal');
  if (rpm) rpm.classList.add('hidden');
  document.title = 'Rozsda és Rúna';
  await sb.auth.signOut();
  currentUser = null;
  setAuthMode('login');
  showView('auth');
}

async function loadCharacterOrCreate() {
  const { data, error } = await sb.rpc('sync_character_state');
  if (error) return showToast(translateError(error), 'error');

  if (!data) {
    showView('create');
  } else {
    character = data;
    showView('game');
    try { await sb.rpc('ping_online'); } catch (_) {}
    await refreshMyDivision();
    await refreshServerState();
    renderCharacter();
    renderMyDivisionUi();
    initTavernBadgeWatcher();
    startBossReadyWatcher();
    checkArenaNotifications(true, true);

    if ((!character.race || !character.gender) && typeof openRacePickerModal === 'function') {
      openRacePickerModal();
    }

    clearInterval(notifyInterval);
    const pollMs = 55000 + Math.floor(Math.random() * 15000);
    notifyInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkArenaNotifications(false, true);
      }
    }, pollMs);
  }
}

async function refreshServerState() {
  const { data } = await sb.from('server_state').select('*').eq('id', 1).maybeSingle();
  if (data) {
    serverState = data;
    evaluateServerVersion(data);
    renderKeg();
    if (character) renderTavern();
  }
}

async function switchTab(tab) {
  activeTab = tab;
  ['hero', 'tavern', 'shop', 'team', 'arena', 'hall'].forEach(t => {
    const el = document.getElementById('tab-' + t);
    if (el) el.classList.toggle('hidden', t !== tab);
  });
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  if (tab === 'tavern') refreshServerState();
  if (tab === 'shop' && typeof loadShop === 'function') loadShop();
  if (tab === 'team' && typeof loadTeamTab === 'function') loadTeamTab();
  if (tab === 'arena') {
    if (character) {
      if (unreadArenaCount > 0) {
        arenaHighlightCutoff = lastKnownArenaSeenAt || character.last_arena_seen_at || null;
        await markArenaAsSeen();
      } else {
        try {
          const { data } = await sb.rpc('check_arena_notifications');
          if (data && Number(data.unread_count || 0) > 0) {
            arenaHighlightCutoff = data.last_seen_at || character.last_arena_seen_at || null;
            await markArenaAsSeen();
          } else {
            arenaHighlightCutoff = null;
          }
        } catch (_) {
          arenaHighlightCutoff = null;
        }
      }
    }
    loadArenaAndHall();
  } else {
    checkArenaNotifications(false, false);
  }
  if (tab === 'hall') {
    loadArenaAndHall();
    if (typeof hallSubTab !== 'undefined' && hallSubTab === 'teams' && typeof loadTeamsHall === 'function') {
      loadTeamsHall();
    }
  }
}

// INDÍTÁS
window.addEventListener('DOMContentLoaded', async () => {
  const rawHash = window.location.hash || '';
  const rawSearch = window.location.search || '';
  const isConfirmReturn =
    rawHash.includes('type=signup') ||
    rawHash.includes('access_token=') ||
    rawSearch.includes('code=');
  const hasAuthLinkError = rawHash.includes('error_description=') || rawSearch.includes('error_description=');

  if (rawSearch.includes('v=')) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  document.getElementById('app-version-label').textContent = 'v' + APP_VERSION;
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

  checkDeployAndVersion(true);
  setInterval(() => checkDeployAndVersion(false), 180000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkDeployAndVersion(false);
      checkArenaNotifications(false, false);
      checkBossReadyTick(true);
      updateTavernBadge();
    }
  });

  const { data: { session } } = await sb.auth.getSession();

  if (isConfirmReturn || hasAuthLinkError) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  if (session?.user) {
    currentUser = session.user;
    if (isConfirmReturn) {
      showToast('✅ Email cím sikeresen megerősítve! Üdv a Rozsda és Rúna világában!', 'success');
    }
    await loadCharacterOrCreate();
  } else {
    showView('auth');
    if (hasAuthLinkError) {
      showToast('A megerősítő link lejárt vagy érvénytelen. Próbálj belépni és kérj új levelet!', 'error');
    }
  }
});