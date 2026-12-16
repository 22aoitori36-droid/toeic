#!/usr/bin/env python3
"""Part 7 の evidence（本文の根拠フレーズ）を検証する。

js/quiz.js の findEvidenceParagraph と同じ規則:
  evidence は、その資料の本文（全文書を \\n で分けた空でない1行 = 1段落）の
  うち「ちょうど1段落」に含まれていなければならない。
  0段落 → 本文に無い / 2段落以上 → 曖昧。どちらもアプリでは「本文全体を見る」に落ちる。

使い方:  python scripts/check_part7_evidence.py        # 不正があれば exit 1
         python scripts/check_part7_evidence.py -v     # 未指定の設問も一覧表示
"""
import json, sys, pathlib

path = pathlib.Path(__file__).resolve().parent.parent / 'data' / 'part7.json'
data = json.loads(path.read_text(encoding='utf-8'))
verbose = '-v' in sys.argv
bad, total, have = [], 0, 0
for s in data:
    paras = [t.strip() for p in s['passages'] for t in p['text'].split('\n') if t.strip()]
    for i, q in enumerate(s['questions'], 1):
        total += 1
        ev = q.get('evidence')
        if ev is None:
            if verbose: print(f'  none  {s["id"]}-{i}')
            continue
        have += 1
        n = sum(ev.strip() in p for p in paras)
        if not isinstance(ev, str) or not ev.strip() or n != 1:
            bad.append(f'{s["id"]}-{i}: 一致段落 {n} 件: {ev!r}')
print(f'evidence 指定 {have}/{total} 問')
for b in bad: print('NG', b)
sys.exit(1 if bad else 0)
