function getSlotMeta(slotKey) {
  return GEAR_SLOTS.find(s => s.key === slotKey) || { key: slotKey, name: slotKey, icon: '🎒' };
}

function formatItemStatsHtml(item) {
  const lines = [];
  if (item.bonus_dmg > 0) {
    lines.push(`<div class="item-stat-main-bonus">⚔️ +${formatNum(item.bonus_dmg)} Alap sebzés</div>`);
  }
  if (item.bonus_hp > 0) {
    lines.push(`<div class="item-stat-hp-bonus">❤️ +${formatNum(item.bonus_hp)} Max HP</div>`);
  }
  const st = item.stats || {};
  STAT_LABELS.forEach(s => {
    if (st[s.key] > 0) {
      lines.push(`<div>+${formatNum(st[s.key])} <span style="color:var(--muted);">${s.name}</span></div>`);
    }
  });
  return lines.join('');
}

function renderGearAndInventory() {
  if (!character) return;
  const eq = (character.equipment && typeof character.equipment === 'object') ? character.equipment : {};
  const inv = Array.isArray(character.inventory) ? character.inventory : [];
  const stats = calcHeroCombatStats(character);

  // Quality küszöb sáv
  const qMeterEl = document.getElementById('quality-meter');
  if (qMeterEl) {
    const pctBar = Math.min(100, Math.round((stats.totalQuality / 500) * 100));
    const nextStep = QUALITY_THRESHOLDS.find(t => stats.totalQuality < t.min);
    const nextTxt = nextStep
      ? `Következő szint: <strong>${nextStep.min}</strong> (+${nextStep.pct}%)`
      : `<strong style="color:#fde047;">Max küszöb elérve!</strong>`;

    qMeterEl.innerHTML = `
      <div class="quality-meter-head">
        <span>✨ Össz-Quality: <strong style="color:#fff;">${stats.totalQuality} / 500</strong>
          ${stats.qualityBonusPct > 0
            ? `<span style="color:#fde047; font-weight:700; margin-left:6px;">(+${stats.qualityBonusPct}% HP & Sebzés)</span>`
            : `<span style="color:var(--muted); margin-left:6px;">(Nincs aktív bónusz)</span>`}
        </span>
        <span style="font-size:12px; color:var(--muted);">${nextTxt}</span>
      </div>
      <div class="quality-bar-wrap">
        <div class="quality-bar-fill" style="width:${pctBar}%;"></div>
      </div>
      <div class="quality-steps">
        ${QUALITY_THRESHOLDS.map(t => `
          <span class="q-step-pill ${stats.totalQuality >= t.min ? 'reached' : ''}">
            ${t.min}+ → +${t.pct}%
          </span>
        `).join('')}
      </div>
    `;
  }

  // 5 felszereléshely
  const equipEl = document.getElementById('equipment-grid');
  if (equipEl) {
    equipEl.innerHTML = GEAR_SLOTS.map(slot => {
      const item = eq[slot.key];
      if (!item) {
        return `
          <div class="item-card empty-slot">
            <div style="font-size:24px; opacity:0.5;">${slot.icon}</div>
            <div><strong>${slot.name}</strong></div>
            <div>Üres hely</div>
          </div>
        `;
      }
      const qHigh = item.quality >= 60;
      return `
        <div class="item-card rarity-${item.rarity || 'common'}">
          <div>
            <div class="item-top">
              <span class="item-slot-tag">${slot.icon} ${slot.name}</span>
              <span class="item-q-badge ${qHigh ? 'q-high' : ''}">Q ${item.quality}%</span>
            </div>
            <div class="item-name">${escapeHtml(item.name)}</div>
            <div class="item-rarity-sub">${RARITY_LABELS[item.rarity] || 'Közönséges'} • Szint ${item.item_level || 1}</div>
            <div class="item-stats-list">${formatItemStatsHtml(item)}</div>
          </div>
          <div class="item-actions">
            <button class="btn-ghost" onclick="handleUnequipItem('${slot.key}')">⬇️ Levesz</button>
          </div>
        </div>
      `;
    }).join('');
  }

  // 6 slotos Tárhely
  const invCountEl = document.getElementById('inv-count');
  if (invCountEl) invCountEl.textContent = `${inv.length} / 6`;

  const invEl = document.getElementById('inventory-grid');
  if (invEl) {
    const cards = [];
    for (let i = 0; i < 6; i++) {
      const item = inv[i];
      if (!item) {
        cards.push(`
          <div class="item-card empty-slot" style="min-height:120px;">
            <div style="opacity:0.45;">Üres tárhely (#${i + 1})</div>
          </div>
        `);
      } else {
        const slot = getSlotMeta(item.slot);
        const qHigh = item.quality >= 60;
        const sellVal = item.sell_price || Math.max(1, Math.floor((item.price || 100) * 0.25));
        const hasEquipped = eq[item.slot] && typeof eq[item.slot] === 'object';
        cards.push(`
          <div class="item-card rarity-${item.rarity || 'common'}">
            <div>
              <div class="item-top">
                <span class="item-slot-tag">${slot.icon} ${slot.name}</span>
                <span class="item-q-badge ${qHigh ? 'q-high' : ''}">Q ${item.quality}%</span>
              </div>
              <div class="item-name">${escapeHtml(item.name)}</div>
              <div class="item-rarity-sub">${RARITY_LABELS[item.rarity] || 'Közönséges'} • Szint ${item.item_level || 1}</div>
              <div class="item-stats-list">${formatItemStatsHtml(item)}</div>
            </div>
            <div class="item-actions">
              <button class="btn-rune" onclick="handleEquipItem(${i})">${hasEquipped ? '🔄 Csere' : '⬆️ Felvesz'}</button>
              <button class="btn-ghost" onclick="handleSellItem(${i}, ${sellVal})">🪙 +${formatNum(sellVal)}</button>
            </div>
          </div>
        `);
      }
    }
    invEl.innerHTML = cards.join('');
  }
}

