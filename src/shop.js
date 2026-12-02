// Server-authoritative virtual-coin cosmetics catalog (Cowries, Tokens/Gotis, Board Themes).
// Purchases are purely virtual-coin based (no real money) inside atomic BEGIN IMMEDIATE + idempotent txs.
import { GameError } from './game/engine.js';

export const DEFAULT_OWNED = Object.freeze(['dice:classic', 'tokens:classic', 'boards:classic']);
export const DEFAULT_EQUIPPED = Object.freeze({ dice: 'classic', tokens: 'classic', boards: 'classic' });

export const SHOP_ITEMS = Object.freeze([
  // Cowrie shells (Dice)
  { id: 'dice:classic', category: 'dice', style: 'classic', name: 'Default Ivory', price: 0 },
  { id: 'dice:white_curl', category: 'dice', style: 'white_curl', name: 'White Curl', price: 300 },
  { id: 'dice:wild_walk', category: 'dice', style: 'wild_walk', name: 'Wild Walk', price: 400 },
  { id: 'dice:break_burst', category: 'dice', style: 'break_burst', name: 'Break Burst', price: 500 },
  { id: 'dice:glitter_gleam', category: 'dice', style: 'glitter_gleam', name: 'Glitter Gleam', price: 500 },
  { id: 'dice:leopard_leap', category: 'dice', style: 'leopard_leap', name: 'Leopard Leap', price: 700 },
  { id: 'dice:glossy_glimmer', category: 'dice', style: 'glossy_glimmer', name: 'Glossy Glimmer', price: 800 },

  // Tokens / Gotis
  { id: 'tokens:classic', category: 'tokens', style: 'classic', name: 'Classic Carved', price: 0 },
  { id: 'tokens:royal_lotus', category: 'tokens', style: 'royal_lotus', name: 'Royal Lotus', price: 400 },
  { id: 'tokens:sunburst', category: 'tokens', style: 'sunburst', name: 'Sunburst Crown', price: 600 },
  { id: 'tokens:pearl_gem', category: 'tokens', style: 'pearl_gem', name: 'Pearl Gem', price: 800 },
  { id: 'tokens:imperial', category: 'tokens', style: 'imperial', name: 'Imperial Chakra', price: 1000 },

  // Board themes
  { id: 'boards:classic', category: 'boards', style: 'classic', name: 'Classic Teak', price: 0 },
  { id: 'boards:sandstone', category: 'boards', style: 'sandstone', name: 'Royal Sandstone', price: 500 },
  { id: 'boards:emerald', category: 'boards', style: 'emerald', name: 'Emerald Velvet', price: 700 },
  { id: 'boards:obsidian', category: 'boards', style: 'obsidian', name: 'Midnight Obsidian', price: 900 },
  { id: 'boards:ivory', category: 'boards', style: 'ivory', name: 'Ivory Marble', price: 1200 },
]);

const ITEM_MAP = new Map(SHOP_ITEMS.map((item) => [item.id, item]));

export function parseOwned(raw) {
  const out = new Set(DEFAULT_OWNED);
  try {
    const arr = typeof raw === 'string' && raw ? JSON.parse(raw) : [];
    if (Array.isArray(arr)) {
      for (const id of arr) if (ITEM_MAP.has(id)) out.add(id);
    }
  } catch {
    // ignore malformed column data
  }
  return [...out];
}

export function parseEquipped(raw) {
  const out = { ...DEFAULT_EQUIPPED };
  try {
    const obj = typeof raw === 'string' && raw ? JSON.parse(raw) : {};
    if (obj && typeof obj === 'object') {
      for (const cat of ['dice', 'tokens', 'boards']) {
        if (typeof obj[cat] === 'string' && ITEM_MAP.has(`${cat}:${obj[cat]}`)) {
          out[cat] = obj[cat];
        }
      }
    }
  } catch {
    // ignore malformed column data
  }
  return out;
}

export function buyShopItem(store, playerId, itemId, idempotencyKey = null, cache = null) {
  const item = ITEM_MAP.get(String(itemId ?? ''));
  if (!item) throw new GameError('BAD_ITEM', 'Store item not found');

  const res = store.runIdempotent(idempotencyKey, playerId, 'shop_buy', () => {
    const u = store.get(playerId);
    if (!u) throw new GameError('NO_USER', 'Unknown player');
    const owned = new Set(parseOwned(u.owned_items));
    const equipped = parseEquipped(u.equipped_json);

    if (owned.has(item.id)) {
      equipped[item.category] = item.style;
      store.saveCosmetics(playerId, JSON.stringify([...owned]), JSON.stringify(equipped));
      return { item, alreadyOwned: true, ownedItems: [...owned], equipped };
    }
    if (u.coins < item.price) {
      throw new GameError('NOT_ENOUGH_COINS', `You need ${item.price} coins for ${item.name}`);
    }
    if (item.price > 0) {
      const ok = store.addCoins(playerId, -item.price, 'shop', item.id);
      if (!ok) throw new GameError('NOT_ENOUGH_COINS', `You need ${item.price} coins for ${item.name}`);
    }
    owned.add(item.id);
    equipped[item.category] = item.style;
    const ownedList = [...owned];
    store.saveCosmetics(playerId, JSON.stringify(ownedList), JSON.stringify(equipped));
    return { item, alreadyOwned: false, ownedItems: ownedList, equipped };
  });
  cache?.delPrefix('lb:');
  cache?.del(`u:${playerId}`);
  return res;
}

export function equipShopItem(store, playerId, itemId, cache = null) {
  const item = ITEM_MAP.get(String(itemId ?? ''));
  if (!item) throw new GameError('BAD_ITEM', 'Store item not found');
  const u = store.get(playerId);
  if (!u) throw new GameError('NO_USER', 'Unknown player');
  const owned = new Set(parseOwned(u.owned_items));
  if (!owned.has(item.id)) {
    throw new GameError('NOT_OWNED', `Unlock ${item.name} in the Store first`);
  }
  const equipped = parseEquipped(u.equipped_json);
  equipped[item.category] = item.style;
  store.saveCosmetics(playerId, JSON.stringify([...owned]), JSON.stringify(equipped));
  cache?.del(`u:${playerId}`);
  return { item, ownedItems: [...owned], equipped };
}
