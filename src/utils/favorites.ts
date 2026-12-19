const KEY = 'outfit_zone_favorites_v1';

/** Product ids the shopper hearted, newest first. */
export function getFavorites(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function isFavorite(productId: string): boolean {
  return getFavorites().includes(productId);
}

/** Adds or removes a product and returns the new state. */
export function toggleFavorite(productId: string): boolean {
  const current = getFavorites();
  const exists = current.includes(productId);
  const next = exists ? current.filter((id) => id !== productId) : [productId, ...current];
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage unavailable: the heart still flips for this render
  }
  window.dispatchEvent(new CustomEvent('oz-favorites-changed'));
  return !exists;
}
