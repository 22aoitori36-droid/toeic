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
export function speak(text, { rate, lang = 'en-US' } = {}) {
  return new Promise(resolve => {
    if (!synth) return resolve(false);
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = rate ?? getSettings().rate;
    const v = pickVoice(lang);
    if (v) u.voice = v;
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
