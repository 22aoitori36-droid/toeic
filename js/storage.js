const PREFIX = 'toeic.';
const SCHEMA = 2;
const LEARNING_KEYS = ['srs', 'flag', 'log', 'wrong', 'genre', 'solved', 'qflag', 'known', 'mock.history', 'mock.progress', 'plan'];
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function load(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    const value = JSON.parse(raw);
    if (Array.isArray(fallback)) return Array.isArray(value) ? value : fallback;
    if (isRecord(fallback)) return isRecord(value) ? value : fallback;
    if (value === null || Array.isArray(value)) return fallback;
    return fallback == null || typeof value === typeof fallback ? value : fallback;
  } catch { return fallback; }
}

export function save(key, value) {
  try {
    const json = JSON.stringify(value);
    if (json === undefined) return false;
    localStorage.setItem(PREFIX + key, json);
    return true;
  } catch { return false; }
}

// fn は新しい値を返す。読み込みから保存までは同期的に行う。
export function update(key, fallback, fn) {
  return save(key, fn(load(key, fallback)));
}

const onlyMarks = value => Object.fromEntries(Object.entries(value).filter(([, mark]) => mark === 1));
const readMarks = key => onlyMarks(load(key, {}));

function setMark(key, id, marked) {
  return update(key, {}, current => {
    const marks = onlyMarks(current);
    if (marked) return { ...marks, [id]: 1 };
    delete marks[id];
    return marks;
  });
}

export const getSolved = () => readMarks('solved');
export const markSolved = id => setMark('solved', id, true);
export const getQuestionFlags = () => readMarks('qflag');
export const setQuestionFlag = (id, marked) => setMark('qflag', id, marked);
export const getKnownWords = () => readMarks('known');
export const setKnownWord = (id, marked) => setMark('known', id, marked);

// 印を切り替えるときだけ反対の印を外し、保存に失敗したら元に戻す。
export function setWordMark(id, key, marked) {
  const setFlag = enabled => update('flag', {}, flags => {
    if (enabled) flags[id] = 1;
    else delete flags[id];
    return flags;
  });
  const setKnown = enabled => setKnownWord(id, enabled);
  const write = key === 'known' ? setKnown : setFlag;
  const opposite = key === 'known' ? setFlag : setKnown;
  const switching = marked && (key === 'known' ? load('flag', {})[id] : getKnownWords()[id]);
  if (switching && !opposite(false)) return false;
  if (write(marked)) return true;
  if (switching) opposite(true);
  return false;
}

export const getInstallGuide = () => ({ dismissed: load('ui.installGuide', {}).dismissed === true });
export const setInstallGuideDismissed = dismissed => save('ui.installGuide', { dismissed: dismissed === true });
export const getLastChoices = () => load('ui.lastChoice', {});
export const saveLastChoice = (id, chosen) => update('ui.lastChoice', {}, cur => ({ ...cur, [id]: chosen }));
export const getSchema = () => load('schema', 1);

function migrate() {
  if (getSchema() >= SCHEMA) return true;
  const wrongIds = Object.keys(load('wrong', {}));
  if (wrongIds.length) {
    const inherited = Object.fromEntries(wrongIds.map(id => [id, 1]));
    if (!save('solved', { ...getSolved(), ...inherited })) return false;
  }
  return save('schema', SCHEMA);
}

function snapshot() {
  const dump = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(PREFIX)) continue;
    const value = localStorage.getItem(key);
    if (value !== null) dump[key] = value;
  }
  return dump;
}

export function exportBackup(date) {
  if (!migrate()) throw new Error('Unable to save storage schema');
  const dump = snapshot();
  if (date) dump[PREFIX + 'settings'] = JSON.stringify({ ...getSettings(), lastBackupDate: date });
  return dump;
}

export function parseBackup(json) {
  const dump = JSON.parse(json);
  if (!isRecord(dump) || Object.entries(dump).some(
    ([key, value]) => !key.startsWith(PREFIX) || typeof value !== 'string'
  )) throw new Error('Invalid backup');
  return dump;
}

function replaceBackup(previous, next) {
  for (const key of Object.keys(previous)) localStorage.removeItem(key);
  for (const [key, value] of Object.entries(next)) localStorage.setItem(key, value);
}

export function restoreBackup(json) {
  const next = parseBackup(json);
  const previous = snapshot();
  try {
    replaceBackup(previous, next);
    if (!migrate()) throw new Error('Unable to migrate backup');
  } catch (error) {
    // 容量不足などで書き込みが途中で失敗した場合は、元の記録に戻す。
    replaceBackup(snapshot(), previous);
    throw error;
  }
}

export function resetLearning() {
  try {
    for (const key of LEARNING_KEYS) localStorage.removeItem(PREFIX + key);
    return true;
  } catch { return false; }
}

migrate();

export const defaultSettings = { theme: 'auto', rate: 0.9, newPerDay: 10, autoSpeak: true };

export function getSettings() {
  return { ...defaultSettings, ...load('settings', {}) };
}

export function setSettings(patch) {
  return update('settings', {}, current => ({ ...defaultSettings, ...current, ...patch }));
}

// 直前のカードに関係する項目だけを更新。他の設問や別タブの更新を巻き戻さない。
export function applyCard(id, date, rating, nextEntry) {
  const changes = [];
  function change(key, field, value) {
    const data = load(key, {});
    const old = data[field];
    if (old !== value) changes.push({ key, field, old, value });
  }
  if (rating === 'exclude') {
    change('flag', id, undefined);
    change('known', id, 1);
  } else {
    change('srs', id, nextEntry);
    const day = load('log', {})[date] ?? {};
    change('log', date, { ...day, vocab: (day.vocab ?? 0) + 1 });
    if (rating === 'unknown') {
      change('known', id, undefined);
      change('flag', id, 1);
    }
  }

  function write({ key, field }, value) {
    return update(key, {}, data => {
      if (value === undefined) delete data[field];
      else data[field] = value;
      return data;
    });
  }
  function commit(from, to) {
    if (changes.some(c => JSON.stringify(load(c.key, {})[c.field]) !== JSON.stringify(c[from]))) return false;
    const written = [];
    for (const c of changes) {
      if (!write(c, c[to])) {
        for (const prev of written.reverse()) write(prev, prev[from]);
        return false;
      }
      written.push(c);
    }
    return true;
  }
  return commit('old', 'value') ? () => commit('value', 'old') : null;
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
  markSolved(id);
  const log = load('log', {});
  const day = log[date] ?? (log[date] = {});
  const [c, n] = day[kind] ?? [0, 0];
  day[kind] = [c + (ok ? 1 : 0), n + 1];
  if (review) day.review = (day.review ?? 0) + 1;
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
