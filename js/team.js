let teamState = null;
let bossCooldownInterval = null;
let hallSubTab = 'heroes';

function formatCountdownLong(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const min = Math.floor((totalSec % 3600) / 60);
  const sec = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

async function loadTeamTab() {
  if (!sb || !character) return;
  try {
    const { data, error } = await sb.rpc('get_team_state');
    if (error) throw error;
    teamState = data;

    // Frissítjük a Csapat jelvényt a valós meghívó + láda szám alapján
    const badgeTotal = (data.incoming_invites?.length || 0) + (data.unclaimed_chests?.length || 0);
    unreadTeamCount = badgeTotal;
    renderTeamBadge();

    renderTeamTab();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

function startTeamCooldownTimers() {
  clearInterval(bossCooldownInterval);
  if (!teamState) return;

  const tick = () => {
    let keep = false;

    const atkBtn = document.getElementById('btn-attack-boss');
    const cdText = document.getElementById('boss-cd-text');
    if (atkBtn) {
      const cdMs = teamState.boss_cooldown_until
        ? (new Date(teamState.boss_cooldown_until).getTime() - Date.now())
        : 0;
      if (cdMs > 0) {
        atkBtn.disabled = true;
        atkBtn.textContent = `⏳ Pihenőidő (${formatCountdownLong(cdMs)})`;
        if (cdText) cdText.textContent = `Következő ütés: ${formatCountdownLong(cdMs)}`;
        keep = true;
      } else {
        atkBtn.disabled = false;
        atkBtn.textContent = '⚔️ Csapat-Boss megtámadása';
        if (cdText) cdText.textContent = 'Harckész! (1 óra pihenőidő ütés után)';
      }
    }

    const joinCdEl = document.getElementById('team-join-cd-timer');
    if (joinCdEl && teamState.team_join_cooldown_until) {
      const jMs = new Date(teamState.team_join_cooldown_until).getTime() - Date.now();
      if (jMs > 0) {
        joinCdEl.textContent = formatCountdownLong(jMs);
        keep = true;
      } else {
        joinCdEl.textContent = 'Lejárt – frissíts!';
      }
    }

    return keep;
  };

  if (tick()) {
    bossCooldownInterval = setInterval(() => {
      if (!tick()) clearInterval(bossCooldownInterval);
    }, 500);
  }
}

function renderChestsBannerHtml(chests, epicChance) {
  if (!chests || chests.length === 0) return '';
  return `
    <div class="team-chests-banner">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <strong style="color:#fde047; font-size:15px;">🎁 Átvehető Boss-ládák (${chests.length} db)</strong>
        <span style="font-size:12px; color:#d8b4fe;">Jelenlegi Epikus esélyed: <strong>${epicChance}%</strong></span>
      </div>
      <div style="font-size:12px; color:var(--muted); margin-top:4px;">
        Minden láda fix aranyat + 1 💎 Szilánkot ad, plusz esélyt Epikus (10% + pech-védelem) vagy Ritka (30%) tárgyra. Nyitáshoz min. 1 szabad hely kell a Tárhelyedben!
      </div>
      ${chests.map(c => `
        <div class="chest-row">
          <div>
            <strong style="color:#fff;">👹 Szint ${c.boss_level} – ${escapeHtml(c.boss_name)}</strong>
            <div style="font-size:12px; color:var(--muted);">Csapat: ${escapeHtml(c.team_name)}</div>
          </div>
          <button class="btn-rune" onclick="handleClaimBossChest('${c.id}')">🎁 Zsákmány átvétele</button>
        </div>
      `).join('')}
    </div>
  `;
}

function renderTeamTab() {
  const root = document.getElementById('team-content');
  if (!root || !teamState) return;

  const chestsHtml = renderChestsBannerHtml(teamState.unclaimed_chests, teamState.boss_epic_chance ?? 10);
  const joinCdMs = teamState.team_join_cooldown_until
    ? (new Date(teamState.team_join_cooldown_until).getTime() - Date.now())
    : 0;
  const onJoinCd = joinCdMs > 0;

  // 1. HA NINCS CSAPATBAN
  if (!teamState.team) {
    const invites = teamState.incoming_invites || [];
    const canAffordCreate = (character?.rune_shards ?? 0) >= 1 && !onJoinCd;

    root.innerHTML = `
      ${chestsHtml}

      ${onJoinCd ? `
        <div class="cooldown-banner" style="margin-bottom:16px;">
          <span>⏳ Csapatváltási pihenőidő (24 óra) – új csapathoz csatlakozás / alapítás eddig nem lehetséges:</span>
          <strong id="team-join-cd-timer" style="font-family:'Cinzel', serif; font-size:20px; color:var(--gold);">${formatCountdownLong(joinCdMs)}</strong>
        </div>
      ` : ''}

      <div class="team-two-col" style="margin-top:0;">
        <div class="panel">
          <h3 style="color:var(--gold); margin-bottom:8px;">🏰 Új Csapat Alapítása</h3>
          <p style="font-size:13px; color:var(--muted); margin-bottom:14px;">
            Alapíts <strong>4 fős</strong> csapatot, győzzétek le együtt az 5 szintenként erősödő Csapat-Bossokat, és szerezzetek <strong>Epikus</strong> felszerelést!
          </p>
          <div class="form-group">
            <label>Csapat neve (3–24 karakter)</label>
            <input id="create-team-name" type="text" minlength="3" maxlength="24" placeholder="Pl. Rozsdás Falka" />
          </div>
          <button class="btn-rune" style="width:100%;" ${canAffordCreate ? '' : 'disabled'} onclick="handleCreateTeam()">
            🏰 Csapat alapítása (1 💎 Szilánk)
          </button>
          <div style="font-size:12px; color:var(--muted); margin-top:8px;">
            Jelenlegi Epikus esélyed boss-ládából: <strong style="color:#d8b4fe;">${teamState.boss_epic_chance ?? 10}%</strong>
          </div>
        </div>

        <div class="panel">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <h3 style="color:var(--rune);">✉️ Bejövő meghívók (${invites.length})</h3>
            <button class="btn-ghost" style="padding:5px 10px; font-size:12px;" onclick="loadTeamTab()">🔄 Frissítés</button>
          </div>
          ${invites.length === 0
            ? `<div style="color:var(--muted); font-size:13px; padding:14px 0;">Jelenleg nincs függőben lévő csapatmeghívód. Kérd meg a csapatkapitányt, hogy hívjon meg a karakterneved alapján!</div>`
            : invites.map(inv => `
              <div class="team-member-row">
                <div>
                  <strong style="color:var(--gold);">${escapeHtml(inv.team_name)}</strong>
                  <div style="font-size:12px; color:var(--muted);">
                    Meghívó: ${escapeHtml(inv.inviter_name)} • Tagok: ${inv.member_count}/4 • Boss: Szint ${inv.boss_level}
                  </div>
                </div>
                <div style="display:flex; gap:6px;">
                  <button class="btn-rune" style="padding:6px 10px; font-size:12px;" ${onJoinCd ? 'disabled' : ''} onclick="handleRespondInvite('${inv.id}', true)">✅ Elfogad</button>
                  <button class="btn-ghost" style="padding:6px 10px; font-size:12px;" onclick="handleRespondInvite('${inv.id}', false)">❌ Elutasít</button>
                </div>
              </div>
            `).join('')
          }
        </div>
      </div>
    `;
    startTeamCooldownTimers();
    return;
  }

  // 2. HA CSAPATBAN VAN
  const t = teamState.team;
  const members = teamState.members || [];
  const summary = teamState.boss_summary || [];
  const logs = teamState.boss_logs || [];
  const msgs = teamState.messages || [];
  const outInvites = teamState.outgoing_invites || [];
  const freePlayers = teamState.free_players || [];
  const isLeader = !!teamState.is_leader;

  const hpPct = Math.max(0, Math.min(100, (t.boss_hp / Math.max(1, t.boss_max_hp)) * 100));

  root.innerHTML = `
    ${chestsHtml}

    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
      <div>
        <h3 style="color:var(--gold); font-size:20px;">🏰 ${escapeHtml(t.name)} <span style="font-size:13px; color:var(--muted); font-weight:400;">(${members.length} / 4 fő • Legyőzött bossok: ${t.bosses_killed})</span></h3>
        <div style="font-size:12px; color:var(--muted);">
          Epikus esélyed a következő ládából: <strong style="color:#d8b4fe;">${teamState.boss_epic_chance ?? 10}%</strong> (+2% minden nem-epikus nyitás után)
        </div>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button class="btn-ghost" style="padding:7px 12px; font-size:13px;" onclick="loadTeamTab()">🔄 Frissítés</button>
        <button class="btn-ghost" style="padding:7px 12px; font-size:13px; color:#fca5a5;" onclick="handleLeaveTeam()">🚪 Kilépés</button>
      </div>
    </div>

    <!-- AKTUÁLIS CSAPAT-BOSS -->
    <div class="team-boss-card">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
        <div>
          <span style="font-size:12px; text-transform:uppercase; letter-spacing:0.6px; color:#fca5a5; font-weight:700;">👹 Aktuális Csapat-Boss • Szint ${t.boss_level}</span>
          <h2 style="color:#fff; margin-top:4px; font-size:22px;">${escapeHtml(t.boss_name)}</h2>
        </div>
        <div style="text-align:right; font-size:12px; color:var(--muted);">
          <div>⏰ Magyar éjfélkor 100%-ra gyógyul!</div>
          <div id="boss-cd-text" style="color:var(--rune); font-weight:600; margin-top:2px;">-</div>
        </div>
      </div>

      <div class="boss-hp-bar-wrap">
        <div class="boss-hp-bar-fill" style="width:${hpPct}%;"></div>
        <div class="boss-hp-bar-label">${formatNum(t.boss_hp)} / ${formatNum(t.boss_max_hp)} HP (${hpPct.toFixed(1).replace('.', ',')}%)</div>
      </div>

      ${teamState.already_claimed_current_boss ? `
        <div style="font-size:12px; color:#fde047; margin-bottom:10px;">
          ℹ️ Ebből a boss-szintből (Szint ${t.boss_level}) már vettél át ládát korábban – segíthetsz a csapatnak leütni, de új ládát a következő, még nem zsákmányolt szintről kapsz.
        </div>
      ` : ''}

      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-top:10px;">
        <div style="font-size:12px; color:var(--muted);">
          Legalább <strong>1 támadás</strong> kell a részvételhez. Öléskor minden résztvevő 🎁 ládát kap, és rögtön nyílik a <strong>Szint ${t.boss_level + 5}</strong> boss!
        </div>
        <button id="btn-attack-boss" class="btn-rust" style="padding:10px 20px; font-size:14px;" onclick="handleAttackTeamBoss()">
          ⚔️ Csapat-Boss megtámadása
        </button>
      </div>
    </div>

    <!-- KÉT OSZLOP: BALRA SEBZÉSLOG + CHAT | JOBBRA TAGLISTA + MEGHÍVÓK -->
    <div class="team-two-col">
      <div style="display:flex; flex-direction:column; gap:16px;">
        <div class="panel">
          <h3 style="color:var(--gold); font-size:16px; margin-bottom:10px;">📊 Mai sebzés – ${escapeHtml(t.boss_name)}</h3>
          ${summary.length === 0
            ? `<div style="font-size:13px; color:var(--muted); margin-bottom:12px;">Ma még senki nem támadta meg ezt a bosst.</div>`
            : summary.map((s, i) => `
              <div class="boss-summary-row">
                <span><strong>#${i + 1} ${escapeHtml(s.character_name)}</strong> <span style="color:var(--muted); font-size:12px;">(${s.hits} ütés)</span></span>
                <strong style="color:#fca5a5;">${formatNum(s.total_damage)} sebzés</strong>
              </div>
            `).join('')
          }

          <h4 style="color:var(--rune); font-size:14px; margin:14px 0 8px;">📜 Utolsó támadások</h4>
          <div class="boss-log-list">
            ${logs.length === 0
              ? `<div style="color:var(--muted);">Még nincs csapat-boss harci napló.</div>`
              : logs.map(l => {
                const dt = new Date(l.created_at).toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                return `
                  <div class="boss-log-row">
                    <span>
                      <strong>${escapeHtml(l.character_name)}</strong>
                      <span style="color:var(--muted);">(Szint ${l.boss_level})</span> –
                      <strong style="color:#fca5a5;">${formatNum(l.damage_dealt)}</strong> sebzés
                      ${l.killed_boss ? '<span style="color:#fde047; font-weight:700;">🏆 VÉGZETES CSAPÁS!</span>' : ''}
                    </span>
                    <span style="color:var(--muted); font-size:12px;">${dt}</span>
                  </div>
                `;
              }).join('')
            }
          </div>
        </div>

        <div class="panel">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <h3 style="color:var(--rune); font-size:16px;">💬 Csapat-üzenőfal</h3>
            <button class="btn-ghost" style="padding:4px 10px; font-size:12px;" onclick="loadTeamTab()">🔄 Frissítés</button>
          </div>
          <div id="team-chat-box" class="team-chat-box">
            ${msgs.length === 0
              ? `<div style="color:var(--muted);">Még nincs üzenet. Írj egy biztatót a csapatnak!</div>`
              : msgs.map(m => {
                const tm = new Date(m.created_at).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' });
                return `
                  <div class="chat-msg">
                    <span class="chat-msg-time">[${tm}]</span>
                    <strong style="color:${m.character_id === character.id ? 'var(--gold)' : 'var(--rune)'};">${escapeHtml(m.character_name)}:</strong>
                    <span>${escapeHtml(m.message)}</span>
                  </div>
                `;
              }).join('')
            }
          </div>
          <form class="team-chat-form" onsubmit="handleSendTeamMessage(event)">
            <input id="team-chat-input" type="text" maxlength="250" placeholder="Üzenet a csapatnak..." />
            <button type="submit" class="btn-rune" style="padding:8px 14px; font-size:13px;">Küldés</button>
          </form>
        </div>
      </div>

      <div class="panel">
        <h3 style="color:var(--gold); font-size:16px; margin-bottom:10px;">👥 Tagok (${members.length} / 4)</h3>
        ${members.map(m => `
          <div class="team-member-row ${m.is_leader ? 'is-leader' : ''}">
            <div style="cursor:pointer;" onclick="inspectPlayer('${m.id}')" title="Statok és felszerelés megtekintése">
              <div>
                ${m.is_online ? '<span class="online-dot" title="Online"></span>' : ''}
                <strong>${escapeHtml(m.name)}</strong>
                ${m.is_leader ? '<span style="color:var(--gold); font-size:12px; margin-left:4px;">👑 Kapitány</span>' : ''}
              </div>
              <div style="font-size:12px; color:var(--muted);">
                ${CLASS_ICONS[m.class] || ''} ${escapeHtml(m.class)} • Szint ${m.level} • 🏆 ${formatNum(m.arena_points)}
              </div>
            </div>
            ${(isLeader && m.id !== character.id) ? `
              <div style="display:flex; gap:4px;">
                <button class="btn-ghost" style="padding:4px 8px; font-size:11px;" title="Kapitányság átadása" onclick="handleTransferLeader('${m.id}', '${escapeHtml(m.name)}')">👑</button>
                <button class="btn-ghost" style="padding:4px 8px; font-size:11px; color:#fca5a5;" title="Tag kirúgása" onclick="handleKickMember('${m.id}', '${escapeHtml(m.name)}')">Kirúg</button>
              </div>
            ` : ''}
          </div>
        `).join('')}

        ${isLeader ? `
          <div style="margin-top:16px; padding-top:14px; border-top:1px solid var(--border);">
            <h4 style="color:var(--rune); font-size:14px; margin-bottom:6px;">✉️ Játékos meghívása</h4>
            ${members.length >= 4
              ? `<div style="font-size:12px; color:var(--muted);">A csapat megtelt (4/4 fő).</div>`
              : `
                <div class="team-invite-bar">
                  <input id="invite-player-name" type="text" placeholder="Karakternév beírása..." />
                  <button class="btn-rune" style="padding:8px 14px; font-size:13px;" onclick="handleInvitePlayer()">Meghívás</button>
                </div>
                ${freePlayers.length > 0 ? `
                  <div class="team-invite-bar" style="margin-top:8px;">
                    <select id="invite-player-select" onchange="if (this.value) document.getElementById('invite-player-name').value = this.value;">
                      <option value="">-- Vagy válassz szabad játékost --</option>
                      ${freePlayers.map(fp => `
                        <option value="${escapeHtml(fp.name)}" ${fp.on_cooldown ? 'disabled' : ''}>
                          ${escapeHtml(fp.name)} (${fp.class}, Szint ${fp.level})${fp.on_cooldown ? ' [24ó pihenő]' : ''}
                        </option>
                      `).join('')}
                    </select>
                  </div>
                ` : ''}
              `
            }

            ${outInvites.length > 0 ? `
              <div style="margin-top:14px;">
                <div style="font-size:12px; color:var(--muted); margin-bottom:6px;">Függőben lévő meghívók:</div>
                ${outInvites.map(oi => `
                  <div class="boss-summary-row">
                    <span><strong>${escapeHtml(oi.invitee_name)}</strong> <span style="color:var(--muted); font-size:12px;">(Szint ${oi.invitee_level})</span></span>
                    <button class="btn-ghost" style="padding:3px 8px; font-size:11px;" onclick="handleCancelInvite('${oi.id}')">Visszavon</button>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        ` : ''}
      </div>
    </div>
  `;

  const chatBox = document.getElementById('team-chat-box');
  if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;

  startTeamCooldownTimers();
}

async function handleCreateTeam() {
  const inp = document.getElementById('create-team-name');
  const name = inp ? inp.value.trim() : '';
  if (name.length < 3) return showToast('A csapat neve legalább 3 karakter legyen!', 'error');

  try {
    const { data, error } = await sb.rpc('create_team', { p_name: name });
    if (error) throw error;
    character = data;
    showToast(`🏰 "${name}" csapat megalapítva! (-1 💎)`);
    renderCharacter();
    await loadTeamTab();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

async function handleInvitePlayer() {
  const inp = document.getElementById('invite-player-name');
  const name = inp ? inp.value.trim() : '';
  if (!name) return showToast('Írd be vagy válaszd ki a meghívandó játékost!', 'error');

  try {
    const { error } = await sb.rpc('invite_to_team', { p_target_name: name });
    if (error) throw error;
    showToast(`✉️ Meghívó elküldve: ${name}`);
    await loadTeamTab();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

async function handleCancelInvite(inviteId) {
  try {
    const { error } = await sb.rpc('cancel_team_invite', { p_invite_id: inviteId });
    if (error) throw error;
    showToast('Meghívó visszavonva.');
    await loadTeamTab();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

async function handleRespondInvite(inviteId, accept) {
  try {
    const { error } = await sb.rpc('respond_team_invite', { p_invite_id: inviteId, p_accept: accept });
    if (error) throw error;
    showToast(accept ? '🏰 Csatlakoztál a csapathoz!' : 'Meghívó elutasítva.');
    const { data: freshChar } = await sb.rpc('sync_character_state');
    if (freshChar) {
      character = freshChar;
      renderCharacter();
    }
    await loadTeamTab();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

async function handleLeaveTeam() {
  if (!confirm('Biztosan kilépsz a csapatból? Kilépés után 24 óráig nem tudsz új csapathoz csatlakozni vagy alapítani!')) return;
  try {
    const { error } = await sb.rpc('leave_team');
    if (error) throw error;
    showToast('Kiléptél a csapatból (24 órás pihenőidő indult).');
    const { data: freshChar } = await sb.rpc('sync_character_state');
    if (freshChar) {
      character = freshChar;
      renderCharacter();
    }
    await loadTeamTab();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

async function handleKickMember(memberId, memberName) {
  if (!confirm(`Biztosan kirúgod ${memberName} játékost a csapatból?`)) return;
  try {
    const { error } = await sb.rpc('kick_team_member', { p_member_id: memberId });
    if (error) throw error;
    showToast(`${memberName} eltávolítva a csapatból.`);
    await loadTeamTab();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

async function handleTransferLeader(memberId, memberName) {
  if (!confirm(`Biztosan átadod a csapatkapitányságot ${memberName} játékosnak?`)) return;
  try {
    const { error } = await sb.rpc('transfer_team_leadership', { p_member_id: memberId });
    if (error) throw error;
    showToast(`👑 ${memberName} lett az új csapatkapitány!`);
    await loadTeamTab();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

async function handleSendTeamMessage(e) {
  e.preventDefault();
  const inp = document.getElementById('team-chat-input');
  const msg = inp ? inp.value.trim() : '';
  if (!msg) return;

  try {
    const { error } = await sb.rpc('send_team_message', { p_message: msg });
    if (error) throw error;
    inp.value = '';
    await loadTeamTab();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

async function handleAttackTeamBoss() {
  const btn = document.getElementById('btn-attack-boss');
  if (btn) btn.disabled = true;

  try {
    const { data, error } = await sb.rpc('attack_team_boss');
    if (error) throw error;

    openCombatModal({ mode: 'boss', ...data });

    const { data: freshChar } = await sb.rpc('sync_character_state');
    if (freshChar) {
      character = freshChar;
      renderCharacter();
    }
    await loadTeamTab();
  } catch (err) {
    showToast(translateError(err), 'error');
    startTeamCooldownTimers();
  }
}

async function handleClaimBossChest(chestId) {
  try {
    const { data, error } = await sb.rpc('claim_boss_chest', { p_chest_id: chestId });
    if (error) throw error;

    const { data: freshChar } = await sb.rpc('sync_character_state');
    if (freshChar) {
      character = freshChar;
      renderCharacter();
    }
    await loadTeamTab();
    openChestRewardModal(data);
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

function openChestRewardModal(res) {
  const body = document.getElementById('chest-modal-body');
  if (!body || !res) return;

  let titleHtml = '';
  let itemHtml = '';

  if (res.drop_type === 'epic' && res.item) {
    const slot = getSlotMeta(res.item.slot);
    titleHtml = `<div style="font-size:28px;">🟣✨</div><h3 style="color:#d8b4fe; margin-top:4px;">EPIKUS ZSÁKMÁNY!</h3>`;
    itemHtml = `
      <div class="item-card rarity-epic" style="text-align:left; margin:12px 0;">
        <div>
          <div class="item-top">
            <span class="item-slot-tag">${slot.icon} ${slot.name}</span>
            <span class="item-q-badge q-high">Q ${res.item.quality}%</span>
          </div>
          <div class="item-name">${escapeHtml(res.item.name)}</div>
          <div class="item-rarity-sub">Epikus • Szint ${res.item.item_level} • ${res.equipped_directly ? 'Azonnal felszerelve!' : 'Bekerült a Tárhelyedbe!'}</div>
          <div class="item-stats-list">${formatItemStatsHtml(res.item)}</div>
        </div>
      </div>
    `;
  } else if (res.drop_type === 'rare' && res.item) {
    const slot = getSlotMeta(res.item.slot);
    titleHtml = `<div style="font-size:28px;">🔵✨</div><h3 style="color:#7dd3fc; margin-top:4px;">RITKA ZSÁKMÁNY!</h3>`;
    itemHtml = `
      <div class="item-card rarity-rare" style="text-align:left; margin:12px 0;">
        <div>
          <div class="item-top">
            <span class="item-slot-tag">${slot.icon} ${slot.name}</span>
            <span class="item-q-badge ${res.item.quality >= 60 ? 'q-high' : ''}">Q ${res.item.quality}%</span>
          </div>
          <div class="item-name">${escapeHtml(res.item.name)}</div>
          <div class="item-rarity-sub">Ritka • Szint ${res.item.item_level} • ${res.equipped_directly ? 'Azonnal felszerelve!' : 'Bekerült a Tárhelyedbe!'}</div>
          <div class="item-stats-list">${formatItemStatsHtml(res.item)}</div>
        </div>
      </div>
    `;
  } else {
    titleHtml = `<div style="font-size:28px;">🪙✨</div><h3 style="color:var(--gold); margin-top:4px;">BŐSÉGES ARANYLÁDA!</h3><div style="font-size:12px; color:var(--muted); margin-top:4px;">Most nem esett tárgy – helyette +50% extra aranyat kaptál!</div>`;
  }

  const pityTxt = res.drop_type === 'epic'
    ? `Epikus esélyed visszaállt alapra: <strong>10%</strong>`
    : `Epikus esélyed tovább nőtt: <strong>${res.prev_epic_chance}% → ${res.next_epic_chance}%</strong>`;

  body.innerHTML = `
    <div style="text-align:center; font-size:12px; color:var(--muted); margin-bottom:10px;">
      👹 Szint ${res.boss_level} – ${escapeHtml(res.boss_name)}
    </div>
    <div class="chest-reward-hero drop-${res.drop_type}">
      ${titleHtml}
      <div style="display:flex; justify-content:center; gap:16px; margin-top:10px; font-size:15px;">
        <strong style="color:var(--gold);">+${formatNum(res.gold_won)} 🪙 Arany</strong>
        <strong style="color:#67e8f9;">+${res.shards_won} 💎 Szilánk</strong>
      </div>
    </div>
    ${itemHtml}
    <div style="text-align:center; font-size:12px; color:#d8b4fe; margin-bottom:14px;">
      ${pityTxt}
    </div>
  `;

  document.getElementById('chest-modal').classList.remove('hidden');
}

function closeChestModal() {
  document.getElementById('chest-modal').classList.add('hidden');
}

// DICSŐSÉG CSARNOKA – HŐSÖK / CSAPATOK AL-FÜL
function switchHallSubTab(sub) {
  hallSubTab = sub;
  const hBtn = document.getElementById('hall-sub-heroes');
  const tBtn = document.getElementById('hall-sub-teams');
  const hWrap = document.getElementById('hall-heroes-wrap');
  const tWrap = document.getElementById('hall-teams-wrap');

  if (hBtn) hBtn.className = sub === 'heroes' ? 'btn-rust' : 'btn-ghost';
  if (tBtn) tBtn.className = sub === 'teams' ? 'btn-rust' : 'btn-ghost';
  if (hWrap) hWrap.classList.toggle('hidden', sub !== 'heroes');
  if (tWrap) tWrap.classList.toggle('hidden', sub !== 'teams');

  if (sub === 'teams') loadTeamsHall();
}

async function loadTeamsHall() {
  const tbody = document.getElementById('hall-teams-list');
  if (!tbody || !sb) return;
  try {
    const { data: teams, error } = await sb.rpc('get_teams_ranking');
    if (error) throw error;

    if (!teams || teams.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:var(--muted); padding:20px;">Még nem alakult csapat a szerveren. Alapítsd meg te az elsőt!</td></tr>`;
      return;
    }

    const myTeamId = character?.team_id || null;
    tbody.innerHTML = teams.map((t, idx) => {
      const mList = (t.members || []).map(m => `${m.is_leader ? '👑 ' : ''}${escapeHtml(m.name)} (${m.level})`).join(' • ');
      const hpPct = Math.round((t.boss_hp / Math.max(1, t.boss_max_hp)) * 100);
      return `
        <tr class="${t.id === myTeamId ? 'me' : ''}">
          <td><strong>#${idx + 1}</strong></td>
          <td>
            <strong style="color:var(--gold);">🏰 ${escapeHtml(t.name)}</strong>
            ${t.id === myTeamId ? '<span style="color:var(--rune); font-size:12px; margin-left:4px;">(Ti)</span>' : ''}
            <div class="hall-team-members">${mList}</div>
          </td>
          <td>${t.member_count} / 4</td>
          <td>
            <strong style="color:#fca5a5;">${t.bosses_killed} ölés</strong>
            <div style="font-size:11px; color:var(--muted);">Aktuális: Szint ${t.boss_level} (${hpPct}% HP)</div>
          </td>
          <td style="color:var(--purple); font-weight:700;">${formatNum(t.total_points)}</td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}
