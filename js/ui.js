/* 歴史カード・ソリティア v1.1：画面と操作（v1.0 で表紙・歴史制覇編、v1.1 で自由対局の年代・地域を追加、v1.1.1 で最終修正） */
(function () {
  "use strict";
  const E = HCS.Engine;
  const DATA = window.HCS_DATA;
  const BACKUPS = window.HCS_BACKUP_DEALS || {};
  const C = HCS.Campaign;                          // 歴史制覇編（v1.0）
  const STAGE_DEALS = window.HCS_STAGE_DEALS || {}; // 章ごとの、解き方を確かめた配り
  // 使う4地域（組）は、局のカードセットから決まる（v0.6）。useSuits() で切り替える
  let SUITS = [], SUIT = {}, SUIT_IDS = [], EM_URL = {};
  function useSuits(list) {
    SUITS = list;
    SUIT = Object.fromEntries(SUITS.map((s) => [s.id, s]));
    SUIT_IDS = SUITS.map((s) => s.id);
    EM_URL = Object.fromEntries(SUITS.map((s) => [s.id, url(emblem(s.id, s.color))]));
  }

  const STORE_SETTINGS = "hcs_settings_v3";
  const STORE_RECORDS = "hcs_records_v2";
  const $ = (id) => document.getElementById(id);
  const el = {
    board: $("board"), stock: $("stock"), waste: $("waste"), founds: $("founds"), tableau: $("tableau"),
    info: $("info"), status: $("status"), toast: $("toast"), warn: $("warn"), auto: $("btnAuto"),
    panel: $("panel"), now: $("now"), nowText: $("nowText"), settings: $("settingsBox"), pending: $("pending"),
    help: $("help"), clear: $("clear"),
    app: $("app"), cover: $("cover"), stages: $("stages"), defeat: $("defeat"), conquest: $("conquest"), about: $("about"), campBox: $("campBox"),
    timeline: $("timeline"), tlBody: $("tlBody"), tlSuits: $("tlSuits"), tlSub: $("tlSub"), btnTimeline: $("btnTimeline"), tlClock: $("tlClock"),
  };
  const MODE_NAME = { year: "年号表示", century: "世紀だけ", none: "年号を隠す" };
  const PASS_NAME = { inf: "山札何周でも", 2: "山札3周まで", 0: "山札1周だけ" };
  const STACK_NAME = { color: "赤黒交互", suit: "異地域", any: "年代順のみ" };
  const EMPTY_NAME = { free: "空列自由", king: "空列は起点札" };
  const MODE_SHORT = { year: "表示", century: "世紀だけ", none: "隠す" };
  const PASS_SHORT = { inf: "何周でも", 2: "3周まで", 0: "1周だけ" };
  const WIDE = window.matchMedia("(min-width: 900px) and (min-aspect-ratio: 1/1)");
  // 配り直したときに使われる設定（通し番号は表示だけなので、すぐ切り替わる）。v1.1：カードセット（set）の代わりに年代・地域・1地域の枚数
  const GAME_KEYS = ["era", "from", "to", "per", "regions", "cols", "stack", "empty", "mode", "passes"];
  const ERA_NAME = Object.fromEntries(E.ERAS.map((e) => [e.id, e.name]));

  /* ---------- 模様（SVG） ----------
   * 紋章は地域の定義（data/overlay/suits.json の emblem）で選ぶ。定義が無ければ id から（v0.5 までの4つ）。
   */
  const NS = 'xmlns="http://www.w3.org/2000/svg"';
  const EMBLEM_OF_ID = { jp: "sun", ea: "hex", eu: "crown", ww: "compass" };
  function emblem(suit, color) {
    const c = color || "currentColor";
    const kind = (SUIT[suit] && SUIT[suit].emblem) || EMBLEM_OF_ID[suit] || "compass";
    return emblemSvg(kind, c);
  }
  function emblemSvg(kind, c) {
    if (kind === "crescent") // 三日月と星
      return `<svg ${NS} viewBox="0 0 24 24"><path d="M14.6 3.2A9 9 0 1 0 14.6 20.8 7.2 7.2 0 1 1 14.6 3.2Z" fill="${c}"/><path d="M18.4 8.6 19.1 10.7 21.3 10.7 19.5 12 20.2 14.1 18.4 12.8 16.6 14.1 17.3 12 15.5 10.7 17.7 10.7Z" fill="${c}"/></svg>`;
    if (kind === "lotus") // 蓮
      return `<svg ${NS} viewBox="0 0 24 24"><path d="M12 3.4C14.6 6.4 14.6 12.4 12 16 9.4 12.4 9.4 6.4 12 3.4Z" fill="${c}"/><path d="M3 9.4C7.2 9.4 10.4 12.6 11.2 16.4 7 16.4 3.8 13.6 3 9.4ZM21 9.4C16.8 9.4 13.6 12.6 12.8 16.4 17 16.4 20.2 13.6 21 9.4Z" fill="${c}"/><rect x="4" y="18" width="16" height="1.8" rx=".6" fill="${c}"/></svg>`;
    if (kind === "wave") // 波
      return `<svg ${NS} viewBox="0 0 24 24"><g fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round"><path d="M2.5 9c2.4-3 4.8-3 7.2 0s4.8 3 7.2 0 3.6-2 4.6-1"/><path d="M2.5 14c2.4-3 4.8-3 7.2 0s4.8 3 7.2 0 3.6-2 4.6-1"/><path d="M2.5 19c2.4-3 4.8-3 7.2 0s4.8 3 7.2 0 3.6-2 4.6-1"/></g></svg>`;
    if (kind === "star") // 八芒星
      return `<svg ${NS} viewBox="0 0 24 24"><path d="M12 2 13.9 8.1 20 6 15.9 10.9 22 12 15.9 13.1 20 18 13.9 15.9 12 22 10.1 15.9 4 18 8.1 13.1 2 12 8.1 10.9 4 6 10.1 8.1Z" fill="${c}"/></svg>`;
    if (kind === "cross") { // 南十字（v1.1：オセアニア）
      const st = (x, y, r) => `<path d="M${x} ${y - r}L${x + r * .32} ${y - r * .32} ${x + r} ${y} ${x + r * .32} ${y + r * .32} ${x} ${y + r} ${x - r * .32} ${y + r * .32} ${x - r} ${y} ${x - r * .32} ${y - r * .32}Z" fill="${c}"/>`;
      return `<svg ${NS} viewBox="0 0 24 24">${st(12, 4.6, 3.4)}${st(12, 19.2, 3.6)}${st(5.4, 11.4, 3)}${st(18.4, 12.6, 2.8)}${st(15.2, 16, 1.6)}</svg>`;
    }
    if (kind === "drum") // 太鼓
      return `<svg ${NS} viewBox="0 0 24 24"><ellipse cx="12" cy="6" rx="7.5" ry="2.6" fill="${c}"/><path d="M4.5 6.4 7 19.4H17L19.5 6.4" fill="none" stroke="${c}" stroke-width="1.6"/><path d="M5.6 9 18.4 17M18.4 9 5.6 17" stroke="${c}" stroke-width="1"/></svg>`;
    if (kind === "yurt") // 天幕
      return `<svg ${NS} viewBox="0 0 24 24"><path d="M3 12.6 12 5 21 12.6Z" fill="${c}"/><path d="M4.6 12.6V19.6H19.4V12.6" fill="none" stroke="${c}" stroke-width="1.6"/><rect x="10.2" y="14.6" width="3.6" height="5" fill="${c}"/></svg>`;
    if (kind === "sun") { // 日輪
      let rays = "";
      for (let k = 0; k < 12; k++) {
        const a = (k * Math.PI) / 6, x1 = 12 + 7.4 * Math.cos(a), y1 = 12 + 7.4 * Math.sin(a), x2 = 12 + 10.6 * Math.cos(a), y2 = 12 + 10.6 * Math.sin(a);
        rays += `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${c}" stroke-width="1.5" stroke-linecap="round"/>`;
      }
      return `<svg ${NS} viewBox="0 0 24 24"><circle cx="12" cy="12" r="5.2" fill="${c}"/>${rays}</svg>`;
    }
    if (kind === "hex") { // 亀甲
      const hex = (r) => [...Array(6)].map((_, k) => { const a = Math.PI / 6 + (k * Math.PI) / 3; return (12 + r * Math.cos(a)).toFixed(2) + "," + (12 + r * Math.sin(a)).toFixed(2); }).join(" ");
      return `<svg ${NS} viewBox="0 0 24 24"><polygon points="${hex(10.4)}" fill="none" stroke="${c}" stroke-width="1.6"/><polygon points="${hex(5.6)}" fill="${c}"/></svg>`;
    }
    if (kind === "crown") { // 王冠
      return `<svg ${NS} viewBox="0 0 24 24"><path d="M3.6 17.6 4.6 7.6 9 11.6 12 4.8 15 11.6 19.4 7.6 20.4 17.6Z" fill="${c}"/><rect x="3.6" y="19" width="16.8" height="2.2" rx=".6" fill="${c}"/><circle cx="4.6" cy="6.4" r="1.2" fill="${c}"/><circle cx="12" cy="3.6" r="1.2" fill="${c}"/><circle cx="19.4" cy="6.4" r="1.2" fill="${c}"/></svg>`;
    }
    // compass：羅針（世界各地）
    return `<svg ${NS} viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.4" fill="none" stroke="${c}" stroke-width="1"/><path d="M12 1.2 14.1 9.9 22.8 12 14.1 14.1 12 22.8 9.9 14.1 1.2 12 9.9 9.9Z" fill="${c}"/></svg>`;
  }
  function compassRose(cx, cy, R, light, dark) {
    let s = "";
    const f = (p) => p[0].toFixed(2) + "," + p[1].toFixed(2);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 - Math.PI / 2;
      const r = k % 2 ? R * 0.56 : R;
      const tip = [cx + r * Math.cos(a), cy + r * Math.sin(a)];
      const l = [cx + R * 0.2 * Math.cos(a - Math.PI / 8), cy + R * 0.2 * Math.sin(a - Math.PI / 8)];
      const rr = [cx + R * 0.2 * Math.cos(a + Math.PI / 8), cy + R * 0.2 * Math.sin(a + Math.PI / 8)];
      s += `<polygon points="${cx},${cy} ${f(tip)} ${f(l)}" fill="${light}"/><polygon points="${cx},${cy} ${f(tip)} ${f(rr)}" fill="${dark}"/>`;
    }
    return s;
  }
  function cardBackSvg() {
    const b = "#b8955a", bl = "#e6cf98", bd = "#7a5f30";
    let ticks = "";
    for (let k = 0; k < 32; k++) {
      const a = (k * Math.PI) / 16, r1 = 25, r2 = k % 4 ? 26.6 : 28;
      ticks += `<line x1="${(50 + r1 * Math.cos(a)).toFixed(2)}" y1="${(66 + r1 * Math.sin(a)).toFixed(2)}" x2="${(50 + r2 * Math.cos(a)).toFixed(2)}" y2="${(66 + r2 * Math.sin(a)).toFixed(2)}" stroke="${b}" stroke-width=".7"/>`;
    }
    const corner = (x, y) => `<path d="M${x - 4} ${y}L${x} ${y - 4}L${x + 4} ${y}L${x} ${y + 4}Z" fill="${b}"/>`;
    return `<svg ${NS} viewBox="0 0 100 132" preserveAspectRatio="none">
      <defs><pattern id="l" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0H8M0 0V8" stroke="#2a3d61" stroke-width="1"/></pattern></defs>
      <rect width="100" height="132" fill="#1b2a44"/>
      <rect x="7" y="7" width="86" height="118" fill="url(#l)"/>
      <rect x="3.5" y="3.5" width="93" height="125" rx="4" fill="none" stroke="${b}" stroke-width="1.3"/>
      <rect x="7" y="7" width="86" height="118" rx="2" fill="none" stroke="${b}" stroke-width=".6" opacity=".75"/>
      ${corner(7, 7)}${corner(93, 7)}${corner(7, 125)}${corner(93, 125)}
      <circle cx="50" cy="66" r="29" fill="#1b2a44"/>
      <circle cx="50" cy="66" r="29" fill="none" stroke="${b}" stroke-width="1"/>
      <circle cx="50" cy="66" r="25" fill="none" stroke="${b}" stroke-width=".6"/>
      ${ticks}${compassRose(50, 66, 23, bl, bd)}
      <circle cx="50" cy="66" r="2.2" fill="${bl}"/>
    </svg>`;
  }
  function roseSvg() {
    const b = "#e6cf98";
    let ticks = "";
    for (let k = 0; k < 64; k++) {
      const a = (k * Math.PI) / 32, r2 = k % 8 ? 92 : 98;
      ticks += `<line x1="${(100 + 88 * Math.cos(a)).toFixed(2)}" y1="${(100 + 88 * Math.sin(a)).toFixed(2)}" x2="${(100 + r2 * Math.cos(a)).toFixed(2)}" y2="${(100 + r2 * Math.sin(a)).toFixed(2)}" stroke="${b}" stroke-width=".8"/>`;
    }
    return `<svg ${NS} viewBox="0 0 200 200"><circle cx="100" cy="100" r="88" fill="none" stroke="${b}" stroke-width="1"/><circle cx="100" cy="100" r="60" fill="none" stroke="${b}" stroke-width=".6"/>${ticks}${compassRose(100, 100, 84, b, "#9c8452")}</svg>`;
  }
  function noiseSvg(alpha, tint) {
    return `<svg ${NS} width="180" height="180"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 ${tint[0]}  0 0 0 0 ${tint[1]}  0 0 0 0 ${tint[2]}  0 0 0 ${alpha} 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>`;
  }
  function url(svg) { return `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s+/g, " "))}")`; }
  (function installArt() {
    const r = document.documentElement.style;
    r.setProperty("--back", url(cardBackSvg()));
    r.setProperty("--rose", url(roseSvg()));
    r.setProperty("--noise", url(noiseSvg(0.09, [0, 0, 0])));
    r.setProperty("--paper", url(noiseSvg(0.07, [0.35, 0.25, 0.1])));
  })();

  /* ---------- 保存（個人情報は扱わない。設定と記録だけ） ---------- */
  function load(key, def) {
    try { return JSON.parse(localStorage.getItem(key)) || def; } catch (e) { return def; }
  }
  function save(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 保存できない環境でも遊べる */ }
  }
  // 場札の重ね方（v0.5）：標準は「異地域」。v0.4.1 までの保存設定には stack が無いので、標準が入る
  // 空列（v0.6）：標準は「自由」（v0.5 までと同じ）。「起点札」は比較試験用
  // v1.1：年代（era・年代指定の from/to）・地域（regions："auto"＝おまかせ、または4地域の id を「,」でつなぐ）・1地域の枚数（per）
  const DEFAULTS = { mode: "year", passes: "inf", era: "all", from: null, to: null, per: 8, regions: "auto", pick: [], cols: 5, stack: "suit", empty: "free", nums: "off", seenHelp: false };
  const savedSettings = load(STORE_SETTINGS, {}) || {};
  const settings = Object.assign({}, DEFAULTS, savedSettings);
  // v1.0 までの保存設定（カードセット set）を引き継ぐ：30枚→1地域8枚（32枚）、40枚→1地域10枚（40枚）。年代は全時代、地域はおまかせ
  if (settings.set !== undefined) {
    if (savedSettings.per === undefined) settings.per = settings.set === "proto40" ? 10 : 8;
    delete settings.set;
  }
  if (!ERA_NAME[settings.era]) settings.era = DEFAULTS.era;
  if (!E.RULES.freePer.includes(+settings.per)) settings.per = DEFAULTS.per;
  settings.per = +settings.per;
  settings.from = E.normYear(settings.from); settings.to = E.normYear(settings.to);
  const FREE_IDS = E.freeSuits(DATA).map((s) => s.id);
  settings.pick = (Array.isArray(settings.pick) ? settings.pick : []).filter((id, k, a) => FREE_IDS.includes(id) && a.indexOf(id) === k).slice(0, 4);
  if (settings.regions !== "auto") {
    const ids = String(settings.regions || "").split(",").filter((id) => FREE_IDS.includes(id));
    settings.regions = ids.length ? ids.join(",") : "auto";
  }
  if (!STACK_NAME[settings.stack]) settings.stack = DEFAULTS.stack;
  if (!EMPTY_NAME[settings.empty]) settings.empty = DEFAULTS.empty;

  /* ---------- 歴史制覇編の進み具合（v1.0） ----------
   * 壊れていて読めない部分があれば、読める部分だけで続ける（元の文字列は hcs_campaign_v1_broken に残す）。
   */
  let camp = C.fresh(), campBroken = false;
  (function loadCamp() {
    let raw = null;
    try { raw = localStorage.getItem(C.STORE); } catch (e) { raw = null; }
    const r = C.parse(raw);
    camp = r.p; campBroken = r.broken;
    if (r.broken) {
      try { localStorage.setItem(C.STORE + "_broken", String(raw).slice(0, 4000)); } catch (e) { /* 保存できなくても続ける */ }
      saveCamp();
    }
  })();
  function saveCamp() {
    try { localStorage.setItem(C.STORE, C.serialize(camp)); } catch (e) { /* 保存できない環境でも遊べる */ }
  }

  let g = null;           // ゲーム
  let sel = null;         // 選択中 {from:"tab",col,at} | {from:"waste"}
  let fx = {};            // 次の描画で付ける演出 {i: "flip"|"stamp"|"shake miss"}
  let glowSuit = null;    // 光らせる年表
  let autoRunning = false;
  let stuckToken = 0;
  let clearPending = false; // クリア演出の途中で年表を開いたとき、完成画面は年表を閉じてから出す
  const tlOpen = () => !el.timeline.hidden;

  /** カードセット（使う4地域・カード）。地域の名前・色・紋章・赤黒は、セットの設定から付け直したものを使う */
  function setOf(setId) {
    return E.buildSet(DATA, setId);
  }
  function applyRules(cfg) {
    E.RULES.passes = cfg.passes === "inf" ? Infinity : +cfg.passes;
    E.RULES.columns = +cfg.cols;
    E.RULES.stack = STACK_NAME[cfg.stack] ? cfg.stack : "color";
    E.RULES.empty = cfg.empty === "king" ? "king" : "free";
  }
  useSuits(setOf("proto40").suits); // 最初の局を配るまでの仮の4地域
  /** 設定から局の設定を作る（v1.1）。年代指定でないときは from/to を持たない。地域の id は決まった並びにそろえる */
  function pickCfg(o) {
    const cfg = Object.fromEntries(GAME_KEYS.map((k) => [k, o[k]]));
    if (cfg.era !== "custom") { cfg.from = null; cfg.to = null; }
    else { cfg.from = E.normYear(cfg.from); cfg.to = E.normYear(cfg.to); }
    cfg.per = +cfg.per;
    cfg.cols = +cfg.cols;
    if (cfg.regions !== "auto") {
      const ids = String(cfg.regions || "").split(",").filter(Boolean);
      cfg.regions = E.FREE_ORDER.filter((id) => ids.includes(id)).concat(ids.filter((id) => !E.FREE_ORDER.includes(id))).join(",");
    }
    return cfg;
  }

  /* ---------- ゲーム開始 ----------
   * cfg を省くと、いま選ばれている設定で配る。「同じ配り方で再挑戦」は、いまの局の設定（g.cfg）と番号で配り直す。
   */
  function start(seed, cfg) {
    return begin({ seed, cfg });
  }
  /** 年代の書き方（v1.1）：全時代／古代 など。年代指定は「前300〜300年」 */
  function eraText(cfg, withRange) {
    if (cfg.era === "custom") {
      const r = E.eraRange(cfg);
      return r[0] === null || r[1] === null ? "年代指定" : `${E.yearLabel(r[0]).replace(/年$/, "")}〜${E.yearLabel(r[1])}`;
    }
    const e = E.ERAS.find((x) => x.id === cfg.era) || E.ERAS[0];
    if (!withRange || e.id === "all") return e.name;
    return `${e.name}（${e.from === null ? "" : E.yearLabel(e.from).replace(/年$/, "")}〜${e.to === null ? "" : E.yearLabel(e.to)}）`;
  }
  /**
   * 歴史制覇編の章を始める（v1.0）。規則は章の設定で決まり、自由対局の設定は変えない。
   * how："same"＝いまの配りで／"other"＝次の配りへ進めて／省略＝保存してある配りで。開いていない章は始めない。
   */
  function startStage(n, how) {
    const st = C.stage(n);
    if (!st || !C.isUnlocked(camp, n)) return false;
    const list = STAGE_DEALS[n] || [];
    if (how === "other" && list.length > 1) { C.nextDeal(camp, n, list.length); saveCamp(); }
    const idx = C.dealIndex(camp, n, list.length);
    return begin({ cfg: st.cfg, stage: st, deal: list[idx], dealIdx: idx, dealCount: list.length });
  }
  function begin(o) {
    let seed = o.seed;
    if (!seed) seed = 1 + Math.floor(Math.random() * 99999);
    const cfg = Object.assign({}, o.cfg || pickCfg(settings));
    applyRules(cfg);
    let ng, set;
    try {
      if (o.stage || cfg.set) {
        // 決まったカードセット（歴史制覇編の章。テストでも使う）
        set = setOf(cfg.set);
        if (set.problems.length) throw new Error(set.problems.join(" / "));
        const ids = set.suits.map((s) => s.id);
        if (o.stage) {
          // 章の配り：添えてある解き方を、規則どおりの手で再生できることを確かめてから使う（engine の newGame）
          if (!o.deal) throw new Error("章の配りがありません");
          ng = E.newGame(set.cards, ids, { seed: o.deal.seed, mode: cfg.mode, deal: o.deal, undoLimit: o.stage.undo });
        } else {
          ng = E.newGame(set.cards, ids, { seed, mode: cfg.mode, backups: BACKUPS[cfg.set + "|" + cfg.cols] || [] });
        }
      } else {
        // 自由対局（v1.1）：年代・地域の条件から毎回カードを選び、解けると確かめた配りだけを使う。同じ配りで再挑戦なら、同じカードと番号で
        const chk = E.freeCheck(DATA, cfg);
        if (!chk.ok) { const err = new Error(chk.reason); err.code = "NO_CARDS"; throw err; }
        ng = E.newFreeGame(DATA, cfg, seed, o.deck ? { deck: o.deck } : {});
        set = ng.set;
      }
    } catch (e) {
      toast(o.stage ? "この章の配りを読み込めませんでした。ページを開き直してください。"
        : e.code === "NO_CARDS" ? e.message
        : e.code === "NO_DEAL" ? "時間内に、解けると確かめた配りを作れませんでした。もう一度「配る」を押すか、規則をゆるめてください（山札の周回を増やす・空いた列を自由に・枚数を減らす）。"
        : "配り方を確かめられませんでした。もう一度「配る」を押してください。", "bad");
      if (g) applyRules(g.cfg);
      return false;
    }
    g = ng;
    g.cfg = cfg;
    g.set = set;
    g.camp = o.stage ? o.stage.n : null;  // 歴史制覇編の章（自由対局は null）
    g.dealIdx = o.stage ? o.dealIdx : null;
    g.dealCount = o.dealCount || 0;
    useSuits(set.suits);
    if (!SUIT[tlSuit]) tlSuit = SUIT_IDS[0];
    // 記録の区分。赤黒交互・空列自由は v0.4.1 までと同じ区分（記録を引き継ぐ）、ほかの規則は別に数える
    // v1.1：自由対局の記録は「年代・1地域の枚数・地域の選び方」ごと（カードは毎回変わる）
    const setPart = cfg.set || ["v11", cfg.era === "custom" ? `${cfg.from}~${cfg.to}` : cfg.era, cfg.per * 4, cfg.regions === "auto" ? "auto" : cfg.regions].join(":");
    g.settingsKey = [cfg.mode, cfg.passes, setPart, cfg.cols].join("|") + (cfg.stack === "color" ? "" : "|" + cfg.stack) + (cfg.empty === "king" ? "|king" : "");
    sel = null; fx = {}; autoRunning = false; clearPending = false;
    el.warn.hidden = true;
    el.panel.classList.remove("open");
    el.now.setAttribute("aria-expanded", "false");
    closeTimeline(false);
    el.clear.hidden = true;
    el.defeat.hidden = true;
    el.conquest.hidden = true;
    el.warn.textContent = WARN_FREE;
    applyModeUi();
    showInfoDefault();
    markSegs();
    renderHelpRules();
    render(false);
    return true;
  }
  const WARN_FREE = el.warn.textContent;
  const WARN_CAMP = "動かせるカードがありません。「戻す」で前に戻るか、「この章」の欄から再挑戦してください。";
  /** 自由対局と歴史制覇編で、操作盤の中身と「配る」ボタンを切り替える */
  const ICON_DEAL = '<rect x="3.5" y="6" width="10" height="14" rx="1.6"/><rect x="10.5" y="3.5" width="10" height="14" rx="1.6"/>';
  const ICON_TOC = '<path d="M5 4.5h11.5a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2Z"/><path d="M5 17.5a2 2 0 0 1 2-2h11.5"/><path d="M8.5 8h6M8.5 11h4"/>';
  function applyModeUi() {
    const c = !!(g && g.camp);
    el.settings.hidden = c;
    el.campBox.hidden = !c;
    $("newLabel").textContent = c ? "目次" : "配る";
    $("btnNew").title = c ? "歴史制覇編の目次" : "新しく配る";
    $("newIcon").innerHTML = c ? ICON_TOC : ICON_DEAL;
    document.body.classList.toggle("in-camp", c);
    if (c) renderCampBox();
  }
  /** 章の規則の一覧（目次・操作盤で使う） */
  function stageRules(st) {
    const c = st.cfg;
    return [`${DATA.sets[c.set].keys.length}枚・${c.cols}列`, `重ね方：${STACK_NAME[c.stack]}`, `空いた列：${c.empty === "king" ? "起点札だけ" : "自由"}`,
      `年号：${MODE_SHORT[c.mode]}`, `山札：${PASS_SHORT[c.passes]}`, `戻す：${st.undo == null ? "何回でも" : st.undo + "回まで"}`];
  }
  function stageShort(st) {
    const c = st.cfg;
    return `${DATA.sets[c.set].keys.length}枚・${c.cols}列${c.empty === "king" ? "・空列は起点札" : ""}・年号${MODE_SHORT[c.mode]}・山札${PASS_SHORT[c.passes]}・戻す${st.undo == null ? "何回でも" : st.undo + "回"}`;
  }
  function renderCampBox() {
    const st = C.stage(g.camp);
    $("campNo").textContent = `第${st.roman}章`;
    $("campName").textContent = st.name;
    $("campLead").textContent = st.lead;
    $("campRules").innerHTML = stageRules(st).map((t) => `<li>${escapeHtml(t)}</li>`).join("") +
      (g.dealCount ? `<li class="dim">配り ${g.dealIdx + 1} / ${g.dealCount}</li>` : "");
  }

  /* ---------- 大きさ ---------- */
  let size = {};
  function layoutSizes() {
    const wide = WIDE.matches;
    const W = el.board.clientWidth - 8;
    const cols = g ? g.columns : +settings.cols;
    const gap = W < 420 ? 4 : W < 700 ? 8 : 14;
    // 幅で決まる大きさ。PC・iPad横画面では、縦にも収まるように上限をかける（上段＋場札で約5.2枚分の高さ）
    let cw = Math.floor((W - gap * (cols - 1)) / cols);
    cw = Math.min(cw, wide ? 158 : 118);
    if (wide) cw = Math.min(cw, Math.floor((window.innerHeight - 80) / 5.2));
    cw = Math.max(cw, 50);
    const tw = Math.floor(Math.min(cw, (W - gap * 5) / 6));
    const ch = Math.round(cw * 1.36), th = Math.round(tw * 1.36);
    const r = document.documentElement.style;
    r.setProperty("--gap", gap + "px");
    r.setProperty("--cols", cols);
    r.setProperty("--cw", cw + "px"); r.setProperty("--ch", ch + "px");
    r.setProperty("--tw", tw + "px"); r.setProperty("--th", th + "px");
    const fsY = Math.max(11, Math.min(32, cw * 0.235));
    const fsL = Math.max(10, Math.min(23, cw * 0.162));
    const head = cw * 0.06 + fsY * 1.45;
    return {
      cw, ch, fsY, fsL,
      upOff: Math.round(head + fsL * 1.24 * 2 + 4),
      minUp: Math.round(head + fsL * 1.24 + 3),
      downOff: Math.max(6, Math.round(cw * 0.12)),
    };
  }

  /* ---------- 描画 ---------- */
  function yearText(i) {
    const c = g.cards[i];
    if (E.yearKnown(g, i)) return { t: c.year > 0 ? String(c.year) : "前" + -c.year, cls: "" };
    if (g.mode === "century") return { t: E.centuryLabel(c.year), cls: "small" };
    return { t: "？", cls: "unknown" };
  }
  function cardEl(i, opts) {
    opts = opts || {};
    const c = g.cards[i];
    const s = SUIT[c.suit];
    const d = document.createElement("div");
    d.className = "card up g-" + c.group + " s-" + c.suit + (isKingCard(i) ? " endcard" : "");
    d.style.setProperty("--suit", s.color);
    d.style.setProperty("--em", EM_URL[c.suit]);
    d.style.setProperty("--fs-y", size.fsY + "px");
    d.style.setProperty("--fs-l", size.fsL + "px");
    const y = yearText(i);
    const num = showNums() ? E.serialOf(g, i) : null;
    d.innerHTML = `<div class="c-head"><span class="c-year ${y.cls}"></span>` + (num != null ? `<span class="c-num" title="${escapeHtml(s.name)}の${num}番目">${num}</span>` : "") +
      `<span class="c-em">${emblem(c.suit)}</span></div><div class="c-label"></div>` +
      (opts.foot ? `<div class="c-foot"></div>` : "") + (opts.ready ? `<span class="c-ready" title="年表に置けます"></span>` : "");
    if (isKingCard(i)) d.title = "起点札（この地域で一番新しい出来事）：空いた列に置けます";
    d.querySelector(".c-year").textContent = y.t;
    d.querySelector(".c-label").textContent = c.label;
    if (opts.foot) d.querySelector(".c-foot").textContent = c.region;
    d.dataset.i = i;
    if (fx[i]) d.classList.add(...fx[i].split(" "));
    return d;
  }
  /** 起点札（空列に置ける、各地域で一番新しい出来事）の印は、空列を起点札に限る局だけで出す */
  function isKingCard(i) {
    return !!g && g.empty === "king" && E.isEndCard(g.cards, i);
  }
  /** 起点札の印：真鍮の小さな菱形の紋 */
  function kingSeal() {
    return `<svg ${NS} viewBox="0 0 16 16"><path d="M8 .8 15.2 8 8 15.2 .8 8Z" fill="#c9a35c" stroke="#7a5f30" stroke-width=".8"/><path d="M8 4 12 8 8 12 4 8Z" fill="none" stroke="#fbf3df" stroke-width="1"/><circle cx="8" cy="8" r="1.2" fill="#fbf3df"/></svg>`;
  }
  /** 年表の起点の表示（v0.6）：その組でまだ1枚も置いていないとき、最初に置くべき出来事を薄く示す */
  function startHtml(s) {
    const st = E.foundationStart(g, s.id);
    if (!st || !st.length) return `<div class="f-empty">${emblem(s.id)}<span>${escapeHtml(s.name)}</span></div>`;
    const c = g.cards[st[0]];
    const yr = g.mode === "year" ? E.yearLabel(c.year) : g.mode === "century" ? E.centuryLabel(c.year) : "";
    const more = st.length > 1 ? `<span class="fs-more">ほか${st.length - 1}枚（同年）</span>` : "";
    return `<div class="f-empty f-start" title="${escapeHtml(s.name)}の起点：${escapeHtml(st.map((i) => g.cards[i].label).join("・"))}">` +
      `<span class="fs-h">${emblem(s.id)}<b>${escapeHtml(s.name)}</b><i class="fs-hk">起点</i></span>` +
      `<span class="fs-tag">起点</span>` + (yr ? `<span class="fs-y">${yr}</span>` : "") +
      `<span class="fs-l">${escapeHtml(c.label)}</span>${more}</div>`;
  }
  function backEl() {
    const d = document.createElement("div");
    d.className = "card down";
    return d;
  }
  /** 通し番号を表示するか（試験モード。年号を表示している局だけ） */
  function showNums() {
    return settings.nums === "on" && g && g.mode === "year";
  }
  /** ▲印：年号表示で、通し番号を表示していないときだけ（番号があれば年表の「次」と見比べられるので不要） */
  function isReady(i) {
    return g.mode === "year" && !showNums() && !g.finishedAt && E.readyForFoundation(g, i);
  }
  function availableHeight() {
    const top = el.tableau.getBoundingClientRect().top + window.scrollY;
    return Math.max(260, window.innerHeight - top - el.info.offsetHeight - 14);
  }
  function captureRects() {
    const m = new Map();
    el.board.querySelectorAll(".card[data-i]").forEach((n) => m.set(n.dataset.i, n.getBoundingClientRect()));
    return m;
  }

  /** animate が true なら、前の位置から新しい位置へカードを滑らせる（FLIP）。from で前の位置を上書きできる（ドラッグ後） */
  function render(animate, from) {
    const before = animate ? captureRects() : null;
    if (before && from) from.forEach((r, k) => before.set(k, r));
    size = layoutSizes();
    const p = g.pos;
    const isSel = (src) => sel && sel.from === src.from && (sel.from === "waste" || (sel.col === src.col && src.at >= sel.at));

    // 山札
    el.stock.innerHTML = "";
    const left = E.passesLeft(p);
    if (p.stock.length) {
      el.stock.appendChild(backEl());
      el.stock.insertAdjacentHTML("beforeend", `<span class="plate">${p.stock.length}</span>`);
    } else if (p.waste.length) {
      el.stock.innerHTML = `<span class="recycle ${left > 0 ? "" : "off"}" title="${left > 0 ? "めくったカードを山札に戻す" : "もう戻せません"}"><svg viewBox="0 0 24 24"><path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M19.5 4.5V8h-3.5"/></svg></span>` +
        (left !== Infinity ? `<span class="plate">あと${left}</span>` : "");
    }
    // 捨て札
    el.waste.innerHTML = "";
    if (p.waste.length) {
      const i = p.waste[p.waste.length - 1];
      const d = cardEl(i, { ready: isReady(i) });
      d.dataset.src = "waste";
      if (isSel({ from: "waste" })) d.classList.add("sel");
      el.waste.appendChild(d);
    }
    // 年表
    el.founds.innerHTML = "";
    for (const s of SUITS) {
      const f = document.createElement("div");
      f.className = "pile found s-" + s.id + (glowSuit === s.id ? " glow" : "");
      f.dataset.drop = "found:" + s.id;
      f.style.setProperty("--suit", s.color);
      const info = E.foundationInfo(g, s.id);
      if (info.top != null) {
        const d = cardEl(info.top);
        d.style.cursor = "pointer";
        f.appendChild(d);
      } else {
        f.innerHTML = startHtml(s);
      }
      const next = showNums() ? E.nextSerial(g, s.id) : null;
      const plate = !info.remaining ? "完" : (next != null ? `次${next}` : `残${info.remaining}`) + (info.hidden ? `・伏${info.hidden}` : "");
      f.insertAdjacentHTML("beforeend", `<span class="plate">${plate}</span>`);
      el.founds.appendChild(f);
    }
    glowSuit = null;
    // 場札
    el.tableau.innerHTML = "";
    const avail = availableHeight();
    p.tab.forEach((col, c) => {
      const cd = document.createElement("div");
      cd.className = "col";
      cd.dataset.drop = "tab:" + c;
      cd.innerHTML = g.empty === "king" ? `<div class="slot king">${kingSeal()}<span>起点札</span></div>` : `<div class="slot">✦</div>`;
      let upOff = size.upOff;
      const need = col.down.length * size.downOff + Math.max(0, col.up.length - 1) * upOff + size.ch;
      if (need > avail && col.up.length > 1)
        upOff = Math.max(size.minUp, Math.floor((avail - size.ch - col.down.length * size.downOff) / (col.up.length - 1)));
      let y = 0;
      col.down.forEach(() => { const b = backEl(); b.style.top = y + "px"; cd.appendChild(b); y += size.downOff; });
      col.up.forEach((i, at) => {
        const last = at === col.up.length - 1;
        const d = cardEl(i, { foot: last, ready: last && isReady(i) });
        d.style.top = y + "px";
        d.dataset.src = "tab:" + c + ":" + at;
        if (isSel({ from: "tab", col: c, at })) d.classList.add("sel");
        cd.appendChild(d);
        if (!last) y += upOff;
      });
      cd.style.height = Math.max(size.ch, y + size.ch) + "px";
      el.tableau.appendChild(cd);
    });
    // 置ける候補（色だけで判断した目安。年代の正誤は漏らさない）
    if (sel) {
      const t = E.colorTargets(g, sel);
      t.cols.forEach((c) => el.tableau.children[c].classList.add("target-ok"));
      if (t.found) el.founds.children[SUITS.findIndex((s) => s.id === t.found)].classList.add("target-ok");
    }
    fx = {};
    if (before) slide(before);
    const canAuto = !autoRunning && E.canAutoComplete(g);
    el.auto.hidden = !canAuto;
    if (canAuto) el.auto.innerHTML = `年表を仕上げる<small>残り${E.remainingCount(g)}枚</small>`;
    renderStatus();
  }
  function slide(before) {
    el.board.querySelectorAll(".card[data-i]").forEach((n) => {
      const r0 = before.get(n.dataset.i);
      if (!r0 || !n.animate) return;
      const r1 = n.getBoundingClientRect();
      const dx = r0.left - r1.left, dy = r0.top - r1.top;
      if (Math.abs(dx) + Math.abs(dy) < 2) return;
      n.style.zIndex = 40;
      const a = n.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" });
      a.onfinish = a.oncancel = () => { n.style.zIndex = ""; };
    });
  }

  function fmtTime(ms) {
    const s = Math.floor(ms / 1000);
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }
  function renderStatus() {
    const placed = SUITS.reduce((n, s) => n + g.pos.found[s.id].length, 0);
    const t = E.elapsed(g);
    const left = E.passesLeft(g.pos);
    const ul = E.undosLeft(g);
    let parts;
    if (g.camp) {
      // 歴史制覇編：章・残りの枚数・山札と戻すの残り回数を、いつも見えるようにする（緊張感の演出）
      const st = C.stage(g.camp);
      parts = [`<b>第${st.roman}章 ${st.name}</b>`, `残り ${g.cards.length - placed}枚`, fmtTime(t)];
      if (left !== Infinity) parts.push(`<span class="${left ? "" : "zero"}">めくり直し あと${left}</span>`);
      if (ul !== Infinity) parts.push(`<span class="${ul ? "" : "zero"}">戻す あと${ul}</span>`);
    } else {
      parts = [`No.${g.seed}`, `年表 ${placed}/${g.cards.length}`, fmtTime(t)];
      if (left !== Infinity) parts.push(`めくり直し あと${left}`);
    }
    el.status.innerHTML = parts.map((x) => `<span>${x}</span>`).join("") + (g.mistakes ? `<span class="dim">ミス${g.mistakes}</span>` : "");
    $("btnUndo").disabled = !g.hist.length || !!g.finishedAt || autoRunning || ul <= 0;
    const un = $("undoN");
    un.hidden = ul === Infinity;
    un.textContent = ul === Infinity ? "" : String(ul);
    el.btnTimeline.disabled = autoRunning;
  }
  setInterval(() => { if (g && g.startedAt && !g.finishedAt) renderStatus(); }, 1000);

  /* ---------- 説明札・通知 ---------- */
  function showInfoDefault() {
    if (g && g.camp && !g.moves) {
      const st = C.stage(g.camp);
      el.info.innerHTML = `<div class="i-main"></div><div class="i-sub"></div>`;
      el.info.firstChild.textContent = `第${st.roman}章　${st.name}`;
      el.info.lastChild.textContent = st.lead + "　カードをタップして選び、置きたい場所をタップ（ドラッグも可）。";
      return;
    }
    if (g && !g.camp && !g.cfg.set && !g.moves) {
      // v1.1：この局の4地域と年代（毎回変わる）
      el.info.innerHTML = `<div class="i-main areas-now"></div><div class="i-sub"></div>`;
      el.info.firstChild.innerHTML = SUITS.map((s) => `<span class="chip" style="--suit:${s.color}">${emblem(s.id, "#fbf3df")}${escapeHtml(s.name)}</span>`).join("");
      el.info.lastChild.textContent = `${eraText(g.cfg, true)}から各地域${g.cfg.per}枚。カードをタップして選び、置きたい場所をタップ（ドラッグも可）。`;
      return;
    }
    el.info.innerHTML = `<div class="i-sub">カードをタップして選び、置きたい場所をタップ（ドラッグも可）。選んだカードをもう一度タップすると年表へ送ります。</div>`;
  }
  function chip(c) {
    const s = SUIT[c.suit];
    return `<span class="chip" style="--suit:${s.color}">${emblem(c.suit, "#fbf3df")}${escapeHtml(c.region)}</span>`;
  }
  function showCardInfo(i, extra) {
    const c = g.cards[i];
    const known = E.yearKnown(g, i);
    const era = known ? E.yearLabel(c.year) : g.mode === "century" ? E.centuryLabel(c.year) : "";
    const placed = E.isPlaced(g, i);
    el.info.innerHTML = "";
    const m = document.createElement("div"); m.className = "i-main";
    m.style.setProperty("--suit", SUIT[c.suit].color);
    m.innerHTML = chip(c) + (era ? `<span class="yr">${era}</span>` : "");
    m.appendChild(document.createTextNode(c.title));
    el.info.appendChild(m);
    const text = placed ? c.desc : extra || "";
    if (text) { const sub = document.createElement("div"); sub.className = "i-sub"; sub.textContent = text; el.info.appendChild(sub); }
  }
  function showFoundationInfo(suit) {
    const s = SUIT[suit];
    const f = E.foundationInfo(g, suit);
    const t = `${s.name}の年表（${f.placed}/${f.total}）`;
    let sub;
    const st = E.foundationStart(g, suit);
    if (!f.remaining) sub = "この組はすべて並びました。";
    else if (st && st.length) {
      const names = st.map((i) => {
        const c = g.cards[i];
        const yr = g.mode === "year" ? E.yearLabel(c.year) : g.mode === "century" ? E.centuryLabel(c.year) : "";
        return (yr ? yr + "の" : "") + "「" + c.label + "」";
      });
      sub = `最初に置くのは、この地域で一番古い出来事（起点）：${names.join("、")}${st.length > 1 ? "（同じ年なので、どちらからでも）" : ""}。場や山札から探して、ここへ送ってください。`;
    } else {
      sub = `次に置けるのは、残り${f.remaining}枚のうち一番古い出来事です。`;
      sub += f.hidden ? `そのうち${f.hidden}枚は、まだ見えていません（${f.whereText}）。` : "残りはすべて場に見えています。";
      if (f.top != null) { const c = g.cards[f.top]; sub += `直前に置いたのは ${E.yearLabel(c.year)}「${c.label}」。`; }
    }
    el.info.innerHTML = `<div class="i-main"></div><div class="i-sub"></div>`;
    el.info.firstChild.textContent = t;
    el.info.lastChild.textContent = sub;
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }
  let toastTimer = 0;
  function toast(msg, kind) {
    el.toast.textContent = msg;
    el.toast.className = "toast show " + (kind || "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.toast.className = "toast"), kind === "bad" ? 3200 : 2000);
  }

  /* ---------- 手を打つ ---------- */
  function doAttempt(src, dst, from) {
    if (tlOpen()) return { ok: false, reason: "viewing" };
    const run = E.getRun(g, src);
    const r = E.attempt(g, src, dst);
    sel = null;
    if (r.ok) {
      if (r.flipped != null) fx[r.flipped] = "flip";
      if (r.placed != null) {
        fx[r.placed] = "stamp";
        glowSuit = g.cards[r.placed].suit;
        showCardInfo(r.placed);
      } else if (run) showInfoDefault();
      render(true, from);
      if (r.won) celebrate();
      else scheduleStuckCheck();
      return r;
    }
    if (r.reason === "year") {
      (r.cards || []).forEach((i) => (fx[i] = "shake miss"));
      toast(r.msg, "bad");
      if (run) showCardInfo(run[0], r.msg);
    } else if (r.msg) {
      if (run) fx[run[0]] = "shake";
      toast(r.msg);
    }
    render(true, from);
    return r;
  }
  function scheduleStuckCheck() {
    const token = ++stuckToken;
    el.warn.hidden = true;
    setTimeout(() => {
      if (token !== stuckToken || !g || g.finishedAt) return;
      const stuck = E.noMovesLeft(g);
      if (g.camp) { el.warn.hidden = true; if (stuck) showDefeat(); return; }
      el.warn.hidden = !stuck;
    }, 80);
  }
  /**
   * 歴史制覇編の手詰まり・敗北（v1.0）。「戻す」が残っていれば「手詰まり」（戻して続けられる）、
   * 残っていなければ「敗北」。どちらでも、同じ配りの再挑戦・別の配り・目次を選べる。進み具合は変えない。
   */
  function showDefeat() {
    if (!g || !g.camp || g.finishedAt || tlOpen()) return;
    const ul = E.undosLeft(g), canUndo = g.hist.length > 0 && ul > 0;
    g.lost = !canUndo;
    $("defeatTitle").textContent = canUndo ? "手詰まり" : "敗北";
    $("defeatSeal").textContent = canUndo ? "止" : "敗";
    $("defeatText").textContent = canUndo
      ? `動かせるカードがありません。「戻す」で前の局面に戻って、別の手を試せます（${ul === Infinity ? "何回でも" : "あと" + ul + "回"}）。`
      : `動かせるカードがなく、「戻す」も${g.hist.length ? "使い切りました" : "使えません"}。この局は敗北です。同じ配りで再挑戦するか、別の配りで挑戦してください。開いた章は、そのまま残ります。`;
    $("defUndo").hidden = !canUndo;
    el.defeat.hidden = false;
    focusTo(el.defeat.querySelector(canUndo ? "#defUndo" : '[data-def="same"]'));
  }
  el.defeat.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-def]");
    if (!b || !g) return;
    const a = b.dataset.def;
    el.defeat.hidden = true;
    if (a === "undo") doUndo();
    else if (a === "same") startStage(g.camp, "same");
    else if (a === "other") startStage(g.camp, "other");
    else if (a === "toc") openToc();
    else if (a === "board") { el.warn.textContent = WARN_CAMP; el.warn.hidden = false; }
  });

  /* ---------- 自動完成 ---------- */
  /** 残りを古い順に1枚ずつ年表へ。最初はゆっくり、だんだん速く（連続して収まる気持ちよさ） */
  function runAuto() {
    if (autoRunning || tlOpen() || !E.canAutoComplete(g)) return;
    autoRunning = true; sel = null;
    el.auto.hidden = true;
    let delay = 300;
    const step = () => {
      const r = E.autoStep(g);
      if (!r) { autoRunning = false; render(true); return; }
      fx[r.placed] = "stamp";
      glowSuit = g.cards[r.placed].suit;
      showCardInfo(r.placed);
      render(true);
      if (r.won) { autoRunning = false; celebrate(); return; }
      delay = Math.max(95, delay * 0.82);
      setTimeout(step, delay);
    };
    step();
  }

  /* ---------- クリア ----------
   * 記録の更新（recordClearOnce）と表示（showClear）を分けた。記録は1局につき1回だけ。
   * 年表の閲覧（openTimeline）は記録に一切触れない。
   */
  function celebrate() {
    el.warn.hidden = true;
    if (g.camp) recordStageOnce(); else recordClearOnce();
    renderStatus();
    [...el.founds.children].forEach((f, k) => setTimeout(() => f.classList.add("shine"), 120 * k));
    const gg = g;
    setTimeout(() => {
      if (g !== gg) return;           // その間に配り直した
      if (tlOpen()) clearPending = true; // 年表を見ている：閉じたときに出す
      else showClear();
    }, 1000);
  }
  function recordClearOnce() {
    const rec = load(STORE_RECORDS, {});
    const res = E.recordClear(g, rec, g.settingsKey);
    if (res.counted) save(STORE_RECORDS, rec);
    return res;
  }
  /** 歴史制覇編のクリアの記録（1局につき1回）。記録したら、その章の次の配りへ進める（同じ章をまた遊ぶと別の配りになる） */
  function recordStageOnce() {
    if (g.campResult) return g.campResult;
    const res = C.recordClear(camp, g.camp, { moves: g.moves, time: E.elapsed(g, g.finishedAt), mistakes: g.mistakes });
    if (res.ok) { C.nextDeal(camp, g.camp, (STAGE_DEALS[g.camp] || []).length); saveCamp(); }
    g.campResult = res;
    return res;
  }
  function showClear() {
    if (!g.finishedAt) return;
    if (g.camp && g.campResult && g.campResult.conquered && !g.conqShown) { g.conqShown = true; showConquest(true); return; }
    const title = el.clear.querySelector(".clear-title");
    const campLine = $("clearCamp");
    if (g.camp) {
      const st = C.stage(g.camp), res = g.campResult || {}, rec = camp.cleared[g.camp];
      const time = E.elapsed(g, g.finishedAt);
      title.textContent = `第${st.roman}章 ${st.name}　完`;
      $("clearStats").textContent = `${fmtTime(time)}・${g.moves}手・${g.mistakes ? "ミス" + g.mistakes + "回" : "ミスなし"}` +
        (rec && rec.clears > 1 ? `（この章の最短 ${fmtTime(rec.time)}）` : "");
      const next = C.stage(g.camp + 1);
      campLine.textContent = !res.ok ? "（進み具合を消したため、この局は記録していません）"
        : res.unlocked ? `次の章「第${next.roman}章 ${next.name}」が開きました。`
        : next ? "この章はクリア済みです。" : "全五章を制覇しています。";
      campLine.hidden = false;
      $("btnAgain").textContent = next && C.isUnlocked(camp, next.n) ? `次の章へ（第${next.roman}章 ${next.name}）` : next ? "目次へ" : "制覇の記録を見る";
      $("btnClearToc").hidden = !next || !C.isUnlocked(camp, next.n);
    } else {
      title.textContent = "年表 完成";
      campLine.hidden = true;
      $("btnAgain").textContent = "次の一局";
      $("btnClearToc").hidden = true;
      const rec = load(STORE_RECORDS, {});
      const entry = rec[g.settingsKey] || { bestTime: null };
      const time = g.recorded ? g.recorded.time : E.elapsed(g);
      const newBest = g.recorded && g.recorded.newBest;
      $("clearStats").textContent =
        `${cfgText(g.cfg)}　／　${fmtTime(time)}` +
        (newBest || entry.bestTime == null ? "（最短）" : `（最短 ${fmtTime(entry.bestTime)}）`) + `　／　${g.mistakes ? "ミス" + g.mistakes + "回" : "ミスなし"}`;
    }
    // 完成した年表（年表に置いたカードから作る。クリア時は全カード）
    const list = $("clearList");
    list.innerHTML = "";
    const entries = E.timelineEntries(g, SUIT_IDS);
    const years = {};
    entries.forEach((e) => (years[e.year] = (years[e.year] || 0) + 1));
    entries.forEach((e, k) => {
      const li = document.createElement("li");
      if (years[e.year] > 1) li.className = "same";
      li.style.setProperty("--suit", SUIT[e.suit].color);
      li.style.setProperty("--d", Math.min(1.6, 0.5 + k * 0.03) + "s");
      li.innerHTML = `<span class="y"></span><span class="m">${emblem(e.suit)}</span><span class="t"></span>`;
      li.querySelector(".y").textContent = E.yearLabel(e.year);
      li.querySelector(".t").textContent = e.title;
      li.title = e.desc;
      list.appendChild(li);
    });
    el.clear.hidden = false;
    el.clear.querySelector(".sheet").scrollTop = 0;
    const first = el.clear.querySelector("[data-open-tl]");
    if (first) first.focus({ preventScroll: true });
  }

  /* ---------- 年表の閲覧（v0.4・v0.4.1） ----------
   * 中身は E.regionTimeline / E.comparisonRows（年表に置いたカード＝g.pos.found だけ）から作る。
   * まだ置いていないカードについては、年号・名前・番号・解説・空欄の目印など、何も作らない。
   * 開いても閉じても、局面・山札・手数・ミス・戻す記録・配り番号・設定・記録・カードの選択は変えない。
   * v0.4.1：開いている間は、背後の画面を操作できない（inert＋念のための入力遮断）。キーボードの移動は窓の中で循環し、
   *         閉じると開く前の場所（年表ボタン・完成画面のボタン）へ戻る。見ている間は経過時間を数えない。
   */
  let tlView = "region", tlSuit = SUIT_IDS[0];
  let tlReturn = null;      // 閉じたときに戻す場所
  let tlInert = [];         // 開いている間 inert にした要素
  let cmpPick = null;       // 比較年表で解説を出している出来事（カード番号）
  const NARROW = window.matchMedia("(max-width: 640px)");
  function placedCount() {
    return SUIT_IDS.reduce((n, s) => n + g.pos.found[s].length, 0);
  }
  function setBackgroundBlocked(on) {
    if (on) {
      tlInert = [...document.body.children].filter((n) => n !== el.timeline && n.tagName !== "SCRIPT" && !n.hasAttribute("inert"));
      tlInert.forEach((n) => { n.setAttribute("inert", ""); n.setAttribute("aria-hidden", "true"); });
    } else {
      tlInert.forEach((n) => { n.removeAttribute("inert"); n.removeAttribute("aria-hidden"); });
      tlInert = [];
    }
  }
  function focusables(root) {
    return [...root.querySelectorAll('button, summary, a[href], [tabindex]:not([tabindex="-1"])')]
      .filter((n) => !n.disabled && !n.closest("[hidden]") && n.getClientRects().length);
  }
  const focusTo = (n) => { if (n) n.focus({ preventScroll: true }); };
  function openTimeline(view, suit, opener) {
    if (!g || autoRunning || tlOpen()) return false;
    if (view) tlView = view;
    if (suit) tlSuit = suit;
    cancelPress();
    cmpPick = null;
    const act = document.activeElement;
    tlReturn = opener || (act && act !== document.body ? act : null);
    el.timeline.hidden = false;
    setBackgroundBlocked(true);
    E.pauseClock(g);
    renderTimeline();
    el.tlBody.scrollTop = 0;
    focusTo(el.timeline.querySelector(".tl-tabs button.on"));
    return true;
  }
  function closeTimeline(restoreFocus) {
    if (!tlOpen()) return;
    el.timeline.hidden = true;
    setBackgroundBlocked(false);
    cmpPick = null;
    if (g) { E.resumeClock(g); renderStatus(); }
    const back = tlReturn;
    tlReturn = null;
    if (clearPending && g && g.finishedAt) { clearPending = false; showClear(); return; }
    if (restoreFocus === false) return;
    if (back && back.isConnected && !back.disabled && back.getClientRects().length) focusTo(back);
    else if (!el.btnTimeline.disabled) focusTo(el.btnTimeline);
  }
  function emptyNote(title, text) {
    const d = document.createElement("div");
    d.className = "tl-empty";
    d.innerHTML = "<b></b><span></span>";
    d.firstChild.textContent = title;
    d.lastChild.textContent = text;
    return d;
  }
  function renderTimeline() {
    const n = placedCount();
    el.tlSub.textContent = g.finishedAt ? `完成（${n}枚）` : `年表に置いたカード ${n} / ${g.cards.length} 枚`;
    el.tlClock.hidden = g.pauseAt == null;
    el.timeline.querySelectorAll(".tl-tabs button").forEach((b) => {
      const on = b.dataset.view === tlView;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    // 地域の切り替え（地域別のときだけ）。枚数は年表に置いた数だけ
    el.tlSuits.hidden = tlView !== "region";
    el.tlSuits.innerHTML = "";
    SUITS.forEach((s) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.suit = s.id;
      b.style.setProperty("--suit", s.color);
      b.className = s.id === tlSuit ? "on" : "";
      b.setAttribute("aria-pressed", s.id === tlSuit ? "true" : "false");
      b.innerHTML = `${emblem(s.id)}<span></span><span class="n">${g.pos.found[s.id].length}</span>`;
      b.children[1].textContent = s.name;
      el.tlSuits.appendChild(b);
    });
    const body = el.tlBody;
    body.innerHTML = "";
    body.classList.toggle("cmp-mode", tlView === "compare" && n > 0);
    if (!n) {
      body.appendChild(emptyNote("まだ年表にカードがありません", "カードを右上の年表（4つの台座）に置くと、ここに年代順に並びます。"));
      return;
    }
    if (tlView === "region") renderRegion(body);
    else renderCompare(body);
  }
  function renderRegion(body) {
    const s = SUIT[tlSuit];
    const entries = E.regionTimeline(g, tlSuit);
    const h = document.createElement("div");
    h.className = "tl-region-h";
    h.style.setProperty("--suit", s.color);
    h.innerHTML = `${emblem(s.id)}<span></span><small></small>`;
    h.children[1].textContent = s.name + "の年表";
    h.children[2].textContent = `${entries.length}枚`;
    body.appendChild(h);
    if (!entries.length) {
      body.appendChild(emptyNote("この地域の年表には、まだカードがありません", "ほかの地域を選ぶか、カードを年表に置いてください。"));
      return;
    }
    const hint = document.createElement("p");
    hint.className = "tl-tap";
    hint.innerHTML = `<span class="chev" aria-hidden="true"></span>出来事をタップすると、解説が開きます`;
    body.appendChild(hint);
    const years = {};
    entries.forEach((e) => (years[e.year] = (years[e.year] || 0) + 1));
    const ol = document.createElement("ol");
    ol.className = "tl-list";
    ol.style.setProperty("--suit", s.color);
    entries.forEach((e) => {
      const li = document.createElement("li");
      if (years[e.year] > 1) li.className = "same";
      li.innerHTML = `<details><summary><span class="y"></span><span class="dot"></span><span class="t"></span><span class="chev" aria-hidden="true"></span></summary><p class="d"></p></details>`;
      li.querySelector(".y").textContent = E.yearLabel(e.year);
      const t = li.querySelector(".t");
      t.textContent = e.title;
      const r = document.createElement("span"); r.className = "r"; r.textContent = e.region; t.appendChild(r);
      li.querySelector(".d").textContent = e.desc;
      ol.appendChild(li);
    });
    body.appendChild(ol);
  }
  let cmpIndex = new Map(); // 比較年表に載っている出来事（年表に置いたカードだけ）
  function renderCompare(body) {
    const rows = E.comparisonRows(g, SUIT_IDS);
    cmpIndex = new Map();
    // 狭い画面：地域の切り替え（横スクロールの案内を兼ねる）
    const nav = document.createElement("div");
    nav.className = "cmp-nav";
    nav.hidden = true;
    nav.innerHTML = `<p class="cmp-hint">横にずらすか、地域名をタップして切り替え</p><div class="cmp-jump"></div>`;
    SUITS.forEach((s) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.jump = s.id;
      b.style.setProperty("--suit", s.color);
      b.innerHTML = `${emblem(s.id)}<span></span>`;
      b.lastChild.textContent = s.name;
      nav.lastChild.appendChild(b);
    });
    body.appendChild(nav);
    const wrap = document.createElement("div");
    wrap.className = "cmp-wrap";
    const table = document.createElement("table");
    table.className = "cmp";
    table.innerHTML = `<colgroup><col class="cy">${SUITS.map(() => "<col>").join("")}</colgroup>` +
      `<thead><tr><th class="cy" scope="col">年</th>${SUITS.map((s) => `<th scope="col" data-col="${s.id}" style="--suit:${s.color}"><span class="h">${emblem(s.id)}${s.name}</span></th>`).join("")}</tr></thead><tbody></tbody>`;
    const tb = table.querySelector("tbody");
    rows.forEach((row) => {
      const tr = document.createElement("tr");
      const count = SUIT_IDS.filter((sid) => row.cells[sid].length).length;
      if (count > 1) tr.className = "multi"; // 同じ年に複数の地域の出来事
      const ty = document.createElement("td");
      ty.className = "cy";
      ty.textContent = E.yearLabel(row.year);
      tr.appendChild(ty);
      SUIT_IDS.forEach((sid) => {
        const td = document.createElement("td");
        row.cells[sid].forEach((e) => {
          cmpIndex.set(e.i, e);
          const d = document.createElement("button");
          d.type = "button";
          d.className = "ce";
          d.dataset.i = e.i;
          d.style.setProperty("--suit", SUIT[sid].color);
          d.setAttribute("aria-pressed", "false");
          d.setAttribute("aria-controls", "cmpDetail");
          d.textContent = e.title;
          td.appendChild(d);
        });
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
    wrap.appendChild(table);
    body.appendChild(wrap);
    const det = document.createElement("div");
    det.className = "cmp-detail";
    det.id = "cmpDetail";
    det.setAttribute("aria-live", "polite");
    body.appendChild(det);
    renderCmpDetail();
    wrap.addEventListener("scroll", markCmpNav, { passive: true });
    layoutCompare();
  }
  /** 比較年表の解説欄。cmpPick（年表に置いたカード）があれば、その年・地域・出来事名・解説を出す */
  function renderCmpDetail() {
    const det = el.tlBody.querySelector(".cmp-detail");
    if (!det) return;
    el.tlBody.querySelectorAll(".cmp .ce").forEach((b) => {
      const on = +b.dataset.i === cmpPick;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const e = cmpPick != null ? cmpIndex.get(cmpPick) : null;
    det.innerHTML = "";
    det.classList.toggle("open", !!e);
    if (!e) {
      det.innerHTML = `<p class="cmp-detail-hint"><span class="chev" aria-hidden="true"></span>出来事をタップすると、ここに解説が出ます</p>`;
      return;
    }
    det.style.setProperty("--suit", SUIT[e.suit].color);
    det.innerHTML = `<div class="cd-head"><span class="cd-y"></span>${chip(g.cards[e.i])}<button type="button" class="cd-x" data-cd-close aria-label="解説を閉じる">×</button></div><p class="cd-t"></p><p class="cd-d"></p>`;
    det.querySelector(".cd-y").textContent = E.yearLabel(e.year);
    det.querySelector(".cd-t").textContent = e.title;
    det.querySelector(".cd-d").textContent = e.desc;
  }
  /** 狭い画面：1画面に2地域ずつ収まる列幅にし、地域名ボタンで移動できるようにする */
  function layoutCompare() {
    const wrap = el.tlBody.querySelector(".cmp-wrap");
    if (!wrap) return;
    const table = wrap.firstChild, nav = el.tlBody.querySelector(".cmp-nav");
    const yw = table.querySelector("th.cy").getBoundingClientRect().width;
    if (NARROW.matches) {
      table.style.width = Math.round(yw + 2 * (wrap.clientWidth - yw)) + "px";
      wrap.style.scrollPaddingLeft = Math.round(yw) + "px";
    } else {
      table.style.width = "";
      wrap.style.scrollPaddingLeft = "";
    }
    nav.hidden = !(wrap.scrollWidth > wrap.clientWidth + 2);
    markCmpNav();
  }
  function markCmpNav() {
    const wrap = el.tlBody.querySelector(".cmp-wrap"), nav = el.tlBody.querySelector(".cmp-nav");
    if (!wrap || !nav || nav.hidden) return;
    const wr = wrap.getBoundingClientRect();
    const yw = wrap.querySelector("th.cy").getBoundingClientRect().width;
    const lo = wr.left + yw, hi = wr.left + wrap.clientWidth;
    nav.querySelectorAll("[data-jump]").forEach((b) => {
      const r = wrap.querySelector(`th[data-col="${b.dataset.jump}"]`).getBoundingClientRect();
      const vis = Math.max(0, Math.min(hi, r.right) - Math.max(lo, r.left)) / r.width;
      b.classList.toggle("vis", vis > 0.6);
    });
  }
  function jumpTo(suit) {
    const wrap = el.tlBody.querySelector(".cmp-wrap");
    if (!wrap) return;
    const wr = wrap.getBoundingClientRect();
    const yw = wrap.querySelector("th.cy").getBoundingClientRect().width;
    const r = wrap.querySelector(`th[data-col="${suit}"]`).getBoundingClientRect();
    const left = Math.max(0, Math.min(wrap.scrollWidth - wrap.clientWidth, wrap.scrollLeft + r.left - wr.left - yw));
    wrap.scrollTo({ left, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  el.timeline.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    const hadFocus = document.activeElement === b;
    if (b.dataset.view) { tlView = b.dataset.view; cmpPick = null; renderTimeline(); el.tlBody.scrollTop = 0; }
    else if (b.dataset.suit) {
      tlSuit = b.dataset.suit; renderTimeline(); el.tlBody.scrollTop = 0;
      if (hadFocus) focusTo(el.tlSuits.querySelector(`[data-suit="${tlSuit}"]`));
    }
    else if (b.dataset.jump) jumpTo(b.dataset.jump);
    else if (b.classList.contains("ce")) { const i = +b.dataset.i; cmpPick = cmpPick === i ? null : i; renderCmpDetail(); }
    else if (b.hasAttribute("data-cd-close")) {
      const i = cmpPick; cmpPick = null; renderCmpDetail();
      focusTo(el.tlBody.querySelector(`.cmp .ce[data-i="${i}"]`));
    }
    else if (b.hasAttribute("data-tl-close")) closeTimeline();
  });
  // キーボード：Tab は窓の中で循環。Esc で閉じる
  el.timeline.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") { ev.preventDefault(); closeTimeline(); return; }
    if (ev.key !== "Tab") return;
    const f = focusables(el.timeline);
    if (!f.length) return;
    const k = f.indexOf(document.activeElement);
    if (ev.shiftKey && k <= 0) { ev.preventDefault(); focusTo(f[f.length - 1]); }
    else if (!ev.shiftKey && (k === -1 || k === f.length - 1)) { ev.preventDefault(); focusTo(f[0]); }
  });
  document.addEventListener("keydown", (ev) => {
    if (!tlOpen() || el.timeline.contains(ev.target)) return;
    if (ev.key === "Escape") { closeTimeline(); return; }
    if (ev.key === "Tab") { ev.preventDefault(); focusTo(focusables(el.timeline)[0]); return; }
    ev.preventDefault(); ev.stopImmediatePropagation(); // 背後の画面へのキー操作は受け付けない
  }, true);
  // 背後への入力を遮断（inert に対応していない古い端末のための保険）
  ["click", "dblclick", "pointerdown", "pointerup", "mousedown", "touchstart", "contextmenu"].forEach((type) =>
    document.addEventListener(type, (ev) => {
      if (tlOpen() && !el.timeline.contains(ev.target)) { ev.stopImmediatePropagation(); if (ev.cancelable) ev.preventDefault(); }
    }, { capture: true, passive: false })
  );
  document.addEventListener("focusin", (ev) => {
    if (tlOpen() && !el.timeline.contains(ev.target)) focusTo(el.timeline.querySelector(".tl-tabs button.on"));
  });
  el.btnTimeline.addEventListener("click", () => openTimeline(null, null, el.btnTimeline));
  document.querySelectorAll("[data-open-tl]").forEach((b) => b.addEventListener("click", () => openTimeline(b.dataset.openTl, null, b)));

  /* ---------- 入力 ---------- */
  function parseSrc(s) {
    if (s === "waste") return { from: "waste" };
    const [, c, at] = s.split(":");
    return { from: "tab", col: +c, at: +at };
  }
  function parseDrop(s) {
    if (!s) return null;
    if (s.startsWith("tab:")) return { to: "tab", col: +s.slice(4) };
    if (s.startsWith("found:")) return { to: "found", suit: s.slice(6) };
    return null;
  }
  function tapCard(srcStr) {
    const src = parseSrc(srcStr);
    if (sel) {
      const same = sel.from === src.from && (src.from === "waste" || (sel.col === src.col && sel.at === src.at));
      if (same) { doAttempt(sel, { to: "found" }); return; }
      if (src.from === "tab" && !(sel.from === "tab" && sel.col === src.col)) { doAttempt(sel, { to: "tab", col: src.col }); return; }
    }
    sel = src;
    const run = E.getRun(g, src);
    if (run) showCardInfo(run[0], "置きたい場所をタップ。もう一度タップで年表へ。");
    render(false);
  }
  function tapDrop(dropStr) {
    const dst = parseDrop(dropStr);
    if (sel && dst) { doAttempt(sel, dst); return; }
    if (dst && dst.to === "found") showFoundationInfo(dst.suit);
    if (sel) { sel = null; render(false); }
  }
  const busy = () => !g || g.finishedAt || autoRunning || tlOpen();

  let press = null;
  let suppressClick = false;
  el.board.addEventListener("pointerdown", (ev) => {
    if (busy()) return;
    const card = ev.target.closest(".card.up[data-src]");
    if (!card) return;
    press = { x: ev.clientX, y: ev.clientY, src: card.dataset.src, card, dragging: false, id: ev.pointerId };
  });
  window.addEventListener("pointermove", (ev) => {
    if (!press || ev.pointerId !== press.id) return;
    const dx = ev.clientX - press.x, dy = ev.clientY - press.y;
    if (!press.dragging) {
      if (dx * dx + dy * dy < 64) return;
      startDrag();
    }
    press.ghost.style.transform = `translate(${press.ox + dx}px, ${press.oy + dy}px)`;
    ev.preventDefault();
  }, { passive: false });
  function startDrag() {
    press.dragging = true;
    const src = parseSrc(press.src);
    const nodes = src.from === "waste" ? [press.card]
      : [...press.card.parentNode.querySelectorAll(".card.up[data-src]")].filter((n) => +n.dataset.src.split(":")[2] >= src.at);
    const r0 = press.card.getBoundingClientRect();
    const ghost = document.createElement("div");
    ghost.className = "ghost";
    nodes.forEach((n) => {
      const r = n.getBoundingClientRect();
      const cl = n.cloneNode(true);
      cl.classList.remove("sel", "flip", "stamp", "shake", "miss");
      cl.style.top = r.top - r0.top + "px";
      cl.style.left = "0px";
      cl.style.width = r.width + "px"; cl.style.height = r.height + "px";
      ghost.appendChild(cl);
      n.classList.add("hidden-src");
    });
    press.ox = r0.left; press.oy = r0.top;
    ghost.style.transform = `translate(${r0.left}px, ${r0.top}px)`;
    document.body.appendChild(ghost);
    press.ghost = ghost; press.nodes = nodes;
    sel = null;
  }
  window.addEventListener("pointerup", (ev) => {
    if (!press || ev.pointerId !== press.id) return;
    const p = press; press = null;
    if (!p.dragging) return; // タップは click で処理する
    suppressClick = true;
    setTimeout(() => (suppressClick = false), 0);
    const from = new Map();
    p.ghost.querySelectorAll(".card[data-i]").forEach((n) => from.set(n.dataset.i, n.getBoundingClientRect()));
    p.ghost.remove();
    p.nodes.forEach((n) => n.classList.remove("hidden-src"));
    const under = document.elementFromPoint(ev.clientX, ev.clientY);
    const drop = under && under.closest("[data-drop]");
    const dst = drop && parseDrop(drop.dataset.drop);
    if (dst) doAttempt(parseSrc(p.src), dst, from);
    else render(true, from);
  });
  function cancelPress() {
    if (press && press.ghost) { press.ghost.remove(); press.nodes.forEach((n) => n.classList.remove("hidden-src")); }
    press = null;
  }
  window.addEventListener("pointercancel", cancelPress);

  el.board.addEventListener("click", (ev) => {
    if (busy() || suppressClick) return;
    const card = ev.target.closest(".card.up[data-src]");
    if (card) { tapCard(card.dataset.src); return; }
    if (ev.target.closest("#stock")) {
      sel = null;
      const r = E.draw(g);
      if (!r.ok && r.msg) toast(r.msg);
      if (r.ok) {
        const w = g.pos.waste;
        if (w.length && !r.recycled) { fx[w[w.length - 1]] = "flip"; showCardInfo(w[w.length - 1]); }
        else showInfoDefault();
        render(true); scheduleStuckCheck();
      }
      return;
    }
    const drop = ev.target.closest("[data-drop]");
    if (drop) { tapDrop(drop.dataset.drop); return; }
    if (sel) { sel = null; showInfoDefault(); render(false); }
  });

  /* ---------- ボタン・設定 ---------- */
  const inProgress = () => g && g.moves > 0 && !g.finishedAt;
  function cfgText(cfg) {
    const head = cfg.set ? `${DATA.sets[cfg.set].keys.length}枚` : `${eraText(cfg)}・${cfg.per * 4}枚${cfg.regions === "auto" ? "" : "・地域指定"}`;
    return `${head}・${cfg.cols}列・${STACK_NAME[cfg.stack] || STACK_NAME.color}${cfg.empty === "king" ? "・" + EMPTY_NAME.king : ""}・${MODE_NAME[cfg.mode]}・${PASS_NAME[cfg.passes]}`;
  }
  const RULE_KEYS = ["cols", "stack", "empty", "mode", "passes"];
  const isPending = () => {
    if (!g) return false;
    const now = pickCfg(settings);
    const keys = g.cfg.set ? RULE_KEYS : GAME_KEYS; // 決まったカードセットの局（テストなど）は規則だけを比べる
    return keys.some((k) => String(now[k]) !== String(g.cfg[k]));
  };
  /** 設定欄のボタンの値（v1.1：地域の「おまかせ／選ぶ」は regions から） */
  const segVal = (o, key) => key === "regmode" ? (o.regions === "auto" ? "auto" : "pick") : o[key];
  /** 設定欄の表示：選んでいる値（on）と、いまの局の値（cur）。変更があれば「次に配るときから」と知らせる */
  function markSegs() {
    el.settings.querySelectorAll(".seg").forEach((seg) => {
      const key = seg.dataset.key;
      const fixed = !!g && !!g.cfg.set;
      seg.querySelectorAll("button").forEach((b) => {
        b.classList.toggle("on", b.dataset.v === String(segVal(settings, key)));
        b.classList.toggle("cur", !!g && (GAME_KEYS.includes(key) || key === "regmode") && !(fixed && !RULE_KEYS.includes(key)) && b.dataset.v === String(segVal(g.cfg, key)));
        b.setAttribute("aria-pressed", b.classList.contains("on") ? "true" : "false");
      });
    });
    renderFreeOpts();
    const numsOk = g && g.mode === "year";
    $("optNums").classList.toggle("disabled", !numsOk);
    $("optNums").title = numsOk ? "" : "年号を表示する局だけで使えます";
    if (!g) return;
    if (g.camp) {
      const st = C.stage(g.camp);
      el.nowText.textContent = `第${st.roman}章 ${st.name} ― ${stageShort(st)}`;
      el.pending.hidden = true;
      $("btnNew").classList.remove("attn");
      return;
    }
    el.nowText.textContent = cfgText(g.cfg);
    const pend = isPending();
    el.pending.hidden = !pend;
    if (pend) el.pending.textContent = `変更は次に配るときから使われます（${cfgText(pickCfg(settings))}）。`;
    $("btnNew").classList.toggle("attn", pend);
    el.settings.querySelector("[data-act=new]").classList.toggle("attn", pend);
  }
  function newDeal() {
    if (autoRunning || tlOpen()) return;
    if (g && g.camp) { openToc(); return; } // 歴史制覇編では「目次」
    // v1.1：年代・地域の条件でカードがそろわないときは、配る前に知らせる（範囲の外のカードで補わない）
    const chk = E.freeCheck(DATA, pickCfg(settings));
    if (!chk.ok) {
      toast(chk.reason, "bad");
      if (!WIDE.matches) { el.panel.classList.add("open"); el.now.setAttribute("aria-expanded", "true"); }
      return;
    }
    if (inProgress() && !confirm("いまの局をやめて、新しく配りますか？")) return;
    start();
  }
  /* ---------- 自由対局の年代・地域（v1.1） ----------
   * 年代：全時代・古代〜現代・年代指定（紀元前は「前」を選ぶ。0年は無い）。
   * 地域：おまかせ（その年代で枚数がそろう地域から4つ）／選ぶ（ちょうど4つ）。地域ごとの使える枚数をいつでも見せる。
   */
  function renderFreeOpts() {
    const cfg = pickCfg(settings);
    $("optRange").hidden = cfg.era !== "custom";
    const setYear = (signId, yearId, v) => {
      const sg = $(signId), yr = $(yearId);
      if (document.activeElement !== yr) yr.value = v === null ? "" : String(Math.abs(v));
      if (document.activeElement !== sg && v !== null) sg.value = v < 0 ? "bc" : "ad";
    };
    setYear("fromSign", "fromYear", settings.from);
    setYear("toSign", "toYear", settings.to);
    const chk = E.freeCheck(DATA, cfg);
    const pickMode = cfg.regions !== "auto";
    const chosen = pickMode ? String(settings.regions).split(",").filter(Boolean) : [];
    const list = $("areaList");
    list.classList.toggle("pick", pickMode);
    list.innerHTML = E.freeSuits(DATA).map((s) => {
      const n = chk.counts[s.id] || 0, enough = n >= chk.per, on = chosen.includes(s.id);
      const inner = `${emblemSvg(s.emblem, s.color)}<span class="an">${escapeHtml(s.name)}</span><span class="ac">${n}枚</span>`;
      const cls = `area${enough ? "" : " short"}${on ? " on" : ""}`;
      return pickMode
        ? `<button type="button" class="${cls}" data-area="${s.id}" aria-pressed="${on}" title="${enough ? "" : "この年代のカードが" + chk.per + "枚に足りません"}">${inner}</button>`
        : `<span class="${cls}">${inner}</span>`;
    }).join("");
    const note = $("availNote");
    note.classList.toggle("bad", !chk.ok);
    if (!chk.ok) note.textContent = chk.reason;
    else if (pickMode) note.textContent = `選んだ4地域から、各${chk.per}枚を毎回選んで配ります。`;
    else {
      const names = E.freeSuits(DATA).filter((s) => chk.eligible.includes(s.id)).map((s) => s.name);
      note.textContent = names.length === 4
        ? `この年代で各${chk.per}枚そろうのは4地域（${names.join("、")}）。地域は毎回同じで、出来事が変わります。`
        : `この年代で各${chk.per}枚そろう${names.length}地域から、毎回4地域を選びます。`;
    }
    el.settings.querySelector("[data-act=new]").classList.toggle("blocked", !chk.ok);
  }
  function setRangeFromInputs() {
    const read = (signId, yearId) => {
      const v = E.normYear($(yearId).value);
      return v === null ? null : $(signId).value === "bc" ? -Math.abs(v) : Math.abs(v);
    };
    settings.from = read("fromSign", "fromYear");
    settings.to = read("toSign", "toYear");
    save(STORE_SETTINGS, settings);
    markSegs();
  }
  ["fromSign", "fromYear", "toSign", "toYear"].forEach((id) => {
    $(id).addEventListener("change", setRangeFromInputs);
    $(id).addEventListener("input", setRangeFromInputs);
  });
  $("areaList").addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-area]");
    if (!b || tlOpen()) return;
    const id = b.dataset.area;
    let ids = String(settings.regions === "auto" ? "" : settings.regions).split(",").filter(Boolean);
    if (ids.includes(id)) ids = ids.filter((x) => x !== id);
    else if (ids.length >= 4) { toast("地域は4つまでです。ほかの地域を外してから選んでください。"); return; }
    else ids.push(id);
    settings.pick = ids.slice();
    settings.regions = ids.length ? ids.join(",") : "";
    save(STORE_SETTINGS, settings);
    markSegs();
  });
  $("btnUndo").addEventListener("click", () => {
    if (autoRunning || tlOpen()) return;
    doUndo();
  });
  function doUndo() {
    if (!g || g.finishedAt) return false;
    if (g.hist.length && E.undosLeft(g) <= 0) { toast("この章では、もう戻せません"); return false; }
    if (!E.undo(g)) return false;
    sel = null; g.lost = false; el.warn.hidden = true;
    showInfoDefault(); render(true); scheduleStuckCheck();
    const ul = E.undosLeft(g);
    if (ul !== Infinity) toast(ul ? `1手戻しました（戻せるのは、あと${ul}回）` : "1手戻しました（この章では、もう戻せません）");
    return true;
  }
  $("btnNew").addEventListener("click", newDeal);
  el.auto.addEventListener("click", runAuto);
  el.now.addEventListener("click", () => {
    if (WIDE.matches) return;
    const open = el.panel.classList.toggle("open");
    el.now.setAttribute("aria-expanded", open ? "true" : "false");
  });
  el.settings.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b || tlOpen()) return;
    const seg = b.closest(".seg");
    if (seg) {
      const key = seg.dataset.key, v = b.dataset.v;
      if (key === "regmode") {
        // おまかせ ⇔ 選ぶ。選ぶときは前に選んだ地域を出す
        settings.regions = v === "auto" ? "auto" : (settings.pick || []).join(",");
      } else settings[key] = key === "cols" || key === "per" ? +v : v;
      save(STORE_SETTINGS, settings);
      markSegs();
      if (key === "nums") render(false); // 表示だけなので、いまの局にすぐ反映
      return;
    }
    if (b.dataset.act === "new") newDeal();
    if (b.dataset.act === "retry") {
      if (autoRunning) return;
      if (inProgress() && !confirm("同じ配り方で、最初からやり直しますか？")) return;
      // v1.1：自由対局は、同じカード（g.deck）と同じ番号で配り直す
      if (g.deck) begin({ seed: g.seed, cfg: g.cfg, deck: g.deck });
      else start(g.seed, g.cfg);
    }
    if (b.dataset.act === "help") el.help.hidden = false;
    if (b.dataset.act === "cover") showCover();
  });

  /* ---------- 歴史制覇編の操作盤・目次・表紙・制覇（v1.0） ---------- */
  el.campBox.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-camp]");
    if (!b || !g || !g.camp || autoRunning || tlOpen()) return;
    const a = b.dataset.camp;
    if (a === "same") {
      if (inProgress() && !confirm("同じ配りで、最初からやり直しますか？")) return;
      startStage(g.camp, "same");
    } else if (a === "other") {
      if (inProgress() && !confirm("いまの局をやめて、別の配りで挑戦しますか？")) return;
      startStage(g.camp, "other");
    } else if (a === "toc") openToc();
    else if (a === "help") el.help.hidden = false;
  });
  function renderToc() {
    const list = $("tocList");
    list.innerHTML = "";
    const playing = g && g.camp && !g.finishedAt ? g.camp : null;
    const cur = C.currentStage(camp);
    C.STAGES.forEach((st) => {
      const state = C.stateOf(camp, st.n);
      const rec = camp.cleared[st.n];
      const li = document.createElement("li");
      li.className = "toc-i st-" + state + (state === "open" && st.n === cur ? " cur" : "") + (playing === st.n ? " playing" : "");
      const tag = playing === st.n ? "挑戦中" : state === "cleared" ? "クリア" : state === "open" ? "挑戦できる" : "未解放";
      li.innerHTML = `<button type="button" data-stage="${st.n}"${state === "locked" ? ' aria-disabled="true"' : ""}>` +
        `<span class="toc-top"><span class="toc-no">第${st.roman}章</span><span class="toc-name"></span><span class="toc-dots" aria-hidden="true"></span><span class="toc-tag"></span></span>` +
        `<span class="toc-lead"></span><span class="toc-rules"></span>${rec ? '<span class="toc-rec"></span>' : ""}</button>`;
      li.querySelector(".toc-name").textContent = st.name;
      li.querySelector(".toc-tag").textContent = tag;
      if (state === "locked") li.querySelector(".toc-tag").insertAdjacentHTML("afterbegin",
        `<svg class="toc-lock" viewBox="0 0 10 12" aria-hidden="true"><path d="M2.6 5.2V3.6a2.4 2.4 0 0 1 4.8 0v1.6" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x=".8" y="5.2" width="8.4" height="6.2" rx="1" fill="currentColor"/></svg>`);
      li.querySelector(".toc-lead").textContent = state === "locked" ? "前の章をクリアすると開きます。" : st.lead;
      li.querySelector(".toc-rules").textContent = stageShort(st);
      if (rec) li.querySelector(".toc-rec").textContent = `最短 ${fmtTime(rec.time)}・${rec.moves}手・${rec.mistakes ? "ミス" + rec.mistakes : "ミスなし"}${rec.clears > 1 ? `・${rec.clears}回クリア` : ""}`;
      list.appendChild(li);
    });
    const done = $("tocDone");
    done.hidden = !camp.conquered;
    if (camp.conquered) done.innerHTML = `<span>全五章 制覇（${escapeHtml(camp.conquered)}）</span><button type="button" data-toc="conq">制覇の記録</button>`;
    const back = $("tocBack");
    back.hidden = !g;
    back.textContent = g && g.camp ? "盤面に戻る" : "自由対局に戻る";
  }
  function openToc() {
    if (autoRunning || tlOpen()) return;
    renderToc();
    el.cover.hidden = true; syncCoverInert();
    el.defeat.hidden = true;
    el.stages.hidden = false;
    el.stages.querySelector(".sheet").scrollTop = 0;
    focusTo(el.stages.querySelector(".toc-i.playing button, .toc-i.cur button") || el.stages.querySelector(".toc-i button"));
  }
  el.stages.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.stage) {
      const n = +b.dataset.stage;
      if (!C.isUnlocked(camp, n)) { toast("前の章をクリアすると開きます"); return; }
      if (g && g.camp === n && !g.finishedAt) { el.stages.hidden = true; return; } // 挑戦中の章：盤面に戻る
      if (inProgress() && !confirm("いまの局をやめて、この章を始めますか？")) return;
      if (startStage(n)) el.stages.hidden = true;
    } else if (b.dataset.toc === "cover") { el.stages.hidden = true; showCover(); }
    else if (b.dataset.toc === "back") el.stages.hidden = true;
    else if (b.dataset.toc === "conq") { el.stages.hidden = true; showConquest(false); }
  });
  /** 全章制覇（v1.0）。live＝いま最後の章をクリアした直後（その局の年表を開ける） */
  function showConquest(live) {
    const ol = $("conqList");
    ol.innerHTML = "";
    C.STAGES.forEach((st) => {
      const r = camp.cleared[st.n];
      const li = document.createElement("li");
      li.innerHTML = `<span class="cq-no">第${st.roman}章</span><span class="cq-name"></span><span class="cq-rec"></span>`;
      li.querySelector(".cq-name").textContent = st.name;
      li.querySelector(".cq-rec").textContent = r ? `最短 ${fmtTime(r.time)}・${r.moves}手` : "";
      ol.appendChild(li);
    });
    $("conqDate").textContent = camp.conquered ? `制覇の日　${camp.conquered}` : "";
    $("conqViews").hidden = !(live && g && g.finishedAt && g.camp === C.N);
    el.conquest.classList.toggle("live", !!live);
    el.clear.hidden = true;
    el.conquest.hidden = false;
    focusTo(el.conquest.querySelector("#conqViews:not([hidden]) button, [data-conq]"));
  }
  el.conquest.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-conq]");
    if (!b) return;
    el.conquest.hidden = true;
    if (b.dataset.conq === "toc") openToc();
    else if (b.dataset.conq === "cover") showCover();
  });
  /** 表紙（v1.0）。開いている間、背後の盤面は操作できない */
  function syncCoverInert() {
    const on = !el.cover.hidden;
    if (on) el.app.setAttribute("inert", ""); else el.app.removeAttribute("inert");
  }
  function showCover() {
    if (autoRunning) return;
    closeTimeline(false);
    [el.stages, el.defeat, el.conquest, el.clear].forEach((m) => (m.hidden = true));
    const any = C.STAGES.some((st) => C.isCleared(camp, st.n));
    const cur = C.stage(C.currentStage(camp));
    $("coverCamp").textContent = camp.conquered ? "全五章 制覇済み。好きな章をもう一度" : any ? `第${cur.roman}章「${cur.name}」から` : "全五章を順に解き進める";
    el.cover.hidden = false;
    syncCoverInert();
    focusTo(el.cover.querySelector(".cover-btn.main"));
  }
  el.cover.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-cover]");
    if (!b) return;
    const a = b.dataset.cover;
    if (a === "camp") openToc();
    else if (a === "free") {
      if (g && g.camp) {
        if (inProgress() && !confirm("歴史制覇編のいまの局をやめて、自由対局を始めますか？")) return;
        el.cover.hidden = true; syncCoverInert();
        if (!start()) start(undefined, pickCfg(DEFAULTS));
      } else { el.cover.hidden = true; syncCoverInert(); }
    } else if (a === "help") el.help.hidden = false;
    else if (a === "about") el.about.hidden = false;
  });
  $("btnCover").addEventListener("click", () => { if (!tlOpen()) showCover(); });
  el.about.querySelector("[data-reset-camp]").addEventListener("click", () => {
    if (!confirm("歴史制覇編の進み具合（開いた章・記録）をすべて消しますか？　元に戻せません。")) return;
    camp = C.fresh();
    saveCamp();
    toast("歴史制覇編の進み具合を消しました");
    if (g && g.camp && g.camp > 1 && !g.finishedAt) start(); // 開いていない章の局は続けない
  });
  document.querySelectorAll("[data-close]").forEach((b) =>
    b.addEventListener("click", () => {
      b.closest(".modal").hidden = true;
      if (!settings.seenHelp) { settings.seenHelp = true; save(STORE_SETTINGS, settings); }
    })
  );
  $("btnAgain").addEventListener("click", () => {
    el.clear.hidden = true;
    if (g && g.camp) {
      const next = C.stage(g.camp + 1);
      if (next && C.isUnlocked(camp, next.n)) startStage(next.n);
      else if (next) openToc();
      else showConquest(false);
    } else start();
  });
  $("btnClearToc").addEventListener("click", () => { el.clear.hidden = true; openToc(); });
  /** 遊び方の「場札」の説明を、いまの局の重ね方に合わせる（赤・黒の区別は赤黒交互のときだけ示す） */
  function renderHelpRules() {
    const st = (g && g.cfg.stack) || settings.stack;
    const color = st === "color";
    // 赤・黒はセットの設定（group）から。同じ色の最後の地域の後ろに「＝赤」「＝黒」を付ける
    const lastOf = {};
    SUITS.forEach((s) => (lastOf[s.group] = s.id));
    $("helpSuits").innerHTML = SUITS.map((s) => `<span class="s" style="--suit:${s.color}">${emblem(s.id, "#fbf3df")}${escapeHtml(s.name)}</span>` +
      (color && lastOf[s.group] === s.id ? (s.group === "red" ? "＝<b>赤</b>　" : "＝<b>黒</b>") : "")).join("");
    const king = ((g && g.cfg.empty) || settings.empty) === "king";
    $("helpEmpty").innerHTML = king
      ? "空いた列には、<b>各地域で一番新しい出来事（起点札）</b>と、それを一番下にした束だけを置けます。起点札は、右上の紋章が真鍮の丸い枠<span class=\"kmark\" style=\"--suit:" + SUITS[0].color + "\">" + emblem(SUITS[0].id) + "</span>に入っています。"
      : "空いた列には、どのカード（束）でも置けます。";
    $("helpStackName").textContent = STACK_NAME[st] || STACK_NAME.color;
    $("helpStackShort").textContent = st === "any" ? "地域を問わず" : st === "suit" ? "地域が違う" : "色が違う";
    $("helpStack").innerHTML = st === "any" ? "<b>地域に関係なく、より新しい出来事</b>"
      : st === "suit" ? "<b>地域（組）が違う、より新しい出来事</b>（日本と中国・朝鮮のように同じ色どうしでも可。同じ地域どうしは不可）"
      : "<b>色が違う（赤なら黒、黒なら赤）、より新しい出来事</b>";
  }

  window.addEventListener("resize", () => { if (g) render(false); if (tlOpen()) layoutCompare(); });
  // 説明札の高さに合わせて、ボタンや通知を札の上に置く
  const syncInfoH = () => {
    if (WIDE.matches) document.documentElement.style.removeProperty("--info-h"); // 説明札は操作盤の中にある
    else document.documentElement.style.setProperty("--info-h", el.info.offsetHeight + "px");
  };
  if (WIDE.addEventListener) WIDE.addEventListener("change", () => { syncInfoH(); el.panel.classList.remove("open"); if (g) render(false); });
  if (window.ResizeObserver) new ResizeObserver(syncInfoH).observe(el.info);
  syncInfoH();

  // テスト・画面確認用の入口（画面からは使わない）
  window.HCS_UI = {
    get game() { return g; }, get autoRunning() { return autoRunning; }, get selection() { return sel; }, get clearPending() { return clearPending; },
    get suits() { return SUITS; }, setOf,
    tlOpen, start, begin, newDeal, pickCfg, render, doAttempt, runAuto, settings, markSegs, openTimeline, closeTimeline, showClear,
    get camp() { return camp; }, get campBroken() { return campBroken; }, startStage, showCover, openToc, showDefeat, showConquest, doUndo,
    hideCover() { el.cover.hidden = true; syncCoverInert(); },
  };

  // 起動：自由対局を1局配っておき、表紙を出す（長い説明は出さない。遊び方は表紙・操作盤から開ける）
  // v1.1：保存してある年代・地域でカードがそろわなければ、初期設定（全時代・おまかせ）で配る（設定はそのまま残す）
  if (!start()) start(undefined, pickCfg(DEFAULTS));
  showCover();
  if (campBroken) toast("歴史制覇編の保存データの一部を読み込めなかったため、読める部分から続けます。", "bad");
})();
