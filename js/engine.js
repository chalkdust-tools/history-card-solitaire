/*
 * 歴史カード・ソリティア：ゲームの規則（画面を持たない部分）
 *
 * クロンダイク型のソリティア。トランプの「数字」を「年」、「マーク」を「地域」に置き換えている。
 *  - カードは4つの組（スート）。赤＝日本・中国朝鮮、黒＝ヨーロッパ・世界各地。
 *  - 場札（5列）：表向きのカードを、色の違う「より新しい出来事」のカードの上に重ねられる（同年は可）。
 *  - 年表（4組）：組ごとに、古い順に1枚ずつ置く。いま残っている中で一番古いものだけが置ける（同年は順不同）。
 *  - 山札：1枚ずつめくる。めくり終えたら戻せる（標準は何度でも。設定で回数を制限できる）。
 *  - 起点（v0.6）：各地域で一番古い出来事＝年表に最初に置くカード（エース）、一番新しい出来事＝場札の起点札（キング）。
 *    空いた列は「自由」（どのカードでも）か「起点札だけ」（RULES.empty）。どちらもカードの中身から計算する。
 *  - カードセット（v0.6）：使う4地域・表示名・色・紋章・赤黒はセットごとに決められる（buildSet）。
 *  - 歴史制覇編（v1.0）：「戻す」の回数制限（opts.undoLimit）と、解き方を確かめた配り（opts.deal）。
 * 年号はふつう隠れていて、置こうとしたときにゲームが判定する。
 */
