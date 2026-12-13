const PREFIX = 'toeic.';

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
}

export function save(key, value) {
  localStorage.setItem(PREFIX + key, JSON.stringify(value));
}

export const defaultSettings = { theme: 'auto', rate: 0.9, newPerDay: 10, autoSpeak: true };

export function getSettings() {
  return { ...defaultSettings, ...load('settings', {}) };
}

export function setSettings(patch) {
  save('settings', { ...getSettings(), ...patch });
}

// 学習ログ: { 'YYYY-MM-DD': { vocab: 件数, p5: [正解,解答], ls: [正解,解答] } }
export function logVocab(date) {
  const log = load('log', {});
  const day = log[date] ?? (log[date] = {});
  day.vocab = (day.vocab ?? 0) + 1;
  save('log', log);
}

// kind: 'p5' | 'ls'。日ごとの [正解数, 解答数] と、間違い回数を更新する
export function recordResult(date, kind, id, ok, review = false, genre = null) {
  const log = load('log', {});
  const day = log[date] ?? (log[date] = {});
  const [c, n] = day[kind] ?? [0, 0];
  day[kind] = [c + (ok ? 1 : 0), n + 1];
  save('log', log);
  const wrong = load('wrong', {});
  if (!ok) wrong[id] = (wrong[id] ?? 0) + 1;
  else if (review) delete wrong[id];
  save('wrong', wrong);
  if (genre) {
    const g = load('genre', {});
    const [gc, gn] = g[genre] ?? [0, 0];
    g[genre] = [gc + (ok ? 1 : 0), gn + 1];
    save('genre', g);
  }
}
