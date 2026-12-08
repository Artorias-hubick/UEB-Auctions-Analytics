/* UEB Analytics Hub — ядро: утиліти, стан, вкладки, тема, графіки (стиль KEGEN, як Import/Export Hub).
   Вкладки реєструються через Hub.tab(panel, {init, render}); Hub.start() викликається, коли завантажено дані учасників.
   Вкладки продавців (atom, dtek, uhe, gp) показують одну панель «auctions» з фільтром за продавцем. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const SELLER_TABS = ["atom", "dtek", "uhe", "gp"];
  const TABS = [...SELLER_TABS, "compare", "profit", "members", "rating"];
  const panelOf = t => SELLER_TABS.includes(t) ? "auctions" : t;
  const SELLER_COLOR = { atom: "--s1", dtek: "--s4", uhe: "--s6", gp: "--s5" };

  // ---------- утиліти
  const U = {
    $,
    iso: d => d.toISOString().slice(0, 10),
    addDays(s, n) { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return U.iso(d); },
    daysBetween: (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5),
    weekday: s => new Date(s + "T00:00:00Z").getUTCDay(),
    dmy: s => s ? `${s.slice(8)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : "—",
    dm: s => `${s.slice(8)}.${s.slice(5, 7)}`,
    css: v => getComputedStyle(document.documentElement).getPropertyValue(v).trim(),
    fmt: (v, p = 0) => v == null || !isFinite(v) ? "—" :
      v.toLocaleString("uk-UA", { minimumFractionDigits: p, maximumFractionDigits: p }),
    signed: (v, p = 2) => v == null || !isFinite(v) ? "—" : (v > 0 ? "+" : "") + U.fmt(v, p),
    /** Коротко для підписів на графіках: 1,2 млн / 35 тис. / 412. */
    short(v) {
      if (v == null || !isFinite(v)) return "";
      const a = Math.abs(v);
      return a >= 1e6 ? U.fmt(v / 1e6, a >= 1e7 ? 1 : 2) + " млн" : a >= 1e4 ? U.fmt(v / 1e3, 0) + " тис." : U.fmt(v, a < 100 && v % 1 ? 1 : 0);
    },
    cls: v => v > 0 ? "up" : v < 0 ? "down" : "",
    td: (v, p = 2) => `<td class="${U.cls(v)}">${U.signed(v, p)}</td>`,
    esc: s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
    mean: a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null,
    alpha(hex, a) {
      const m = hex.replace("#", "").match(/.{2}/g);
      return m ? `rgba(${m.map(x => parseInt(x, 16)).join(",")},${a})` : hex;
    },
    /** Ключ назви учасника — так само, як norm_key у participants.py. */
    normName: s => String(s).toUpperCase().replace(/\./g, "").replace(/[–—]/g, "-")
      .replace(/[«»“”„"']/g, '"').replace(/\s+/g, " ").trim(),
    store: {
      get: (k, def) => { try { const v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
      set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* приватне вікно */ } },
    },
    snack(text) {
      const s = $("snack"); s.textContent = text; s.classList.add("show");
      clearTimeout(U.snack.t); U.snack.t = setTimeout(() => s.classList.remove("show"), 3500);
    },
    sellerColor: id => SELLER_COLOR[id] || "--cyan",
    tile: (k, v, small, d, c = "--cyan") =>
      `<div class="tile" style="--c:var(${c})"><div class="k">${k}</div><div class="v">${v}<small>${small}</small></div><div class="d">${d}</div></div>`,
  };
  const MONTHS = ["Січень", "Лютий", "Березень", "Квітень", "Травень", "Червень", "Липень", "Серпень", "Вересень", "Жовтень", "Листопад", "Грудень"];
  const MONTHS_GEN = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];
  U.MONTHS = MONTHS;
  U.decadeLabel = key => { const [y, m, d] = key.split("-"); return `${d} декада ${MONTHS_GEN[+m - 1]} ${y}`; };
  U.decadeShort = key => { const [, m, d] = key.split("-"); return `${d} дек. ${MONTHS_GEN[+m - 1]}`; };
  U.monthLabel = ym => `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
  U.mwText = () => `${U.fmt(Hub.state.mw, Hub.state.mw % 1 ? 1 : 0)} МВт`;

  /** Таблиця з сортуванням: cols = [{key, label, title?, num?, cls?}], rows = масив об'єктів, cell(row, col) → html <td>.
      after(row) → html додаткового рядка під рядком (розкриття) або "". */
  U.sortTable = (tableId, cols, rows, cell, sortState, onSort, rowAttr = () => "", after = () => "") => {
    const t = $(tableId), dir = sortState.dir === "asc" ? 1 : -1;
    const col = cols.find(c => c.key === sortState.key);
    const sorted = col ? [...rows].sort((a, b) => {
      const x = col.sortVal ? col.sortVal(a) : a[col.key], y = col.sortVal ? col.sortVal(b) : b[col.key];
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      return (typeof x === "string" ? x.localeCompare(y, "uk") : x - y) * dir;
    }) : rows;
    const head = cols.map(c => `<th class="${c.sortable === false ? "" : "sort"} ${c.cls || ""}" data-k="${c.key}"
      ${c.title ? `title="${U.esc(c.title)}"` : ""}
      ${c.key === sortState.key ? `aria-sort="${sortState.dir === "asc" ? "ascending" : "descending"}"` : ""}>${c.label}</th>`).join("");
    t.innerHTML = `<thead><tr>${head}</tr></thead><tbody>${sorted.map((r, i) =>
      `<tr ${rowAttr(r)}>${cols.map(c => cell(r, c, i)).join("")}</tr>${after(r, cols.length)}`).join("") ||
      `<tr><td colspan="${cols.length}" class="muted" style="text-align:center">Немає даних</td></tr>`}</tbody>`;
    t.querySelectorAll("th.sort").forEach(th => th.addEventListener("click", () => {
      const k = th.dataset.k;
      onSort({ key: k, dir: sortState.key === k && sortState.dir === "desc" ? "asc" : "desc" });
    }));
    return sorted;
  };

  // ---------- графіки
  const charts = {};
  const areaFill = color => ctx => {
    const { chart } = ctx, a = chart.chartArea;
    if (!a) return "transparent";
    const g = chart.ctx.createLinearGradient(0, a.top, 0, a.bottom);
    g.addColorStop(0, U.alpha(color, .28)); g.addColorStop(1, U.alpha(color, 0));
    return g;
  };
  const MAX_BAR_LABELS = 40, MAX_LINE_LABELS = 31;
  /** Підписи значень на стовпчиках і точках (opts.labels). Якщо точок багато — підписується кожна n-та. */
  const valueLabels = {
    id: "valueLabels",
    afterDatasetsDraw(chart, _args, o) {
      if (!o || !o.on) return;
      const { ctx } = chart, horiz = chart.options.indexAxis === "y";
      ctx.save();
      ctx.font = "600 10px JetBrains Mono"; ctx.fillStyle = o.color;
      chart.data.datasets.forEach((ds, di) => {
        const meta = chart.getDatasetMeta(di);
        if (meta.hidden || ds.noLabels) return;
        const isBar = meta.type === "bar", n = meta.data.length;
        const every = Math.max(1, Math.ceil(n / (isBar ? MAX_BAR_LABELS : MAX_LINE_LABELS)));
        meta.data.forEach((el, i) => {
          const v = ds.data[i];
          if (v == null || !isFinite(v) || (i % every && i !== n - 1)) return;
          const txt = o.fmt(v);
          if (horiz) {
            ctx.textAlign = v >= 0 ? "left" : "right"; ctx.textBaseline = "middle";
            ctx.fillText(txt, el.x + (v >= 0 ? 5 : -5), el.y);
          } else {
            ctx.textAlign = "center"; ctx.textBaseline = v >= 0 || !isBar ? "bottom" : "top";
            ctx.fillText(txt, el.x, el.y + (v >= 0 || !isBar ? -5 : 5));
          }
        });
      });
      ctx.restore();
    },
  };
  /** sets: [{label, data, c: "--s1", type?: "line"|"bar", colors?, step?, fill?, noLabels?}];
      opts: {unit, zeroLine, horizontal, allTicks, legend, labels, labelFmt, stacked} */
  U.chart = (id, labels, sets, opts = {}) => {
    if (!window.Chart) return;
    const muted = U.css("--muted"), grid = U.css("--grid"), mono = { family: "JetBrains Mono", size: 10.5 };
    const data = {
      labels, datasets: sets.map(s => (s.type || opts.type) === "bar" ? {
        type: "bar", label: s.label, data: s.data, backgroundColor: s.colors || U.css(s.c), borderRadius: 4, borderSkipped: false,
        maxBarThickness: 34, categoryPercentage: .82, barPercentage: .9, order: 2, noLabels: s.noLabels, stack: s.stack,
      } : {
        type: "line", label: s.label, data: s.data, borderColor: U.css(s.c), borderWidth: 2, stepped: s.step ? "middle" : false,
        backgroundColor: s.fill ? areaFill(U.css(s.c)) : U.css(s.c), fill: s.fill ? "origin" : false,
        pointRadius: s.points != null ? s.points : labels.length <= 40 ? 2.5 : 0, pointHoverRadius: 5, tension: s.step ? 0 : .3,
        spanGaps: !!s.spanGaps, pointBackgroundColor: U.css(s.c), pointBorderColor: U.css("--surface"), pointBorderWidth: 1.5,
        showLine: s.showLine !== false, order: 1, noLabels: s.noLabels,
      }),
    };
    const horiz = !!opts.horizontal;
    const catAxis = { stacked: !!opts.stacked, ticks: { color: muted, maxRotation: 0, autoSkip: !opts.allTicks, maxTicksLimit: opts.allTicks ? undefined : 12, font: mono },
      grid: { display: false }, border: { color: U.css("--border") } };
    const valAxis = { stacked: !!opts.stacked, grace: opts.labels ? "8%" : 0,
      ticks: { color: muted, callback: v => U.fmt(v, 0), font: mono, maxTicksLimit: 7 },
      grid: { color: c => opts.zeroLine && c.tick.value === 0 ? muted : grid, lineWidth: c => opts.zeroLine && c.tick.value === 0 ? 1.2 : 1 },
      border: { display: false }, title: { display: !!opts.unit, text: opts.unit || "", color: muted, font: { size: 11 } } };
    const options = {
      indexAxis: horiz ? "y" : "x", responsive: true, maintainAspectRatio: false, animation: { duration: 250 },
      interaction: { mode: "index", intersect: false, axis: horiz ? "y" : "x" },
      layout: { padding: { top: opts.labels ? 12 : 0, right: opts.labels && horiz ? 56 : 0 } },
      plugins: {
        valueLabels: { on: !!opts.labels, color: U.css("--text-2"), fmt: opts.labelFmt || (v => U.short(v)) },
        legend: { display: sets.length > 1 && opts.legend !== false, align: "end",
          labels: { color: U.css("--text-2"), boxWidth: 8, boxHeight: 8, usePointStyle: true, pointStyle: "circle", padding: 14,
            font: { family: "Plus Jakarta Sans", size: 12, weight: "600" } } },
        tooltip: { backgroundColor: U.css("--navy"), titleColor: U.css("--text"), bodyColor: U.css("--text-2"),
          borderColor: U.css("--border"), borderWidth: 1, padding: 10, cornerRadius: 10, boxPadding: 4, usePointStyle: true,
          titleFont: { family: "Plus Jakarta Sans", weight: "700" }, bodyFont: mono,
          callbacks: { title: it => opts.titles ? opts.titles[it[0].dataIndex] : it[0].label,
            label: c => ` ${c.dataset.label}: ${U.fmt(horiz ? c.parsed.x : c.parsed.y, opts.digits ?? 2)}` } },
      },
      scales: horiz ? { y: catAxis, x: valAxis } : { x: catAxis, y: valAxis },
    };
    if (opts.onClick) options.onClick = (e, els) => { if (els.length) opts.onClick(els[0].index); };
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart($(id), { data, options, plugins: [valueLabels] });
  };

  // ---------- стан і вкладки
  const saved = U.store.get("ueb-view", {});
  const hashTab = location.hash.slice(1).split("/")[0];
  const legacyTab = t => t === "auctions" ? "atom" : t;
  const damSaved = saved.dam || { mode: saved.tariff === false ? "net" : "fee", kind: "pct", value: 0 };
  const state = { tab: TABS.includes(legacyTab(hashTab)) ? legacyTab(hashTab) : TABS.includes(legacyTab(saved.tab)) ? legacyTab(saved.tab) : "atom",
    dam: { mode: ["net", "disc", "fee"].includes(damSaved.mode) ? damSaved.mode : "fee", kind: damSaved.kind === "uah" ? "uah" : "pct",
      value: +damSaved.value > 0 ? +damSaved.value : 0 },
    mw: saved.mw > 0 ? saved.mw : 1 };
  const tabs = {};
  const Hub = window.Hub = { U, state, SELLER_TABS, panelOf, tab: (name, impl) => { tabs[name] = impl; } };
  Hub.panel = () => panelOf(state.tab);
  Hub.seller = id => (Hub.D.sellers || []).find(s => s.id === id) || { id, name: id, short: id };

  /** Підпис поточного режиму ціни РДН. */
  U.damText = () => {
    const d = state.dam;
    if (d.mode === "net") return "чистий РДН (без комісії ОР)";
    if (d.mode === "fee") return "РДН мінус комісія ОР";
    return `РДН мінус знижка ${U.fmt(d.value, d.value % 1 ? 2 : 0)} ${d.kind === "pct" ? "%" : "грн/МВт·год"}`;
  };

  Hub.save = () => U.store.set("ueb-view", { tab: state.tab, dam: state.dam, mw: state.mw });
  Hub.render = () => { const t = tabs[Hub.panel()]; if (t && t.render) t.render(); Hub.save(); };
  Hub.show = t => {
    state.tab = t;
    const panel = panelOf(t);
    document.querySelectorAll(".tab").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === t)));
    ["auctions", "compare", "profit", "members", "rating"].forEach(x => { $("tab-" + x).hidden = x !== panel; });
    document.querySelectorAll(".toolbar [data-for]").forEach(f => { f.hidden = !f.dataset.for.split(" ").includes(panel); });
    if (location.hash.slice(1).split("/")[0] !== t) history.replaceState(null, "", "#" + t);
    Hub.render();
  };

  /** Сегментований перемикач: повертає функцію синхронізації aria-pressed. */
  U.segmented = (boxId, items, isOn, onPick) => {
    const box = $(boxId); box.innerHTML = "";
    items.forEach(([v, label, title]) => {
      const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.dataset.v = v;
      if (title) b.title = title;
      b.addEventListener("click", () => onPick(v)); box.appendChild(b);
    });
    const sync = () => box.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(isOn(b.dataset.v))));
    sync(); return sync;
  };
  U.fillSelect = (id, items, value) => {
    const s = $(id); s.innerHTML = items.map(([v, l]) => `<option value="${U.esc(v)}">${U.esc(l)}</option>`).join("");
    if (value != null) s.value = value;
  };

  // ---------- ціна РДН: чистий / зі знижкою / мінус комісія ОР
  function initDam() {
    const changed = () => { Hub.calc.clear(); Hub.render(); };
    const syncMode = U.segmented("damMode", [
      ["net", "Чистий РДН", "Ціна РДН без комісії ОР"],
      ["disc", "РДН зі знижкою", "Від ціни РДН віднімається фіксована знижка у % або грн/МВт·год"],
      ["fee", "РДН − комісія ОР", "Від ціни РДН віднімається тариф (комісія) ОР за відповідний рік"],
    ], v => v === state.dam.mode, v => { state.dam.mode = v; syncMode(); syncDisc(); changed(); });
    const syncKind = U.segmented("discKind", [["pct", "%"], ["uah", "грн"]], v => v === state.dam.kind,
      v => { state.dam.kind = v; syncKind(); changed(); });
    const syncDisc = () => { $("discF").hidden = state.dam.mode !== "disc"; };
    $("disc").value = String(state.dam.value);
    $("disc").addEventListener("input", e => {
      const v = parseFloat(String(e.target.value).replace(",", "."));
      state.dam.value = v >= 0 ? v : 0; changed();
    });
    syncDisc();
  }

  // ---------- тема
  const isDark = () => document.documentElement.dataset.theme !== "light";
  const syncThemeIcon = () => { $("themeIcon").textContent = isDark() ? "light_mode" : "dark_mode"; };

  Hub.start = () => {
    const D = window.UEB;
    if (!D) { document.querySelector("main").innerHTML = '<p class="empty">Немає data.js — запустіть build.py</p>'; return; }
    Hub.D = D; Hub.P = window.UEB_PARTICIPANTS || null;
    $("freshText").textContent = "Оновлено " + D.updated;
    $("theme").addEventListener("click", () => {
      const t = isDark() ? "light" : "dark";
      document.documentElement.dataset.theme = t;
      try { localStorage.setItem("hub-theme-v2", t); } catch (e) { /* без збереження */ }
      syncThemeIcon(); Hub.render();
    });
    syncThemeIcon();
    initDam();
    $("mw").value = String(state.mw);
    $("mw").addEventListener("input", e => {
      const v = parseFloat(String(e.target.value).replace(",", "."));
      if (v >= 0) { state.mw = v; Hub.render(); }
    });
    document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => Hub.show(b.dataset.tab)));
    window.addEventListener("hashchange", () => {
      const t = legacyTab(location.hash.slice(1).split("/")[0]);
      if (TABS.includes(t) && t !== state.tab) Hub.show(t);
    });
    Object.values(tabs).forEach(t => t.init && t.init());
    Hub.show(state.tab);
  };
})();
