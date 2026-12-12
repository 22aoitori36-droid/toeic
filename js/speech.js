import { getSettings } from './storage.js';

const synth = window.speechSynthesis;
let voices = [];

function loadVoices() {
  if (synth) voices = synth.getVoices().filter(v => v.lang.toLowerCase().startsWith('en'));
}
if (synth) {
  loadVoices();
  synth.addEventListener?.('voiceschanged', loadVoices);
}

function pickVoice(lang) {
  return voices.find(v => v.lang.replace('_', '-') === lang) || voices[0] || null;
}

export const speechSupported = !!synth;

// ボタンのタップから呼ぶこと（iOSの制限）。終了時に resolve する Promise を返す。
export function speak(text, { rate, lang = 'en-US', voice, pitch } = {}) {
  return new Promise(resolve => {
    if (!synth) return resolve(false);
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = rate ?? getSettings().rate;
    const v = voice || pickVoice(lang);
    if (v) u.voice = v;
    if (pitch) u.pitch = pitch;
    u.onend = () => resolve(true);
    u.onerror = () => resolve(false);
    synth.speak(u);
  });
}

export function stopSpeech() {
  synth?.cancel();
}

// 選択肢などを順に読む（間に少し間を置く）
export async function speakSequence(texts, opts = {}) {
  for (const t of texts) {
    const ok = await speak(t, opts);
    if (!ok) return false;
    await new Promise(r => setTimeout(r, 500));
  }
  return true;
}

// ---- 会話の読み上げ（話者ごとに声を変える） ----
const FEMALE = /samantha|karen|victoria|susan|zira|moira|fiona|tessa|allison|ava\b|jenny|aria|serena|kate|catherine|hazel|libby|sonia|natasha|female/i;
const MALE = /alex|daniel|david|mark|fred|aaron|guy\b|george|james|tom\b|oliver|ryan|rishi|arthur|eddy|\bmale/i;

// speakers: [{ name, gender:'female'|'male' }] → 各話者の { voice, pitch }
// 端末に合う声があればそれを使い、なければ声の高さを変えて区別する
export function assignVoices(speakers) {
  const used = new Set();
  return speakers.map((sp, i) => {
    const re = sp.gender === 'female' ? FEMALE : MALE;
    const pool = voices.filter(v => re.test(v.name));
    const fresh = pool.find(v => !used.has(v)) || pool[0];
    let voice = fresh;
    if (!voice) voice = voices.find(v => !used.has(v) && !(sp.gender === 'female' ? MALE : FEMALE).test(v.name)) || voices[i % Math.max(1, voices.length)] || null;
    if (voice) used.add(voice);
    return { voice, pitch: sp.gender === 'female' ? 1.15 : 0.85 };
  });
}

// lines: [{ s: 話者の番号, text }]
export async function speakDialogue(lines, speakers, { rate } = {}) {
  const vs = assignVoices(speakers);
  for (const ln of lines) {
    const { voice, pitch } = vs[ln.s] ?? vs[0];
    const ok = await speak(ln.text, { rate, voice, pitch });
    if (!ok) return false;
    await new Promise(r => setTimeout(r, 350));
  }
  return true;
}
