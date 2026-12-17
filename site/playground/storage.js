// Storage can be blocked or hold stale values: the playground works without it.

export const STORAGE_KEY = 'moteflux:playground';

export function store(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function load(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? {};
  } catch {
    return {};
  }
}

export function forget(key) {
  try {
    localStorage.removeItem(key);
  } catch {}
}