async function loadShop() {
  if (!character) return;
  try {
    const { data, error } = await sb.rpc('get_shop');
    if (error) throw error;
    if (data) {
      character = data;
      renderCharacter();
      renderShop();
    }
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

function renderShop() {
  if (!character) return;
  const offers = Array.isArray(character.shop_offers) ? character.shop_offers : [];
  const grid = document.getElementById('shop-grid');
  const rerollBtn = document.getElementById('btn-shop-reroll');
  if (rerollBtn) rerollBtn.disabled = (character.rune_shards ?? 0) < 1;

  if (!grid) return;
  if (offers.length === 0) {
    grid.innerHTML = `<div style="color:var(--muted);">A kereskedő épp kipakolja a portékáját...</div>`;
    return;
  }

  const eq = (character.equipment && typeof character.equipment === 'object') ? character.equipment : {};

  grid.innerHTML = offers.map((item, idx) => {
    const slot = getSlotMeta(item.slot);
    const isSold = !!item.sold;
    const isLocked = !!item.locked;
    const canAfford = character.gold >= (item.price || 0);
    const qHigh = item.quality >= 60;
    const equippedItem = eq[item.slot];
    const diffQuality = equippedItem ? (item.quality - equippedItem.quality) : null;
    const qDiffHtml = equippedItem
      ? `<span style="font-size:11px; color:${diffQuality > 0 ? '#86efac' : diffQuality < 0 ? '#fca5a5' : 'var(--muted)'};">(${diffQuality > 0 ? '+' : ''}${diffQuality} Q a jelenlegihez képest)</span>`
      : `<span style="font-size:11px; color:#86efac;">(Üres helyre kerül!)</span>`;

    return `
      <div class="item-card rarity-${item.rarity || 'common'} ${isSold ? 'is-sold' : ''} ${isLocked ? 'is-locked' : ''}">
        <div>
          <div class="item-top">
            <span class="item-slot-tag">${slot.icon} ${slot.name} ${isLocked ? '🔒' : ''}</span>
            <span class="item-q-badge ${qHigh ? 'q-high' : ''}">Q ${item.quality}%</span>
          </div>
          <div class="item-name">${escapeHtml(item.name)}</div>
          <div class="item-rarity-sub">${RARITY_LABELS[item.rarity] || 'Közönséges'} • Szint ${item.item_level || 1}</div>
          <div style="margin-top:4px;">${qDiffHtml}</div>
          <div class="item-stats-list">${formatItemStatsHtml(item)}</div>
        </div>

        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; padding-top:8px; border-top:1px solid var(--border); font-size:13px;">
            <span style="color:var(--muted);">Ár:</span>
            <strong style="color:var(--gold);">🪙 ${formatNum(item.price)}</strong>
          </div>
          ${isSold
            ? `<button class="btn-ghost" style="width:100%;" disabled>✅ Megvásárolva</button>`
            : `<div class="item-actions">
                <button class="btn-rust" ${canAfford ? '' : 'disabled'} onclick="handleBuyShopItem(${idx})">🛒 Megveszem</button>
                <button class="btn-ghost" style="flex:0 0 auto;" onclick="handleToggleLockShop(${idx})" title="Lefoglalás éjfélre / pörgetésre">
                  ${isLocked ? '🔓 Felold' : '🔒 Lefoglal'}
                </button>
              </div>`
          }
        </div>
      </div>
    `;
  }).join('');
}

async function handleBuyShopItem(idx) {
  try {
    const { data, error } = await sb.rpc('buy_shop_item', { p_slot_index: idx });
    if (error) throw error;
    character = data;
    showToast('Tárgy megvásárolva!');
    renderCharacter();
    renderShop();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

async function handleToggleLockShop(idx) {
  try {
    const { data, error } = await sb.rpc('toggle_lock_shop_item', { p_slot_index: idx });
    if (error) throw error;
    character = data;
    renderShop();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

async function handleRefreshShop() {
  const btn = document.getElementById('btn-shop-reroll');
  if (btn) btn.disabled = true;
  try {
    const { data, error } = await sb.rpc('refresh_shop_with_shard');
    if (error) throw error;
    character = data;
    showToast('Új kínálat érkezett a Boltba! (-1 💎)');
    renderCharacter();
    renderShop();
  } catch (err) {
    showToast(translateError(err), 'error');
    renderShop();
  }
}

async function handleEquipItem(invIdx) {
  try {
    const { data, error } = await sb.rpc('equip_item', { p_inv_index: invIdx });
    if (error) throw error;
    character = data;
    renderCharacter();
    renderShop();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

async function handleUnequipItem(slotKey) {
  try {
    const { data, error } = await sb.rpc('unequip_item', { p_slot: slotKey });
    if (error) throw error;
    character = data;
    renderCharacter();
    renderShop();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}

async function handleSellItem(invIdx, sellVal) {
  if (!confirm(`Biztosan eladod ezt a tárgyat ${formatNum(sellVal)} aranyért?`)) return;
  try {
    const { data, error } = await sb.rpc('sell_inventory_item', { p_inv_index: invIdx });
    if (error) throw error;
    character = data;
    showToast(`Tárgy eladva (+${formatNum(sellVal)} arany)!`);
    renderCharacter();
    renderShop();
  } catch (err) {
    showToast(translateError(err), 'error');
  }
}
