/* Вкладки продавців (Енергоатом, ДТЕК, Укргідроенерго, ГарПок): бюлетені або підсумки за декаду / місяць / рік,
   фільтр блоків (тип днів + години), порівняння блоків, графік ціни торгів vs РДН і прибуток при обсязі N МВт. */
(() => {
  "use strict";
  const Hub = window.Hub, { U, calc } = Hub, $ = U.$;
  const views = {};
  const view = () => {
    const s = Hub.state.tab;
    if (!views[s]) views[s] = { step: "auction", year: null, q: "", soldOnly: true, day: "", win: "",
      sort: { key: s === "gp" ? "from" : "date", dir: "desc" }, psort: { key: "p0", dir: "desc" },
      bsort: { key: "margin", dir: "desc" }, open: new Set() };
    return views[s];
  };
  const seller = () => Hub.state.tab;
  const mw = () => Hub.state.mw;
  const sellerAll = () => calc.auctions().filter(a => a.seller === seller());
  const hasBlocks = () => sellerAll().some(a => !a.full);
  const yearOf = a => (a.date || a.from).slice(0, 4);
  const filter = () => { const v = view(); return { seller: seller(), day: v.day || null, win: v.win || null }; };
  const searchOk = a => {
    const q = view().q.trim().toLowerCase();
    return !q || (a.bulletin || a.no || "").toLowerCase().includes(q) || a.block.includes(q);
  };

  // ---------- крок «Торги»
  function auctionList() {
    const v = view(), f = filter();
    return sellerAll().filter(a => calc.match(a, f) && (v.year === "all" || yearOf(a) === v.year)
      && (!v.soldOnly || a.sold) && searchOk(a));
  }

  // ---------- крок «Декада / Місяць / Рік»
  const PCOLS = [
    { key: "p0", label: "Період", title: "Період поставки" },
    { key: "n", label: "Торгів", title: "Торгів з продажем, що постачаються в періоді" },
    { key: "bulletins", label: "Бюлетені", sortable: false, cls: "wrap" },
    { key: "hours", label: "Год", title: "Годин торгів у періоді (сума по торгах, лише години блоків)" },
    { key: "vwap", label: "Ціна", title: "Середньозважена ціна торгів, грн/МВт·год" },
    { key: "rdn", label: "РДН", title: "Середня ціна РДН у годинах торгів, грн/МВт·год" },
    { key: "margin", label: "Маржа", title: "РДН − ціна, грн/МВт·год" },
    { key: "pmw", label: "MW_LABEL" },
    { key: "status", label: "Результат", sortable: false },
  ];
  const periodKey = d => view().step === "decade" ? calc.decadeKey(d) : view().step === "month" ? d.slice(0, 7) : d.slice(0, 4);
  function periodRange(k) {
    const step = view().step;
    if (step === "decade") return calc.decadeRange(k);
    if (step === "month") return [`${k}-01`, calc.decadeRange(`${k}-3`)[1]];
    return [`${k}-01-01`, `${k}-12-31`];
  }
  const periodLabel = k => view().step === "decade" ? U.decadeLabel(k) : view().step === "month" ? U.monthLabel(k) : `${k} рік`;

  function periodRows() {
    const v = view(), f = filter(), keys = new Set();
    sellerAll().filter(a => a.sold && calc.match(a, f) && searchOk(a)).forEach(a => {
      for (let d = a.from; d <= a.to; d = U.addDays(d, 1)) keys.add(periodKey(d));
    });
    return [...keys].filter(k => v.step === "year" || v.year === "all" || k.startsWith(v.year)).map(k => {
      const [p0, p1] = periodRange(k), R = calc.period(p0, p1, f);
      return { k, p0, p1, R, n: R.sold.length, bulletins: R.sold.map(r => r.a.bulletin || r.a.block), hours: calc.hours(R),
        vwap: R.vwapTraded, rdn: R.rdnTraded, margin: R.vwapTraded == null ? null : R.rdnTraded - R.vwapTraded,
        pmw: calc.atMw(R) };
    });
  }

  function periodCell(r, c) {
    switch (c.key) {
      case "p0": return `<td><b>${periodLabel(r.k)}</b><div class="muted" style="font-size:11px">${U.dmy(r.p0)} – ${U.dmy(r.p1)}</div></td>`;
      case "bulletins": {
        const uniq = [...new Set(r.bulletins)];
        return `<td class="wrap" style="text-align:left;font-size:11.5px">${uniq.slice(0, 12).map(U.esc).join(", ") || "—"}${uniq.length > 12 ? ` <span class="muted">+${uniq.length - 12}</span>` : ""}</td>`;
      }
      case "hours": return `<td>${U.fmt(r.hours)}</td>`;
      case "vwap": case "rdn": return `<td>${U.fmt(r[c.key], 2)}</td>`;
      case "margin": return U.td(r.margin, 2);
      case "pmw": return `<td class="${U.cls(r.pmw)}"><b>${U.signed(r.pmw, 0)}</b></td>`;
      case "status": return `<td>${calc.tag(r.R)}</td>`;
      default: return `<td>${U.fmt(r[c.key])}</td>`;
    }
  }

  // ---------- порівняння блоків (усі блоки продавця за обраний рік)
  const BCOLS = [
    { key: "block", label: "Блок", title: "Години (1–24) і тип днів", sortVal: b => b.h0 * 1000 + b.h1 * 10 + "awom".indexOf(b.day) },
    { key: "n", label: "Торгів", title: "Торгів з продажем" },
    { key: "vol", label: "МВт·год", title: "Продано, МВт·год" },
    { key: "vwap", label: "Ціна", title: "Середня ціна торгів (по годинах), грн/МВт·год" },
    { key: "rdn", label: "РДН", title: "Середня ціна РДН у годинах блоку, грн/МВт·год" },
    { key: "margin", label: "Маржа", title: "РДН − ціна, грн/МВт·год" },
    { key: "pmw", label: "MW_LABEL" },
    { key: "share", label: "Прибутк.", title: "Частка прибуткових торгів" },
  ];
  function blockRows() {
    const v = view(), map = new Map();
    sellerAll().filter(a => a.sold && (v.year === "all" || yearOf(a) === v.year) && searchOk(a)).forEach(a => {
      const r = calc.auction(a, a.from, a.to);
      if (!map.has(a.block)) map.set(a.block, { block: a.block, win: a.win, day: a.day, h0: a.h0, h1: a.h1, n: 0, vol: 0, hrs: 0, ps: 0, rs: 0, ms: 0, plus: 0, known: 0 });
      const b = map.get(a.block);
      b.n++; b.vol += a.volSold || 0;
      if (r.hours && r.marginSum != null) { b.hrs += r.hours; b.ps += a.vwap * r.hours; b.rs += r.rdnNet * r.hours; b.ms += r.marginSum; b.known++; if (r.marginSum > 0) b.plus++; }
    });
    return [...map.values()].map(b => ({ ...b, vwap: b.hrs ? b.ps / b.hrs : null, rdn: b.hrs ? b.rs / b.hrs : null,
      margin: b.hrs ? b.ms / b.hrs : null, pmw: b.known ? b.ms * mw() : null, share: b.known ? b.plus / b.known * 100 : null }));
  }
  function blocks() {
    const card = $("aBlocksCard");
    card.hidden = !hasBlocks() || view().step !== "auction";
    if (card.hidden) return;
    const v = view(), rows = blockRows();
    $("aBlocksSub").textContent = `${rows.length} блоків · ${v.year === "all" ? "усі роки" : v.year + " рік"} · натисніть рядок, щоб відфільтрувати торги за блоком`;
    U.sortTable("aBlocks", BCOLS.map(c => c.key === "pmw" ? { ...c, label: `При ${U.mwText()}`, title: "Прибуток при N МВт щогодини блоку, грн" } : c),
      rows, (b, c) => {
        switch (c.key) {
          case "block": return `<td><b>${b.win}</b> <span class="muted">${calc.DAY_WORD[b.day]}</span></td>`;
          case "vol": return `<td>${U.fmt(b.vol)}</td>`;
          case "vwap": case "rdn": return `<td>${U.fmt(b[c.key], 2)}</td>`;
          case "margin": return U.td(b.margin, 2);
          case "pmw": return `<td class="${U.cls(b.pmw)}"><b>${U.signed(b.pmw, 0)}</b></td>`;
          case "share": return `<td>${b.share == null ? "—" : U.fmt(b.share, 0) + "%"}</td>`;
          default: return `<td>${U.fmt(b[c.key])}</td>`;
        }
      }, v.bsort, s => { v.bsort = s; render(); },
      b => `class="click${v.win === b.win && v.day === b.day ? " sel" : ""}" data-win="${b.win}" data-day="${b.day}" title="Показати лише торги блоку ${b.block}"`);
    $("aBlocks").querySelectorAll("tr.click").forEach(tr => tr.addEventListener("click", () => {
      const same = v.win === tr.dataset.win && v.day === tr.dataset.day;
      v.win = same ? "" : tr.dataset.win; v.day = same ? "" : tr.dataset.day; render();
    }));
    const top = [...rows].filter(b => b.margin != null).sort((a, b) => b.margin - a.margin);
    const up = U.css("--up"), down = U.css("--down");
    $("aBlocksChartBox").style.height = Math.max(220, top.length * 24 + 40) + "px";
    U.chart("aBlocksChart", top.map(b => b.block), [{ label: "Маржа", data: top.map(b => b.margin), type: "bar",
      colors: top.map(b => b.margin >= 0 ? up : down) }],
    { horizontal: true, allTicks: true, zeroLine: true, unit: "грн/МВт·год", labels: true, labelFmt: x => U.signed(x, 0) });
  }

  // ---------- плитки і графік
  function tiles(list) {
    const sold = list.filter(a => a.sold);
    const rs = sold.map(a => calc.auction(a, a.from, a.to));
    const vol = sold.reduce((s, a) => s + a.volSold, 0);
    const vwap = vol ? sold.reduce((s, a) => s + a.vwap * a.volSold, 0) / vol : null;
    const pmw = rs.reduce((s, r) => s + (r.marginSum || 0), 0) * mw();
    const plus = rs.filter(r => r.marginSum > 0).length;
    const last = [...sold].sort((a, b) => (b.date || b.from).localeCompare(a.date || a.from))[0];
    const c = U.sellerColor(seller());
    $("aTiles").innerHTML = [
      U.tile("Торгів", U.fmt(list.length), "", `з продажем: ${sold.length} · прибуткових ${plus}`, c),
      U.tile("Продано", U.fmt(vol / 1000, 1), "тис. МВт·год", `запропоновано ${U.fmt(list.reduce((s, a) => s + (a.volSet || 0), 0) / 1000, 1)} тис.`, "--teal"),
      U.tile("Середньозважена ціна", U.fmt(vwap, 2), "грн/МВт·год", "зважено за проданим обсягом", "--mint"),
      U.tile(`Прибуток при ${U.mwText()}`, `<span class="${U.cls(pmw)}">${U.signed(pmw, 0)}</span>`, "грн",
        `кожні торги по ${U.mwText()} щогодини блоку`, pmw >= 0 ? "--up" : "--down"),
      last ? U.tile("Останні торги", `<span style="font-size:17px">${U.esc(last.bulletin || "№ " + last.no)}</span>`, "",
        `${last.date ? U.dmy(last.date) + " · " : ""}${last.full ? "" : last.block + " · "}поставка ${U.dm(last.from)}–${U.dm(last.to)} · ${U.fmt(last.vwap, 2)} грн`, "--s4") : "",
    ].join("");
  }

  function periodTiles(list) {
    const ok = list.filter(r => r.pmw != null);
    const pmw = ok.reduce((s, r) => s + r.pmw, 0);
    const sts = list.map(r => calc.status(r.R));
    const name = { decade: "декад", month: "місяців", year: "років" }[view().step];
    $("aTiles").innerHTML = [
      U.tile(`Періодів (${name})`, U.fmt(list.length), "", "з торгами з продажем", U.sellerColor(seller())),
      U.tile("Прибуткових", `${sts.filter(s => s === "p").length}<small>з ${list.length}</small>`, "", `збиткових ${sts.filter(s => s === "l").length}`, "--up"),
      U.tile(`Прибуток при ${U.mwText()}`, `<span class="${U.cls(pmw)}">${U.signed(pmw, 0)}</span>`, "грн",
        "сума за всі показані періоди", pmw >= 0 ? "--up" : "--down"),
      U.tile("Середня маржа", U.signed(U.mean(ok.map(r => r.margin).filter(v => v != null)), 2), "грн/МВт·год", "середнє по періодах", "--mint"),
    ].join("");
  }

  function chart(labels, vwap, rdn, titles, onClick) {
    U.chart("aChart", labels, [
      { label: "Ціна торгів", data: vwap, c: U.sellerColor(seller()), points: 3, fill: true },
      { label: "РДН у годинах поставки", data: rdn, c: "--s2", points: 3 },
    ], { unit: "грн/МВт·год", titles, onClick, labels: labels.length <= 31 });
  }

  function syncFilters() {
    const v = view(), all = sellerAll();
    const years = [...new Set(all.map(yearOf))].sort().reverse();
    if (v.year == null) v.year = years[0] || "all";
    U.fillSelect("aYear", [["all", "Усі роки"], ...years.map(y => [y, y])], v.year);
    const wins = [...new Set(all.filter(a => !v.day || a.day === v.day).map(a => a.win))]
      .sort((a, b) => {
        const x = a.split(/\D+/).map(Number), y = b.split(/\D+/).map(Number);
        for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
        return 0;
      });
    if (v.win && !wins.includes(v.win)) v.win = "";
    U.fillSelect("aWin", [["", `Усі години (${wins.length})`], ...wins.map(w => [w, w])], v.win);
    if ($("aSearch").value !== v.q) $("aSearch").value = v.q;
    $("aSoldOnly").checked = v.soldOnly;
    $("aDayF").hidden = $("aWinF").hidden = !hasBlocks();
    $("aYearF").hidden = v.step === "year";
    $("aSoldF").hidden = v.step !== "auction";
    syncStep(); syncDay();
  }

  function render() {
    const v = view(), s = Hub.seller(seller());
    syncFilters();
    $("aSellerName").textContent = s.name;
    const blk = v.win || v.day ? ` · блок ${v.win || "усі години"}${v.day ? ", " + calc.DAY_WORD[v.day] : ""}` : "";
    const mwLabel = `При ${U.mwText()}`;
    if (v.step === "auction") {
      const list = auctionList();
      tiles(list);
      const pts = list.filter(a => a.sold).sort((a, b) => a.from.localeCompare(b.from)).map(a => ({ a, r: calc.auction(a, a.from, a.to) }));
      chart(pts.map(x => U.dmy(x.a.from)), pts.map(x => x.a.vwap), pts.map(x => x.r.rdnNet),
        pts.map(x => `${x.a.bulletin || "№ " + x.a.no} · ${x.a.full ? "" : x.a.block + " · "}поставка ${U.dmy(x.a.from)}–${U.dmy(x.a.to)}`),
        i => Hub.goProfit(pts[i].a.from, pts[i].a.to, seller()));
      $("aTitle").textContent = seller() === "gp" ? "Угоди" : "Торги (бюлетені)";
      $("aSub").textContent = `${list.length} рядків${blk} · ціни грн/МВт·год без ПДВ · ${U.damText()} · натисніть рядок, щоб розкрити бюлетень`;
      Hub.trades.render("aTable", list, v, { noBlock: !hasBlocks() });
    } else {
      const list = periodRows();
      periodTiles(list);
      const asc = [...list].sort((a, b) => a.p0.localeCompare(b.p0));
      chart(asc.map(r => v.step === "decade" ? U.decadeShort(r.k) + " " + r.k.slice(2, 4) : v.step === "month" ? r.k.slice(5) + "." + r.k.slice(0, 4) : r.k),
        asc.map(r => r.vwap), asc.map(r => r.rdn), asc.map(r => periodLabel(r.k)), i => Hub.goProfit(asc[i].p0, asc[i].p1, seller()));
      $("aTitle").textContent = { decade: "Торги по декадах", month: "Торги по місяцях", year: "Торги по роках" }[v.step];
      $("aSub").textContent = `${list.length} періодів${blk} · лише години торгів, що потрапляють у період · ${U.damText()}`;
      U.sortTable("aTable", PCOLS.map(c => c.key === "pmw" ? { ...c, label: mwLabel, title: "Прибуток при N МВт щогодини блоку, грн" } : c),
        list, periodCell, v.psort, s2 => { v.psort = s2; render(); },
        r => `class="click" data-from="${r.p0}" data-to="${r.p1}" title="Детально у вкладці «Прибутковість»"`);
      $("aTable").querySelectorAll("tr.click").forEach(tr =>
        tr.addEventListener("click", () => Hub.goProfit(tr.dataset.from, tr.dataset.to, seller())));
    }
    blocks();
  }

  let syncStep = () => {}, syncDay = () => {};
  Hub.tab("auctions", {
    init() {
      syncStep = U.segmented("aStep", [["auction", "Торги"], ["decade", "Декада"], ["month", "Місяць"], ["year", "Рік"]],
        v => v === view().step, v => { view().step = v; render(); });
      syncDay = U.segmented("aDay", [["", "Усі"], ["a", "всі дні"], ["w", "робочі"], ["o", "неробочі"]],
        v => v === view().day, v => { view().day = v; render(); });
      $("aYear").addEventListener("change", e => { view().year = e.target.value; render(); });
      $("aWin").addEventListener("change", e => { view().win = e.target.value; render(); });
      $("aSearch").addEventListener("input", e => { view().q = e.target.value; render(); });
      $("aSoldOnly").addEventListener("change", e => { view().soldOnly = e.target.checked; render(); });
    },
    render,
  });
})();
