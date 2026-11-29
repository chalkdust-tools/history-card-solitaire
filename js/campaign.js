/*
 * 歴史カード・ソリティア v1.0：歴史制覇編（章の定義と進み具合。画面を持たない部分）
 *
 * 5つの章を順に解き進める。章をクリアすると次の章が開く。失敗しても、それまでの進み具合は失わない。
 * 難しさは、年号の手がかり（表示→世紀だけ→隠す）だけに頼らず、カードゲームとしての制約
 * （列の数・空いた列に置けるカード・山札の周回・戻す回数）を少しずつ重ねて上げる。
 * 各章の配りは、規則どおりの手で最後まで並べられることを確かめたものだけ（data/stage_deals.js。
 * 配りごとに解き方を添えてあり、遊ぶ前に js/engine.js の verifyPath でもう一度再生して確かめる）。
 * 進み具合はこの端末のブラウザ（localStorage）にだけ保存する。個人情報は扱わない。
 */
(function (global) {
  "use strict";
  const HCS = (global.HCS = global.HCS || {});

  /*
   * 章の設定。cfg は自由対局の設定と同じ形（set・cols・stack・empty・mode・passes）。undo は「戻す」の回数（null＝制限なし）。
   * 難しさの目安（先を読まない簡易プレイヤーが、解ける配りで最後まで並べられた割合。200配り・年号はすべて知っている前提）：
   *   I 91%　II 74%　III 47%　IV・V 40%（docs/REPORT_v1.0.md）。IV・V はさらに年号の手がかりが減る。
   */
  const STAGES = [
    { n: 1, roman: "I", name: "黎明", lead: "年号を手がかりに、四つの地域の歴史をひもとく。",
      cfg: { set: "proto", cols: 5, stack: "suit", empty: "free", mode: "year", passes: "inf" }, undo: null },
    { n: 2, roman: "II", name: "興隆", lead: "空いた列に置けるのは起点札だけ。歴史の終わりから組み立てる。",
      cfg: { set: "proto40", cols: 5, stack: "suit", empty: "king", mode: "year", passes: "inf" }, undo: null },
    { n: 3, roman: "III", name: "激動", lead: "列は六つ、山札は三周まで。戻せるのは十回。",
      cfg: { set: "proto40", cols: 6, stack: "suit", empty: "free", mode: "year", passes: "2" }, undo: 10 },
    { n: 4, roman: "IV", name: "混迷", lead: "年号は世紀しか分からない。空いた列は起点札だけ、戻せるのは五回。",
      cfg: { set: "proto40", cols: 6, stack: "suit", empty: "king", mode: "century", passes: "2" }, undo: 5 },
    { n: 5, roman: "V", name: "制覇", lead: "年号は伏せられ、戻せるのは三回。最後の章。",
      cfg: { set: "proto40", cols: 6, stack: "suit", empty: "king", mode: "none", passes: "2" }, undo: 3 },
  ];
  const N = STAGES.length;
  const STORE = "hcs_campaign_v1";

  function fresh() {
    return { v: 1, cleared: {}, deal: {}, conquered: null };
  }
  const isCount = (x) => Number.isInteger(x) && x >= 0 && x < 1e7;
  const isMs = (x) => typeof x === "number" && isFinite(x) && x >= 0 && x < 1e10;
  /**
   * 保存してある文字列から進み具合を読む。壊れていたら（JSON でない・形が違う・値がおかしい）、
   * 読める部分だけを残して broken: true を返す。前の章をクリアしていない章のクリアは認めない。
   */
  function parse(raw) {
    if (raw == null || raw === "") return { p: fresh(), broken: false };
    let o;
    try { o = JSON.parse(raw); } catch (e) { return { p: fresh(), broken: true }; }
    if (!o || typeof o !== "object" || Array.isArray(o) || o.v !== 1) return { p: fresh(), broken: true };
    const p = fresh();
    let broken = false;
    const cl = o.cleared && typeof o.cleared === "object" && !Array.isArray(o.cleared) ? o.cleared : (broken = true, {});
    for (const k of Object.keys(cl)) if (!(+k >= 1 && +k <= N && String(+k) === k)) broken = true;
    for (let n = 1; n <= N; n++) {
      const e = cl[n];
      if (e == null) continue;
      const ok = e && typeof e === "object" && isCount(e.moves) && isMs(e.time) && isCount(e.mistakes) && isCount(e.clears) && e.clears >= 1;
      if (!ok || (n > 1 && !p.cleared[n - 1])) { broken = true; continue; }
      p.cleared[n] = { moves: e.moves, time: e.time, mistakes: e.mistakes, clears: e.clears };
    }
    const dl = o.deal && typeof o.deal === "object" && !Array.isArray(o.deal) ? o.deal : (o.deal == null ? {} : (broken = true, {}));
    for (let n = 1; n <= N; n++) {
      if (dl[n] == null) continue;
      if (isCount(dl[n])) p.deal[n] = dl[n]; else broken = true;
    }
    if (o.conquered != null) {
      if (typeof o.conquered === "string" && o.conquered.length < 40 && allCleared(p)) p.conquered = o.conquered;
      else broken = true;
    }
    return { p, broken };
  }
  function serialize(p) {
    return JSON.stringify({ v: 1, cleared: p.cleared, deal: p.deal, conquered: p.conquered });
  }
  function isCleared(p, n) { return !!p.cleared[n]; }
  function isUnlocked(p, n) { return n >= 1 && n <= N && (n === 1 || isCleared(p, n - 1)); }
  function allCleared(p) { return STAGES.every((s) => isCleared(p, s.n)); }
  /** いま挑戦する章：まだクリアしていない最初の章（全部クリアなら最後の章） */
  function currentStage(p) {
    const s = STAGES.find((x) => !isCleared(p, x.n));
    return s ? s.n : N;
  }
  /** 章の状態：locked（未解放）／open（挑戦できる）／cleared（クリア済み） */
  function stateOf(p, n) {
    return isCleared(p, n) ? "cleared" : isUnlocked(p, n) ? "open" : "locked";
  }
  /**
   * 章をクリアしたときの記録。開いていない章は記録しない。
   * 結果：{ ok, first（初めてのクリア）, unlocked（新しく開いた章の番号）, conquered（この記録で全章制覇になった） }
   */
  function recordClear(p, n, res) {
    if (!isUnlocked(p, n)) return { ok: false };
    const first = !isCleared(p, n);
    const prev = p.cleared[n];
    const r = {
      moves: Math.max(0, res.moves | 0), time: Math.max(0, +res.time || 0), mistakes: Math.max(0, res.mistakes | 0),
    };
    p.cleared[n] = prev
      ? { moves: Math.min(prev.moves, r.moves), time: Math.min(prev.time, r.time), mistakes: Math.min(prev.mistakes, r.mistakes), clears: prev.clears + 1 }
      : Object.assign(r, { clears: 1 });
    let conquered = false;
    if (!p.conquered && allCleared(p)) { p.conquered = new Date().toISOString().slice(0, 10); conquered = true; }
    return { ok: true, first, unlocked: first && n < N ? n + 1 : null, conquered };
  }
  /** その章で次に使う配り（配りの一覧の番号） */
  function dealIndex(p, n, count) {
    return count ? (p.deal[n] || 0) % count : 0;
  }
  /** 「別の配りで挑戦」：次の配りへ進める */
  function nextDeal(p, n, count) {
    p.deal[n] = count ? ((p.deal[n] || 0) + 1) % count : 0;
    return p.deal[n];
  }
  function stage(n) { return STAGES[n - 1] || null; }

  HCS.Campaign = { STAGES, N, STORE, fresh, parse, serialize, isCleared, isUnlocked, allCleared, currentStage, stateOf, recordClear, dealIndex, nextDeal, stage };
})(typeof window !== "undefined" ? window : globalThis);
