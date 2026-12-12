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