(function (global) {
  "use strict";
  const HCS = (global.HCS = global.HCS || {});

  /* ---------- 規則の設定（プレイテストで調整する値） ---------- */
  const RULES = {
    columns: 5,                  // 場札の列数。列 i には i+1 枚（一番上だけ表）
    stack: "color",              // 場札の重ね方（v0.5 で3種類）。"color"：赤黒交互 ／ "suit"：異地域（組が違えば可） ／ "any"：年代順のみ
                                 // どれでも「古い出来事を新しい出来事の上へ（同じ年は可）」は共通。画面の標準は js/ui.js の DEFAULTS
    empty: "free",               // 空いた列（v0.6）。"free"：どのカード・束でも可 ／ "king"：起点札（各地域で一番新しい出来事）とその束だけ
    emptyColumnAcceptsAny: true, // "free" のとき空いた列にはどのカードでも置ける（v0.5 までの値。false で空列に置けない）
    passes: Infinity,            // 山札を戻せる回数（2なら合計3周）。Infinity で無制限（v0.2 から標準）
    solveLimit: 40000,           // 配り方の検査で調べる局面数の上限
    backupSolveLimit: 400000,    // 予備の配り方を確かめるときの上限
    maxDealTries: 60,
    autoRatio: 0.3,              // 年号表示での自動完成：残りが全体のこの割合以下になったら（30枚→9枚、40枚→12枚）
    autoHiddenMax: 4,            // 世紀だけ・隠す：残りがこの枚数以下なら、列の並びによらず自動完成（組あたり約1枚）
  };

  /* ---------- 年・世紀 ---------- */
  /** 世紀（紀元後は正、紀元前は負）。1〜100年＝1世紀、1501〜1600年＝16世紀、前100〜前1年＝前1世紀。0年は存在しない */
  function century(y) {
    if (!Number.isInteger(y) || y === 0) throw new Error("bad year: " + y);
    return y > 0 ? Math.floor((y - 1) / 100) + 1 : -(Math.floor((-y - 1) / 100) + 1);
  }
  function centuryLabel(y) {
    const c = century(y);
    return c > 0 ? c + "世紀" : "前" + -c + "世紀";
  }
  function yearLabel(y) {
    return y > 0 ? y + "年" : "前" + -y + "年";
  }

  /* ---------- ID（既存アプリ index.html の fnv1a / cardId と同じ計算） ---------- */
  function fnv1a(str) {
    let h = 0x811c9dc5;
    for (const ch of str) {
      h ^= ch.codePointAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36);
  }
  function cardKey(c) {
    if (c && typeof c.id === "string" && c.id.trim()) return c.id.trim();
    return "c" + fnv1a(`${c.year}|${String(c.title).trim()}`);
  }

  /* ---------- 乱数（同じ番号なら同じ配り方） ---------- */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  /* ---------- 局面 ----------
   * pos = { tab:[{down:[i..], up:[i..]}], stock:[i..](末尾が次にめくるカード), waste:[i..](末尾が表),
   *         found:{suit:[i..]}, used:戻した回数 }
   * i は cards 配列の添字。
   */
  function clonePos(p) {
    const found = {};
    for (const s in p.found) found[s] = p.found[s].slice();
    return {
      tab: p.tab.map((c) => ({ down: c.down.slice(), up: c.up.slice() })),
      stock: p.stock.slice(), waste: p.waste.slice(), found, used: p.used || 0,
    };
  }
  function dealPos(n, suits, rng) {
    const order = shuffle([...Array(n).keys()], rng);
    const tab = [];
    let k = 0;
    for (let c = 0; c < RULES.columns; c++) {
      const down = order.slice(k, k + c); k += c;
      tab.push({ down, up: [order[k++]] });
    }
    const found = {};
    for (const s of suits) found[s] = [];
    return { tab, stock: order.slice(k), waste: [], found, used: 0 };
  }
  function flipIfNeeded(col) {
    if (col.up.length === 0 && col.down.length > 0) {
      col.up.push(col.down.pop());
      return true;
    }
    return false;
  }
  /** 重ねられるか（見えている情報＝色・組 と、隠れた情報＝年 の両方） */
  function colorOk(cards, a, b) {
    if (RULES.stack === "any") return true;                            // 年代順のみ：地域・色の制限なし
    if (RULES.stack === "suit") return cards[a].suit !== cards[b].suit; // 異地域：4つの地域（組）が違えば可
    return cards[a].group !== cards[b].group;                          // 赤黒交互
  }
  const STACK_MSG = { color: "赤には黒、黒には赤のカードを重ねます", suit: "同じ地域のカードには重ねられません" };
  function canStackIdx(cards, a, b) {
    return colorOk(cards, a, b) && cards[a].year <= cards[b].year;
  }

  /* ---------- 起点（v0.6） ----------
   * 年表の起点：各地域（組）で一番古い出来事（トランプのエース）。同じ年が複数なら、どれも起点（順不同で置ける）。
   * 場札の起点札：各地域で一番新しい出来事（トランプのキング）。同じ年が複数なら、どれも起点札。
   * どちらも、その局のカードの中身から計算する（カードセットごとに決め打ちしない）。
   */
  const extremesCache = new WeakMap();
  function suitExtremes(cards) {
    let x = extremesCache.get(cards);
    if (x) return x;
    const lo = {}, hi = {};
    cards.forEach((c, i) => {
      if (!(c.suit in lo) || c.year < cards[lo[c.suit][0]].year) lo[c.suit] = [i];
      else if (c.year === cards[lo[c.suit][0]].year) lo[c.suit].push(i);
      if (!(c.suit in hi) || c.year > cards[hi[c.suit][0]].year) hi[c.suit] = [i];
      else if (c.year === cards[hi[c.suit][0]].year) hi[c.suit].push(i);
    });
    const endFlag = new Uint8Array(cards.length);
    for (const s in hi) hi[s].forEach((i) => (endFlag[i] = 1));
    x = { start: lo, end: hi, endFlag };
    extremesCache.set(cards, x);
    return x;
  }
  /** 組ごとの年表の起点（一番古い出来事。同年なら複数）：{suit: [i...]} */
  function startCards(cards) { return suitExtremes(cards).start; }
  /** 組ごとの場札の起点札（一番新しい出来事。同年なら複数）：{suit: [i...]} */
  function endCards(cards) { return suitExtremes(cards).end; }
  function isEndCard(cards, i) { return suitExtremes(cards).endFlag[i] === 1; }
  /** 空いた列に、このカード（束なら一番下のカード）を置けるか */
  function emptyOk(cards, i) {
    if (RULES.empty === "king") return isEndCard(cards, i);
    return RULES.emptyColumnAcceptsAny;
  }
  const EMPTY_MSG = "空いた列には、各地域で一番新しい出来事（起点札）だけを置けます";
  /** 組ごとに、まだ年表に置かれていないカードの中で最も古い年 */
  function minYears(cards, p) {
    const m = {};
    const f = (i) => { const c = cards[i]; if (!(c.suit in m) || c.year < m[c.suit]) m[c.suit] = c.year; };
    for (const col of p.tab) { col.down.forEach(f); col.up.forEach(f); }
    p.stock.forEach(f); p.waste.forEach(f);
    return m;
  }
  function passesLeft(p) {
    return RULES.passes === Infinity ? Infinity : RULES.passes - (p.used || 0);
  }

  /* ---------- 解けるかどうか（年号をすべて知っている前提で探索） ----------
   * 戻し放題なら山札・捨て札はどれでも取り出せるので集合として扱う。回数制限があれば順番どおりに扱う。
   * 役に立たない手（列の途中で分ける手のうち、下のカードがすぐ年表に行かないもの）は調べない。
   * そのため "lose" は「この探索では見つからない」の意味で、厳密な証明ではない。配り方の検査にだけ使う。
   */
  function sKey(p) {
    let s = "";
    for (const c of p.tab) s += c.down.length + ":" + c.up.join(",") + ";";
    if (passesLeft(p) === Infinity) return s + "|" + p.stock.concat(p.waste).sort((x, y) => x - y).join(",");
    return s + "|" + p.stock.join(",") + "|" + p.waste.join(",") + "|" + p.used;
  }
  function talonCards(p) {
    if (passesLeft(p) === Infinity) return p.stock.concat(p.waste);
    return p.waste.length ? [p.waste[p.waste.length - 1]] : [];
  }
  function takeTalon(q, k) {
    if (passesLeft(q) === Infinity) { q.stock = q.stock.filter((x) => x !== k); q.waste = q.waste.filter((x) => x !== k); }
    else q.waste.pop();
  }
  function solverMoves(cards, p) {
    const minY = minYears(cards, p);
    const elig = (i) => cards[i].year <= minY[cards[i].suit];
    const low = [], mid = [], high = [], top = [];
    const n = p.tab.length;
    const isEmpty = (d) => !p.tab[d].up.length && !p.tab[d].down.length;
    const fits = (i, d) => {
      const dc = p.tab[d];
      if (!dc.up.length) return !dc.down.length && emptyOk(cards, i);
      return canStackIdx(cards, i, dc.up[dc.up.length - 1]);
    };
    for (let c = 0; c < n; c++) {
      const col = p.tab[c];
      if (!col.up.length) continue;
      if (elig(col.up[col.up.length - 1])) top.push({ t: "f", c });
      for (let a = 0; a < col.up.length; a++) {
        if (a > 0 && !elig(col.up[a - 1])) continue; // 途中で分けるのは、下のカードを年表へ送れるときだけ
        const whole = a === 0 && !col.down.length;
        for (let d = 0; d < n; d++) {
          if (d === c || !fits(col.up[a], d) || (whole && isEmpty(d))) continue;
          (whole ? mid : high).push({ t: "tt", c, a, d });
        }
      }
    }
    for (const k of talonCards(p)) {
      if (elig(k)) top.push({ t: "ft", k });
      for (let d = 0; d < n; d++) if (fits(k, d)) (isEmpty(d) ? low : mid).push({ t: "kt", k, d });
    }
    if (passesLeft(p) !== Infinity) {
      if (p.stock.length) low.unshift({ t: "draw" });
      else if (p.waste.length && passesLeft(p) > 0) low.unshift({ t: "recycle" });
    }
    return low.concat(mid, high, top); // 探索では末尾（年表へ送る手）から試す
  }
  function applySolverMove(p, mv) {
    const q = { tab: p.tab.map((c) => ({ down: c.down.slice(), up: c.up.slice() })), stock: p.stock.slice(), waste: p.waste.slice(), used: p.used || 0 };
    if (mv.t === "f") { q.tab[mv.c].up.pop(); flipIfNeeded(q.tab[mv.c]); }
    else if (mv.t === "tt") { const col = q.tab[mv.c]; q.tab[mv.d].up.push(...col.up.splice(mv.a)); flipIfNeeded(col); }
    else if (mv.t === "ft") takeTalon(q, mv.k);
    else if (mv.t === "kt") { takeTalon(q, mv.k); q.tab[mv.d].up.push(mv.k); }
    else if (mv.t === "draw") q.waste.push(q.stock.pop());
    else if (mv.t === "recycle") { q.stock = q.waste.reverse(); q.waste = []; q.used++; }
    return q;
  }
  function isWonPos(p) {
    return !p.stock.length && !p.waste.length && p.tab.every((c) => !c.up.length && !c.down.length);
  }
  /* ---------- 解き方の記録（v1.0：歴史制覇編の配りに添える） ----------
   * 探索の1手を短い文字列にする。f3＝3列目の一番上を年表へ／t1.0.4＝1列目の0枚目から下を4列目へ／
   * a12＝山札のカード12を年表へ／k12.3＝山札のカード12を3列目へ／d＝めくる／r＝山札を戻す。
   */
  function encodeMove(mv) {
    if (mv.t === "f") return "f" + mv.c;
    if (mv.t === "tt") return "t" + mv.c + "." + mv.a + "." + mv.d;
    if (mv.t === "ft") return "a" + mv.k;
    if (mv.t === "kt") return "k" + mv.k + "." + mv.d;
    return mv.t === "draw" ? "d" : "r";
  }
  /**
   * 記録した解き方を、規則どおりの手だけで最後まで再生できるか（＝その配りは解ける）を確かめる。
   * 1手ごとに、その局面で打てる手（solverMoves）に含まれているかを調べるので、規則に合わない記録は通らない。
   */
  function verifyPath(cards, pos, path) {
    let p = { tab: pos.tab, stock: pos.stock, waste: pos.waste, used: pos.used || 0 };
    for (const code of path || []) {
      const mv = solverMoves(cards, p).find((m) => encodeMove(m) === code);
      if (!mv) return false;
      p = applySolverMove(p, mv);
    }
    return isWonPos(p);
  }
  /** 局面の配り順（dealFromOrder で同じ局面に戻せる並び）。列ごとに裏向き→表、そのあと山札 */
  function dealOrder(pos) {
    const out = [];
    pos.tab.forEach((c) => out.push(...c.down, ...c.up));
    return out.concat(pos.stock);
  }
  /** pos はゲームの局面。結果：{ result: "win" | "lose" | "unknown", nodes, path? } */
  function solve(cards, pos, limit, withPath) {
    limit = limit || RULES.solveLimit;
    const start = { tab: pos.tab, stock: pos.stock, waste: pos.waste, used: pos.used || 0 };
    const seen = new Set([sKey(start)]);
    const stack = [{ p: start, parent: null, mv: null }];
    let nodes = 0;
    while (stack.length) {
      const node = stack.pop();
      if (isWonPos(node.p)) {
        const out = { result: "win", nodes };
        if (withPath) {
          const path = [];
          for (let x = node; x.parent; x = x.parent) path.push(x.mv);
          out.path = path.reverse();
        }
        return out;
      }
      if (++nodes > limit) return { result: "unknown", nodes };
      for (const mv of solverMoves(cards, node.p)) {
        const q = applySolverMove(node.p, mv);
        const k = sKey(q);
        if (seen.has(k)) continue;
        seen.add(k);
        stack.push({ p: q, parent: withPath ? node : null, mv });
      }
    }
    return { result: "lose", nodes };
  }

  /**
   * 役に立つ手が1つでもあるか（本当の年号で判定）。
   * 山札をまだ戻せるなら、山札・捨て札のカードはどれでも取り出せる。戻せないなら、捨て札の一番上と、まだめくっていない山札だけ。
   */
  function hasAnyMove(cards, pos) {
    const minY = minYears(cards, pos);
    const elig = (i) => cards[i].year <= minY[cards[i].suit];
    const n = pos.tab.length;
    const fits = (i, d) => {
      const dc = pos.tab[d];
      if (!dc.up.length) return !dc.down.length && emptyOk(cards, i);
      return canStackIdx(cards, i, dc.up[dc.up.length - 1]);
    };
    for (let c = 0; c < n; c++) {
      const col = pos.tab[c];
      if (!col.up.length) continue;
      if (elig(col.up[col.up.length - 1])) return true;
      for (let a = 0; a < col.up.length; a++)
        for (let d = 0; d < n; d++) {
          if (d === c || !fits(col.up[a], d)) continue;
          if (a === 0 && !col.down.length && !pos.tab[d].up.length) continue; // 列ごと空き列へ：意味がない
          return true;
        }
    }
    const talon = passesLeft(pos) > 0 ? pos.stock.concat(pos.waste) : pos.stock.concat(pos.waste.length ? [pos.waste[pos.waste.length - 1]] : []);
    for (const k of talon) {
      if (elig(k)) return true;
      for (let d = 0; d < n; d++) if (fits(k, d)) return true;
    }
    return false;
  }

  /* ---------- ゲーム ---------- */
  /**
   * cards: [{key, year, label, title, desc, region, suit, group, ...}]
   * opts: { seed, mode: "year"|"century"|"none", ensureSolvable }
   */
  /** カードの並び（添字の配列）から配る。先頭から列に配り、残りが山札（末尾が最初にめくるカード） */
  function dealFromOrder(order, suits) {
    const tab = [];
    let k = 0;
    for (let c = 0; c < RULES.columns; c++) {
      const down = order.slice(k, k + c); k += c;
      tab.push({ down, up: [order[k++]] });
    }
    const found = {};
    for (const s of suits) found[s] = [];
    return { tab, stock: order.slice(k), waste: [], found, used: 0 };
  }
  /** 配り方が、ちょうど全カードを1回ずつ含むか */
  function isCompleteDeal(pos, n) {
    const all = [];
    pos.tab.forEach((c) => all.push(...c.down, ...c.up));
    all.push(...pos.stock, ...pos.waste);
    for (const s in pos.found) all.push(...pos.found[s]);
    if (all.length !== n) return false;
    const seen = new Uint8Array(n);
    for (const i of all) { if (!(i >= 0 && i < n) || seen[i]) return false; seen[i] = 1; }
    return true;
  }

  /**
   * 新しいゲーム。年号をすべて知っていれば解けることを確かめた配り方だけを返す。
   * cards: [{key, year, label, title, desc, region, suit, group, ...}]
   * opts: { seed, mode: "year"|"century"|"none", backups: [[key...], ...], ensureSolvable }
   *   ・乱数で最大 RULES.maxDealTries 回配り、解けると確かめられたものを使う。
   *   ・見つからなければ、予備の配り方（backups：カードキーの並び）を確かめて使う。
   *   ・それも無ければ例外を投げる（確かめていない配り方は返さない）。
   */
  function newGame(cards, suits, opts) {
    opts = opts || {};
    const seed = opts.seed >>> 0 || 1;
    const rng = mulberry32(seed);
    let pos = null, tries = 0, dealCheck = "skipped";
    if (opts.deal) {
      // 歴史制覇編：あらかじめ解き方を確かめた配り（カードキーの並び＋解き方）。ここでもう一度、解き方を再生して確かめる
      const index = new Map(cards.map((c, i) => [c.key, i]));
      const order = (opts.deal.order || []).map((k) => index.get(k));
      if (order.length !== cards.length || order.some((i) => i === undefined)) throw new Error("配りのカードが合いません");
      const cand = dealFromOrder(order, suits);
      if (!isCompleteDeal(cand, cards.length)) throw new Error("配りのカードが重複・不足しています");
      if (!verifyPath(cards, cand, opts.deal.path)) throw new Error("配りの解き方を確かめられません");
      pos = cand; tries = 1; dealCheck = "path";
    } else if (opts.ensureSolvable === false) {
      pos = dealPos(cards.length, suits, rng);
      tries = 1;
    } else {
      const maxTries = opts.maxTries || RULES.maxDealTries;
      while (tries < maxTries) {
        // v1.1.1：自由対局の時間の上限（opts.deadline）を過ぎたら、新しい配り方を試さない（試し中の1回の探索は4万局面で止まる）
        if (tries > 0 && opts.deadline && Date.now() > opts.deadline) break;
        tries++;
        const cand = dealPos(cards.length, suits, rng);
        if (solve(cards, cand, RULES.solveLimit).result === "win") { pos = cand; dealCheck = "win"; break; }
      }
      if (!pos) {
        const index = new Map(cards.map((c, i) => [c.key, i]));
        const list = (opts.backups || []).map((keys) => keys.map((k) => index.get(k)));
        for (let b = 0; b < list.length && !pos; b++) {
          const order = list[(seed + b) % list.length];
          if (order.some((i) => i === undefined) || order.length !== cards.length) continue;
          const cand = dealFromOrder(order, suits);
          if (!isCompleteDeal(cand, cards.length)) continue;
          if (solve(cards, cand, RULES.backupSolveLimit).result === "win") { pos = cand; dealCheck = "backup"; }
        }
        if (!pos) throw new Error("解けることを確かめた配り方が見つかりません");
      }
    }
    return {
      cards, suits, seed, mode: opts.mode || "year", passes: RULES.passes, columns: RULES.columns, stack: RULES.stack, empty: RULES.empty,
      serial: serialNumbers(cards), starts: startCards(cards), ends: endCards(cards),
      pos, known: {}, moves: 0, mistakes: 0,
      startedAt: null, finishedAt: null, pausedMs: 0, pauseAt: null, hist: [],
      dealTries: tries, dealCheck,
      undoLimit: opts.undoLimit == null ? null : Math.max(0, opts.undoLimit | 0), undosUsed: 0,
    };
  }

  function getRun(g, src) {
    const p = g.pos;
    if (src.from === "waste") return p.waste.length ? [p.waste[p.waste.length - 1]] : null;
    if (src.from === "tab") {
      const col = p.tab[src.col];
      if (!col || src.at < 0 || src.at >= col.up.length) return null;
      return col.up.slice(src.at);
    }
    return null;
  }
  function isVisible(g, i) {
    const p = g.pos;
    if (p.waste.length && p.waste[p.waste.length - 1] === i) return true;
    return p.tab.some((c) => c.up.includes(i));
  }
  /** 見えていないカードの場所（v0.6.1）："down"＝場の裏向き / "stock"＝山札 / "waste"＝めくった札の下 */
  const WHERE_NAME = { down: "場の裏向き", stock: "山札", waste: "めくった札の下" };
  function hiddenWhere(g, idxs) {
    const p = g.pos, out = [];
    const add = (w) => { if (!out.includes(w)) out.push(w); };
    idxs.forEach((i) => {
      if (p.tab.some((c) => c.down.includes(i))) add("down");
      else if (p.stock.includes(i)) add("stock");
      else if (p.waste.includes(i)) add("waste");
    });
    return out;
  }
  const whereText = (ws) => ws.map((w) => WHERE_NAME[w]).join("・");
  function isPlaced(g, i) {
    for (const s in g.pos.found) if (g.pos.found[s].includes(i)) return true;
    return false;
  }
  function yearKnown(g, i) {
    return g.mode === "year" || !!g.known[i] || isPlaced(g, i);
  }
  /**
   * 「戻す」のための記録。戻るのは「カードの位置（山札を戻した回数を含む）と手数」。
   * ミスの回数・一度見えた年号・経過時間は戻らない。記録は上限なし（最初の局面まで戻れる）。
   */
  function snapshot(g) {
    g.hist.push({ pos: clonePos(g.pos), moves: g.moves });
  }
  function touch(g) {
    if (!g.startedAt) g.startedAt = Date.now();
  }
  function removeFromSource(g, src) {
    const p = g.pos;
    if (src.from === "waste") return { run: [p.waste.pop()], flipped: null };
    const col = p.tab[src.col];
    const run = col.up.splice(src.at);
    const flipped = flipIfNeeded(col) ? col.up[0] : null;
    return { run, flipped };
  }
  function lbl(g, i) {
    return "「" + g.cards[i].label + "」";
  }

  /**
   * カードを動かす。成功したら局面を変える。
   * 戻り値 { ok, reason, msg, penalty, cards, flipped, placed, won }
   *   reason: "color" "suit" "same" "run" "nosrc" "notempty" … 見えている情報で分かる誤り（罰なし）
   *           "year"   … 年代の誤り（ミス1回。関わったカードの年号が分かるようになる）
   *           "hidden" … 年表に置くには早いが、もっと古いカードがまだ伏せられている（罰なし）
   */
  function attempt(g, src, dst) {
    if (g.finishedAt) return { ok: false, reason: "done" };
    const run = getRun(g, src);
    if (!run) return { ok: false, reason: "nosrc" };
    const first = run[0];
    const a = g.cards[first];

    if (dst.to === "found") {
      if (run.length !== 1) return { ok: false, reason: "run", msg: "年表には一番上のカードを1枚ずつ置きます" };
      const suit = dst.suit || a.suit;
      if (suit !== a.suit) return { ok: false, reason: "suit", msg: "組が違います（このカードは「" + a.suitName + "」）" };
      const minY = minYears(g.cards, g.pos);
      if (a.year > minY[a.suit]) {
        const earlier = [];
        const scan = (i) => { if (g.cards[i].suit === a.suit && g.cards[i].year < a.year) earlier.push(i); };
        const p = g.pos;
        p.tab.forEach((c) => { c.down.forEach(scan); c.up.forEach(scan); });
        p.stock.forEach(scan); p.waste.forEach(scan);
        const vis = earlier.filter((i) => isVisible(g, i));
        touch(g);
        if (vis.length) {
          g.mistakes++;
          g.known[first] = true;
          return {
            ok: false, reason: "year", penalty: true, cards: [first],
            msg: lbl(g, first) + "（" + yearLabel(a.year) + "）より古い「" + a.suitName + "」の出来事が、場に見えています",
          };
        }
        const ws = hiddenWhere(g, earlier);
        return { ok: false, reason: "hidden", where: ws, msg: "「" + a.suitName + "」には、" + lbl(g, first) + "より古い出来事がまだ隠れています（" + whereText(ws) + "）" };
      }
      touch(g);
      snapshot(g);
      const { flipped } = removeFromSource(g, src);
      g.pos.found[a.suit].push(first);
      g.moves++;
      const won = checkWin(g);
      return { ok: true, placed: first, flipped, won };
    }

    if (dst.to === "tab") {
      if (src.from === "tab" && src.col === dst.col) return { ok: false, reason: "same" };
      const col = g.pos.tab[dst.col];
      if (!col) return { ok: false, reason: "nosrc" };
      if (col.up.length === 0) {
        if (col.down.length) return { ok: false, reason: "notempty" };
        if (!emptyOk(g.cards, first))
          return { ok: false, reason: "empty", msg: RULES.empty === "king" ? EMPTY_MSG : "空いた列には置けません" };
      } else {
        const top = col.up[col.up.length - 1];
        const b = g.cards[top];
        if (!colorOk(g.cards, first, top))
          return { ok: false, reason: "color", msg: STACK_MSG[RULES.stack] || STACK_MSG.color };
        if (a.year > b.year) {
          touch(g);
          g.mistakes++;
          g.known[first] = true;
          g.known[top] = true;
          return {
            ok: false, reason: "year", penalty: true, cards: [first, top],
            msg: lbl(g, first) + "（" + yearLabel(a.year) + "）は" + lbl(g, top) + "（" + yearLabel(b.year) + "）より後の出来事です",
          };
        }
      }
      touch(g);
      snapshot(g);
      const { flipped } = removeFromSource(g, src);
      col.up.push(...run);
      g.moves++;
      return { ok: true, flipped };
    }
    return { ok: false, reason: "nosrc" };
  }

  function draw(g) {
    if (g.finishedAt) return { ok: false };
    const p = g.pos;
    if (!p.stock.length && !p.waste.length) return { ok: false, reason: "empty" };
    if (!p.stock.length && passesLeft(p) <= 0) return { ok: false, reason: "nopass", msg: "山札はもう戻せません" };
    touch(g);
    snapshot(g);
    let recycled = false;
    if (p.stock.length) p.waste.push(p.stock.pop());
    else { p.stock = p.waste.reverse(); p.waste = []; p.used++; recycled = true; }
    g.moves++;
    return { ok: true, recycled };
  }

  /** 残りの「戻す」回数（制限なしは Infinity）。使った回数は、戻しても元に戻らない */
  function undosLeft(g) {
    return g.undoLimit == null ? Infinity : Math.max(0, g.undoLimit - (g.undosUsed || 0));
  }
  function undo(g) {
    if (g.finishedAt || !g.hist.length || undosLeft(g) <= 0) return false;
    const h = g.hist.pop();
    g.pos = h.pos; g.moves = h.moves;
    g.undosUsed = (g.undosUsed || 0) + 1;
    return true;
  }

  function checkWin(g) {
    if (isWonPos(g.pos)) { g.finishedAt = Date.now(); return true; }
    return false;
  }

  /**
   * 手詰まり：役に立つ手が1つも無い状態（いまの局面だけを見て、確実に判定できる）。
   * 「解けない」とは別物。手が残っていても解けない局面はありうるが、それは判定しない（探索は証明にならないため）。
   */
  function noMovesLeft(g) {
    return !g.finishedAt && !hasAnyMove(g.cards, g.pos);
  }
  /**
   * 敗北（v1.0・歴史制覇編）：手詰まりで、しかも「戻す」がもう使えない（回数切れか、戻す手が無い）。
   * 手詰まりでも戻せるうちは敗北にしない（戻して別の手を試せる）。
   */
  function isDefeat(g) {
    return noMovesLeft(g) && (undosLeft(g) <= 0 || !g.hist.length);
  }

  /**
   * 組ごとの通し番号（古い順に1, 2, 3…）。同じ年のカードは同じ番号（例：1, 2, 3, 3, 5）。
   * 同年は年表に順不同で置けるので、同じ番号＝どちらを先に置いてもよい、という意味になる。
   */
  function serialNumbers(cards) {
    const out = new Array(cards.length);
    const bySuit = {};
    cards.forEach((c, i) => (bySuit[c.suit] = bySuit[c.suit] || []).push(i));
    for (const s in bySuit) {
      const list = bySuit[s].slice().sort((a, b) => cards[a].year - cards[b].year);
      list.forEach((i, k) => {
        out[i] = k > 0 && cards[list[k - 1]].year === cards[i].year ? out[list[k - 1]] : k + 1;
      });
    }
    return out;
  }
  /** 通し番号（年号表示のときだけ。手がかりを隠す設定では null） */
  function serialOf(g, i) {
    return g.mode === "year" ? g.serial[i] : null;
  }
  /** その組で次に置ける通し番号（年号表示のときだけ） */
  function nextSerial(g, suit) {
    if (g.mode !== "year") return null;
    let m = null;
    g.cards.forEach((c, i) => { if (c.suit === suit && !isPlaced(g, i) && (m === null || g.serial[i] < m)) m = g.serial[i]; });
    return m;
  }

  function remainingCount(g) {
    let n = 0;
    for (const s in g.pos.found) n += g.pos.found[s].length;
    return g.cards.length - n;
  }
  function autoThreshold(g) {
    return Math.ceil(g.cards.length * RULES.autoRatio);
  }
  /**
   * 自動完成できるか（v0.3：終盤だけ）。共通の条件は「裏向きが無く、山札も自由に取り出せる（または空）」。
   *  - 年号表示：さらに、残りが全体の3割以下（30枚→9枚、40枚→12枚）。
   *  - 世紀だけ・なし：年代を考える楽しみを残すため、考える余地がほとんど無くなったときだけ。
   *    (a) 残りが4枚以下（組あたり約1枚。山札に残っていてもよい）か、
   *    (b) 山札・捨て札が空で、どの組も残りのカードが1つの列にまとまっている
   *        （列は下ほど新しいので、上から順に置けばよいことが見えている）。
   */
  function canAutoComplete(g) {
    if (g.finishedAt) return false;
    const p = g.pos;
    if (p.tab.some((c) => c.down.length)) return false;
    if ((p.stock.length || p.waste.length) && passesLeft(p) !== Infinity) return false;
    if (g.mode === "year") return remainingCount(g) <= autoThreshold(g);
    if (remainingCount(g) <= RULES.autoHiddenMax) return true;
    if (p.stock.length || p.waste.length) return false;
    const colOf = {};
    for (let c = 0; c < p.tab.length; c++) {
      for (const i of p.tab[c].up) {
        const s = g.cards[i].suit;
        if (colOf[s] !== undefined && colOf[s] !== c) return false;
        colOf[s] = c;
      }
    }
    return true;
  }
  /**
   * 自動完成の1手：残りの中で一番古いカードを年表へ置く。
   * 場札の各列は下ほど新しいので、一番古いカードは必ず列の一番上か山札・捨て札にあり、その組で一番古い＝置ける。
   */
  function autoStep(g) {
    if (!canAutoComplete(g)) return null;
    const p = g.pos;
    let best = -1, where = null;
    const consider = (i, w) => { if (best < 0 || g.cards[i].year < g.cards[best].year) { best = i; where = w; } };
    p.tab.forEach((c, col) => { if (c.up.length) consider(c.up[c.up.length - 1], { from: "tab", col }); });
    p.stock.forEach((i) => consider(i, { from: "stock" }));
    p.waste.forEach((i) => consider(i, { from: "waste" }));
    if (best < 0) return null;
    snapshot(g);
    if (where.from === "tab") p.tab[where.col].up.pop();
    else if (where.from === "stock") p.stock.splice(p.stock.indexOf(best), 1);
    else p.waste.splice(p.waste.indexOf(best), 1);
    p.found[g.cards[best].suit].push(best);
    g.moves++;
    const won = checkWin(g);
    return { placed: best, won };
  }

  /** 年表の手がかり：置いた数・残り・残りのうち見えていない数・直前に置いたカード */
  function foundationInfo(g, suit) {
    const p = g.pos;
    const placed = p.found[suit].length;
    let remaining = 0, hidden = 0;
    const hid = [];
    g.cards.forEach((c, i) => {
      if (c.suit !== suit || isPlaced(g, i)) return;
      remaining++;
      if (!isVisible(g, i)) { hidden++; hid.push(i); }
    });
    const top = placed ? p.found[suit][placed - 1] : null;
    const where = hiddenWhere(g, hid);
    return { placed, total: placed + remaining, remaining, hidden, where, whereText: whereText(where), top };
  }
  /**
   * 年表が空のときに示す「起点」（v0.6）。まだ1枚も置いていない組だけ、その組で一番古い出来事を返す。
   * 置いた後（戻すで空になった場合は、また返す）は null。ゲーム上の目標の提示で、年表の閲覧とは別物。
   */
  function foundationStart(g, suit) {
    if (g.pos.found[suit] && g.pos.found[suit].length) return null;
    return (startCards(g.cards)[suit] || []).slice();
  }
  /** いま年表に置けるか（本当の年号で判定。年号表示モードの補助表示に使う） */
  function readyForFoundation(g, i) {
    return g.cards[i].year <= minYears(g.cards, g.pos)[g.cards[i].suit];
  }

  /** 選んだカードを重ねられる候補（色・組だけで判断。年代の正誤は漏らさない） */
  function colorTargets(g, src) {
    const run = getRun(g, src);
    if (!run) return { cols: [], found: null };
    const cols = [];
    g.pos.tab.forEach((col, d) => {
      if (src.from === "tab" && src.col === d) return;
      if (!col.up.length) { if (!col.down.length && emptyOk(g.cards, run[0])) cols.push(d); return; }
      if (colorOk(g.cards, run[0], col.up[col.up.length - 1])) cols.push(d);
    });
    return { cols, found: run.length === 1 ? g.cards[run[0]].suit : null };
  }

  /** 星：ミス0で3つ、1〜2回で2つ、それ以上で1つ */
  function stars(g) {
    return g.mistakes === 0 ? 3 : g.mistakes <= 2 ? 2 : 1;
  }

  /* ---------- 年表（v0.4） ----------
   * 年表に置いたカード（g.pos.found）だけから作る。まだ置いていないカードの情報は一切含めない。
   * 返す項目は、年表に表示するものだけ（年・正式名称 title・解説・地域・組）。短い名前や通し番号は含めない。
   */
  function timelineEntries(g, suitOrder) {
    const order = suitOrder || Object.keys(g.pos.found);
    const tmp = [];
    order.forEach((s, si) => (g.pos.found[s] || []).forEach((i, k) => {
      const c = g.cards[i];
      tmp.push({ e: { i, suit: s, year: c.year, title: c.title, desc: c.desc, region: c.region }, si, k });
    }));
    // 年の古い順。同じ年は組の並び順、同じ組の同じ年は年表に置いた順
    tmp.sort((a, b) => a.e.year - b.e.year || a.si - b.si || a.k - b.k);
    return tmp.map((x) => x.e);
  }
  /** 地域別年表：その組の年表に置いたカードを古い順に */
  function regionTimeline(g, suit) {
    return timelineEntries(g, [suit]);
  }
  /** 比較年表：年ごとに1行。行は年表に置いたカードがある年だけ。各行は組ごとのカードの配列（同年・同地域は複数） */
  function comparisonRows(g, suitOrder) {
    const order = suitOrder || Object.keys(g.pos.found);
    const rows = [];
    let cur = null;
    for (const e of timelineEntries(g, order)) {
      if (!cur || cur.year !== e.year) {
        cur = { year: e.year, cells: {} };
        order.forEach((s) => (cur.cells[s] = []));
        rows.push(cur);
      }
      cur.cells[e.suit].push(e);
    }
    return rows;
  }

  /**
   * クリアの記録（1局につき1回だけ）。rec は保存してある記録 {key: {clears, bestTime}}。
   * 年表を何度開いても、この関数は呼ばれない。同じ局で2回呼んでも数は増えない。
   */
  function recordClear(g, rec, key) {
    if (!g.finishedAt) return { counted: false, entry: rec[key] || null };
    if (g.recorded) return { counted: false, entry: rec[key] || null, newBest: g.recorded.newBest };
    const time = elapsed(g, g.finishedAt);
    const r = Object.assign({ clears: 0, bestTime: null }, rec[key]);
    r.clears++;
    const newBest = r.bestTime == null || time < r.bestTime;
    if (newBest) r.bestTime = time;
    rec[key] = r;
    g.recorded = { newBest, time };
    return { counted: true, entry: r, newBest };
  }

  /**
   * 経過時間（v0.4.1）。年表を見ている間は時計を止める（pauseClock〜resumeClock の間は数えない）。
   * まだ1手も打っていない局・クリアした局では止める必要がないので何もしない。
   */
  function pauseClock(g, now) {
    if (!g.startedAt || g.finishedAt || g.pauseAt != null) return false;
    g.pauseAt = now == null ? Date.now() : now;
    return true;
  }
  function resumeClock(g, now) {
    if (g.pauseAt == null) return 0;
    const d = Math.max(0, (now == null ? Date.now() : now) - g.pauseAt);
    g.pausedMs = (g.pausedMs || 0) + d;
    g.pauseAt = null;
    return d;
  }
  function elapsed(g, now) {
    if (!g.startedAt) return 0;
    const end = g.finishedAt || (now == null ? Date.now() : now);
    const pausing = g.pauseAt != null ? Math.max(0, end - g.pauseAt) : 0;
    return Math.max(0, end - g.startedAt - (g.pausedMs || 0) - pausing);
  }

  /* ---------- カードセット（v0.6：地域の組み合わせをセットごとに決められるようにする準備） ----------
   * data.suits ：地域（組）の一覧。{id, name, mark, emblem, group, color, regions:[元データの地域名…]}
   * data.sets[id]：{ name, period:[始め, 終わり]（対象年代。省略時はカードから計算）,
   *                  suits:[{id, group?, name?, color?, emblem?}…]（使う4地域と、このセットだけの上書き。省略時は一覧の先頭4つ）,
   *                  keys:[カードID…], assign:{カードID: 組id}（元データの地域だけでは決まらないカードの個別指定。省略可） }
   * 返り値：そのセット用に組（suit・suitName・group）を付け直したカードの写し。元のカードは変更しない。
   *        各地域の枚数・年表の起点・場札の起点札・通し番号は、ここで決めずにカードの中身から計算する。
   */
  function buildSet(data, setId) {
    const set = data.sets && data.sets[setId];
    if (!set) throw new Error("カードセットがありません: " + setId);
    const catalog = Object.fromEntries((data.suits || []).map((s) => [s.id, s]));
    const problems = [];
    const refs = (set.suits || (data.suits || []).slice(0, 4)).map((r) => (typeof r === "string" ? { id: r } : r));
    const suits = refs.map((r) => {
      const base = catalog[r.id];
      if (!base) problems.push("地域の定義がない: " + r.id);
      return Object.assign({ regions: [] }, base || { name: r.id, mark: "", group: "black", color: "#2f2a22" }, r, { id: r.id });
    });
    if (suits.length !== 4) problems.push("地域の数が4ではない: " + suits.length);
    if (new Set(suits.map((s) => s.id)).size !== suits.length) problems.push("同じ地域が2回指定されている");
    const regionTo = {};
    suits.forEach((s) => (s.regions || []).forEach((r) => {
      if (regionTo[r] && regionTo[r] !== s.id) problems.push(`元データの地域「${r}」が2つの組（${regionTo[r]}・${s.id}）に入っている`);
      regionTo[r] = s.id;
    }));
    const byId = Object.fromEntries(suits.map((s) => [s.id, s]));
    const assign = set.assign || {};
    const index = new Map((data.cards || []).map((c) => [c.key, c]));
    const seen = new Set(), cards = [];
    for (const k of set.keys || []) {
      if (seen.has(k)) { problems.push("同じカードが2回入っている: " + k); continue; }
      seen.add(k);
      const c = index.get(k);
      if (!c) { problems.push("カードが見つからない: " + k); continue; }
      const sid = assign[k] || regionTo[c.region];
      if (!sid || !byId[sid]) { problems.push(`組が決まらない: ${k}（地域「${c.region}」）`); continue; }
      cards.push(Object.assign({}, c, { suit: sid, suitName: byId[sid].name, group: byId[sid].group }));
    }
    const counts = Object.fromEntries(suits.map((s) => [s.id, 0]));
    cards.forEach((c) => counts[c.suit]++);
    suits.forEach((s) => { if (!counts[s.id]) problems.push("カードが1枚もない地域: " + s.name); });
    const years = cards.map((c) => c.year);
    const span = years.length ? [Math.min(...years), Math.max(...years)] : null;
    return {
      id: setId, name: set.name || setId, period: set.period || span, years: span,
      suits, cards, counts, problems,
    };
  }

  /* ---------- 自由対局：年代・地域から毎回カードを選ぶ（v1.1） ----------
   * 1局は4地域・各地域同じ枚数（per）。年代の範囲の中のカードだけを使い、範囲の外のカードで補わない。
   * 配りは newGame と同じく「解けると確かめたもの」だけを返す。確かめられなければカードを選び直し、
   * 選び直しの回数と時間に上限を設ける（ブラウザを長く止めないため）。
   */
  const ERAS = [
    { id: "all", name: "全時代", from: null, to: null },
    { id: "ancient", name: "古代", from: null, to: 499 },
    { id: "medieval", name: "中世", from: 500, to: 1499 },
    { id: "early", name: "近世", from: 1500, to: 1799 },
    { id: "modern", name: "近代", from: 1800, to: 1913 },
    { id: "current", name: "現代", from: 1914, to: null },
    { id: "custom", name: "年代指定", from: null, to: null },
  ];
  const ERA = Object.fromEntries(ERAS.map((e) => [e.id, e]));
  // 自由対局の地域の並び（年表・完成札の並び）。東から西へ、最後に大西洋の向こう
  const FREE_ORDER = ["jp", "eas", "cas", "sea", "sas", "was", "eu", "ssa", "ame", "oce"];
  Object.assign(RULES, {
    freePer: [6, 8, 10],          // 1地域あたりの枚数の選択肢（24・32・40枚）
    freeMaxDecks: 12,             // カードを選び直す回数の上限
    freeTriesPerDeck: 10,         // 1つのカードの組で配り直す回数の上限
    freeBudgetMs: 6000,           // 配りを探す時間の上限（ミリ秒）
  });
  /** 年代指定の値をそろえる：年は0以外の整数。0は使えない（西暦には0年が無い） */
  function normYear(v) {
    if (v === null || v === undefined || v === "") return null;
    const n = Math.trunc(Number(v));
    return Number.isFinite(n) && n !== 0 ? n : null;
  }
  /** 局の設定から年代の範囲 [from, to]（null は「端まで」）。年代指定で開始と終了が逆なら入れ替える */
  function eraRange(cfg) {
    const e = ERA[cfg && cfg.era] || ERA.all;
    if (e.id !== "custom") return [e.from, e.to];
    let a = normYear(cfg.from), b = normYear(cfg.to);
    if (a !== null && b !== null && a > b) [a, b] = [b, a];
    return [a, b];
  }
  const inRange = (y, r) => (r[0] === null || y >= r[0]) && (r[1] === null || y <= r[1]);
  function freeSuits(data) {
    const all = (data.suits || []).filter((s) => s.free);
    return FREE_ORDER.map((id) => all.find((s) => s.id === id)).filter(Boolean)
      .concat(all.filter((s) => !FREE_ORDER.includes(s.id)));
  }
  const freeSort = (ids) => FREE_ORDER.filter((id) => ids.includes(id)).concat(ids.filter((id) => !FREE_ORDER.includes(id)));
  /** 年代の範囲で使えるカード：{suits, byArea: {id: [card...]}, counts: {id: n}} */
  function freePool(data, range) {
    const suits = freeSuits(data);
    const byArea = Object.fromEntries(suits.map((s) => [s.id, []]));
    (data.cards || []).forEach((c) => { if (byArea[c.area] && inRange(c.year, range)) byArea[c.area].push(c); });
    const counts = Object.fromEntries(suits.map((s) => [s.id, byArea[s.id].length]));
    return { suits, byArea, counts };
  }
  /**
   * 配る前の確かめ：この設定で4地域そろうか。
   * 返り値 {ok, range, per, counts, eligible: [id...], chosen: [id...]|null, reason}
   */
  function freeCheck(data, cfg) {
    const range = eraRange(cfg);
    const per = RULES.freePer.includes(+cfg.per) ? +cfg.per : RULES.freePer[1];
    const pool = freePool(data, range);
    const eligible = pool.suits.filter((s) => pool.counts[s.id] >= per).map((s) => s.id);
    const out = { ok: false, range, per, counts: pool.counts, eligible, chosen: null, reason: "" };
    const nm = (id) => pool.suits.find((s) => s.id === id).name;
    if (cfg.era === "custom" && (range[0] === null || range[1] === null)) { out.reason = "年代の始まりと終わりを、0以外の年で入れてください。"; return out; }
    if (cfg.regions && cfg.regions !== "auto") {
      const ids = String(cfg.regions).split(",").filter(Boolean);
      const uniq = [...new Set(ids)].filter((id) => pool.counts[id] !== undefined);
      if (uniq.length !== 4) { out.reason = `地域をちょうど4つ選んでください（いま${uniq.length}つ）。`; return out; }
      const short = uniq.filter((id) => pool.counts[id] < per);
      if (short.length) {
        out.reason = `${short.map((id) => `${nm(id)}（${pool.counts[id]}枚）`).join("・")}は、この年代のカードが${per}枚に足りません。` + freeHint(data, cfg, per, uniq);
        return out;
      }
      out.ok = true; out.chosen = freeSort(uniq);
      return out;
    }
    if (eligible.length < 4) {
      out.reason = `この年代で${per}枚以上ある地域は${eligible.length}つだけです（4つ必要）。` + freeHint(data, cfg, per, null);
      return out;
    }
    out.ok = true;
    return out;
  }
  /** v1.1.1：足りないときの案内。枚数を減らせば遊べるか、全時代なら遊べるか、どちらでも無理か（範囲の外のカードでは補わない） */
  function freeHint(data, cfg, per, ids) {
    const fits = (range, p) => {
      const c = freePool(data, range).counts;
      return ids ? ids.every((id) => (c[id] || 0) >= p) : Object.values(c).filter((n) => n >= p).length >= 4;
    };
    const range = eraRange(cfg);
    const less = RULES.freePer.filter((p) => p < per && fits(range, p)).pop();
    if (less) return `カードを${less * 4}枚（1地域${less}枚）にすれば、この年代で遊べます。`;
    if (cfg.era !== "all" && fits(eraRange({ era: "all" }), per)) return "年代を広げると遊べます（全時代なら遊べます）。";
    if (ids) {
      const all = freePool(data, eraRange({ era: "all" })).counts;
      const never = ids.filter((id) => (all[id] || 0) < RULES.freePer[0]);
      if (never.length) return `${never.map((id) => freeSuits(data).find((s) => s.id === id).name).join("・")}は全時代でも${RULES.freePer[0]}枚に足りないため、選べません。ほかの地域を選んでください。`;
      return "年代を広げるか、ほかの地域を選んでください。";
    }
    return "年代を広げてください。";
  }
  /** カードを選ぶ：地域（おまかせなら使える地域から4つ）と、各地域 per 枚。{suits: [id...4], keys: [key...]} */
  function drawDeck(data, cfg, rng) {
    const chk = freeCheck(data, cfg);
    if (!chk.ok) throw new Error(chk.reason);
    const pool = freePool(data, chk.range);
    const order = freeSort(chk.chosen || shuffle(chk.eligible.slice(), rng).slice(0, 4));
    const keys = [];
    order.forEach((id) => shuffle(pool.byArea[id].slice(), rng).slice(0, chk.per).forEach((c) => keys.push(c.key)));
    return { suits: order, keys };
  }
  /** 選んだカードから、buildSet と同じ形のカードセットを作る。赤黒は4地域に赤2・黒2を割り当て直す */
  function deckSet(data, deck) {
    const cat = Object.fromEntries((data.suits || []).map((s) => [s.id, s]));
    const ids = deck.suits.slice();
    const isRed = (id) => !!cat[id] && cat[id].group === "red";
    const natRed = ids.filter(isRed);
    const red = natRed.length === 2 ? natRed : ids.slice().sort((a, b) => (isRed(a) ? 0 : 1) - (isRed(b) ? 0 : 1)).slice(0, 2);
    const refs = ids.map((id) => ({ id, group: red.includes(id) ? "red" : "black", regions: [] }));
    const index = new Map((data.cards || []).map((c) => [c.key, c]));
    const assign = {};
    deck.keys.forEach((k) => { const c = index.get(k); if (c) assign[k] = c.area; });
    const tmp = Object.assign({}, data, { sets: { _deck: { name: "自由対局", suits: refs, keys: deck.keys, assign } } });
    const set = buildSet(tmp, "_deck");
    deck.keys.forEach((k) => { const c = index.get(k); if (c && !ids.includes(c.area)) set.problems.push("地域の合わないカード: " + k); });
    return set;
  }
  /**
   * 自由対局の局を作る。cfg：{era, from, to, per, regions, mode}。RULES（列・重ね方・空列・山札）は呼ぶ側で設定済み。
   * opts.deck を渡すと、そのカードと seed で配り直す（同じ配りで再挑戦）。
   * 返り値は newGame の局に deck・set・deckTries・dealMs を足したもの。見つからなければ例外（code "NO_DEAL"）。
   */
  function newFreeGame(data, cfg, seed, opts) {
    opts = opts || {};
    const t0 = Date.now();
    const budget = opts.budgetMs || RULES.freeBudgetMs;
    const maxDecks = opts.deck ? 1 : (opts.maxDecks || RULES.freeMaxDecks);
    let lastErr = null;
    for (let k = 0; k < maxDecks; k++) {
      if (k > 0 && Date.now() - t0 > budget) break;
      const s = ((seed >>> 0) + k * 104729) >>> 0 || 1;
      const deck = opts.deck || drawDeck(data, cfg, mulberry32(s ^ 0x5bd1e995));
      const set = deckSet(data, deck);
      if (set.problems.length) throw new Error(set.problems.join(" / "));
      try {
        // 同じ配りで再挑戦（opts.deck）は、前に見つかった配り方まで必ずたどるので時間の上限を付けない
        const g = newGame(set.cards, set.suits.map((x) => x.id), { seed: s, mode: cfg.mode, maxTries: RULES.freeTriesPerDeck, deadline: opts.deck ? 0 : t0 + budget });
        return Object.assign(g, { seed: s, deck: { suits: deck.suits.slice(), keys: deck.keys.slice() }, set, deckTries: k + 1, dealMs: Date.now() - t0 });
      } catch (e) {
        lastErr = e;
        if (opts.deck) throw e;
      }
    }
    const err = new Error("時間内に、解けることを確かめた配りを作れませんでした" + (lastErr ? "（" + lastErr.message + "）" : ""));
    err.code = "NO_DEAL";
    throw err;
  }

  HCS.Engine = {
    RULES, century, centuryLabel, yearLabel, fnv1a, cardKey, mulberry32, shuffle,
    dealPos, dealFromOrder, isCompleteDeal, clonePos, solve, hasAnyMove, newGame, attempt, draw, undo,
    noMovesLeft, canAutoComplete, autoStep, autoThreshold, remainingCount, foundationInfo, readyForFoundation, colorTargets,
    serialNumbers, serialOf, nextSerial, timelineEntries, regionTimeline, comparisonRows, recordClear, pauseClock, resumeClock, elapsed,
    getRun, isVisible, isPlaced, yearKnown, stars, isWonPos, passesLeft,
    startCards, endCards, isEndCard, foundationStart, buildSet,
    encodeMove, verifyPath, dealOrder, undosLeft, isDefeat,
    ERAS, FREE_ORDER, eraRange, normYear, freeSuits, freePool, freeCheck, drawDeck, deckSet, newFreeGame,
    _solverMoves: solverMoves, _applySolverMove: applySolverMove,
  };
})(typeof window !== "undefined" ? window : globalThis);
