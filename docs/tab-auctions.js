/* Вкладка «Торги»: бюлетені (дата, бюлетень, поставка, лоти, обсяг, ціни) або підсумки за декаду / місяць / рік,
   графік VWAP vs РДН і прибуток при обсязі N МВт: Σ годин (N × РДН − N × середньозважена ціна). */
(() => {
  "use strict";
  const Hub = window.Hub, { U, calc } = Hub, $ = U.$;
  const st = { step: "auction", year: "all", q: "", soldOnly: true,
    sort: { key: "date", dir: "desc" }, psort: { key: "p0", dir: "desc" } };
  const mw = () => Hub.state.mw;

  // ---------- крок «Торги»: кожен бюлетень
  const COLS = [
    { key: "date", label: "Дата торгів" },
    { key: "bulletin", label: "Бюлетень" },
    { key: "from", label: "Поставка з – по" },
    { key: "days", label: "Днів" },
    { key: "lotsSold", label: "Лоти: продано / запроп." },
    { key: "volSold", label: "Обсяг, МВт·год: продано / запроп." },
    { key: "pct", label: "%" },
    { key: "minPrice", label: "Стартова ціна*" },
    { key: "maxPrice", label: "Макс." },
    { key: "vwap", label: "Середньозваж." },
    { key: "rdn", label: "РДН" },
    { key: "margin", label: "Маржа" },
    { key: "pmw", label: "MW_LABEL" },
    { key: "profit", label: "Прибуток (весь обсяг), грн" },
  ];

  function auctionRows() {
    const q = st.q.trim().toLowerCase();
    return calc.auctions()
      .filter(a => st.year === "all" || (a.date || a.from).startsWith(st.year))
      .filter(a => !st.soldOnly || a.sold)
      .filter(a => !q || a.bulletin.toLowerCase().includes(q))
      .map(a => {
        const r = calc.auction(a, a.from, a.to);
        return { ...a, a, pct: a.volSet ? a.volSold / a.volSet * 100 : null, rdn: r.rdnNet,
          margin: r.marginAvg, pmw: r.marginSum == null ? null : r.marginSum * mw(), profit: r.profit, missing: r.missing };
      });
  }

  function auctionCell(r, c) {
    const v = r[c.key];
    switch (c.key) {
      case "date": return `<td>${U.dmy(v)}</td>`;
      case "from": return `<td>${U.dm(r.from)}–${U.dmy(r.to)}</td>`;
      case "lotsSold": return `<td>${U.fmt(r.lotsSold)} <span class="muted">/ ${U.fmt(r.lotsOff)}</span></td>`;
      case "volSold": return `<td>${U.fmt(r.volSold)} <span class="muted">/ ${r.volSet ? U.fmt(r.volSet) : "—"}</span></td>`;
      case "bulletin": return `<td style="text-align:left"><b>${U.esc(v)}</b></td>`;
      case "pct": return `<td>${v == null ? "—" : U.fmt(v, 1) + "%"}</td>`;
      case "minPrice": case "maxPrice": case "vwap": return `<td>${v ? U.fmt(v, 2) : "—"}</td>`;
      case "rdn": return `<td title="${r.missing ? `немає цін РДН за ${r.missing} дн.` : ""}">${U.fmt(v, 2)}${r.missing ? " ⚠" : ""}</td>`;
      case "margin": return r.a.sold ? U.td(v, 2) : "<td>—</td>";
      case "pmw": return r.a.sold ? `<td class="${U.cls(v)}"><b>${U.signed(v, 0)}</b></td>` : "<td>—</td>";
      case "profit": return r.a.sold ? U.td(v, 0) : "<td>—</td>";
      default: return `<td>${v ? U.fmt(v, 0) : "—"}</td>`;
    }
  }

  // ---------- крок «Декада / Місяць / Рік»: підсумки за період поставки
  const PCOLS = [
    { key: "p0", label: "Період поставки" },
    { key: "n", label: "Торгів" },
    { key: "bulletins", label: "Бюлетені", sortable: false, cls: "wrap" },
    { key: "volume", label: "Обсяг у періоді, МВт·год" },
    { key: "vwap", label: "Середньозваж." },
    { key: "rdn", label: "РДН" },
    { key: "margin", label: "Маржа" },
    { key: "pmw", label: "MW_LABEL" },
    { key: "profit", label: "Прибуток (весь обсяг), грн" },
    { key: "status", label: "Результат", sortable: false },
  ];
  const periodKey = d => st.step === "decade" ? calc.decadeKey(d) : st.step === "month" ? d.slice(0, 7) : d.slice(0, 4);
  function periodRange(k) {
    if (st.step === "decade") return calc.decadeRange(k);
    if (st.step === "month") return [`${k}-01`, calc.decadeRange(`${k}-3`)[1]];
    return [`${k}-01-01`, `${k}-12-31`];
  }
  const periodLabel = k => st.step === "decade" ? U.decadeLabel(k) : st.step === "month" ? U.monthLabel(k) : `${k} рік`;

  function periodRows() {
    const q = st.q.trim().toLowerCase(), keys = new Set();
    calc.auctions().filter(a => a.sold && (!q || a.bulletin.toLowerCase().includes(q))).forEach(a => {
      for (let d = a.from; d <= a.to; d = U.addDays(d, 1)) keys.add(periodKey(d));
    });
    return [...keys].filter(k => st.step === "year" || st.year === "all" || k.startsWith(st.year)).map(k => {
      const [p0, p1] = periodRange(k), R = calc.period(p0, p1);
      const sold = R.withData.length ? R.withData : R.sold;
      return { k, p0, p1, R, n: R.sold.length, bulletins: R.sold.map(r => r.a.bulletin), volume: R.volume, vwap: R.vwap,
        rdn: Hub.state.tariff ? R.rdnNet : R.rdnAvg, margin: R.marginAvg,
        pmw: R.marginSum == null ? null : R.marginSum * mw(), profit: R.profit, sold };
    });
  }

  function periodCell(r, c) {
    switch (c.key) {
      case "p0": return `<td><b>${periodLabel(r.k)}</b><div class="muted" style="font-size:11px">${U.dmy(r.p0)} – ${U.dmy(r.p1)}</div></td>`;
      case "bulletins": return `<td class="wrap" style="text-align:left;font-size:11.5px">${r.bulletins.map(U.esc).join(", ") || "—"}</td>`;
      case "volume": return `<td>${U.fmt(r.volume)}</td>`;
      case "vwap": case "rdn": return `<td>${U.fmt(r[c.key], 2)}</td>`;
      case "margin": return U.td(r.margin, 2);
      case "pmw": return `<td class="${U.cls(r.pmw)}"><b>${U.signed(r.pmw, 0)}</b></td>`;
      case "profit": return U.td(r.profit, 0);
      case "status": return `<td>${calc.tag(r.R)}</td>`;
      default: return `<td>${U.fmt(r[c.key])}</td>`;
    }
  }

  // ---------- плитки і графік
  const tile = (k, v, small, d, c = "--cyan") =>
    `<div class="tile" style="--c:var(${c})"><div class="k">${k}</div><div class="v">${v}<small>${small}</small></div><div class="d">${d}</div></div>`;

  function tiles(list) {
    const sold = list.filter(r => r.a.sold);
    const vol = sold.reduce((s, r) => s + r.volSold, 0);
    const vwap = vol ? sold.reduce((s, r) => s + r.vwap * r.volSold, 0) / vol : null;
    const pmw = sold.reduce((s, r) => s + (r.pmw || 0), 0);
    const plus = sold.filter(r => r.pmw > 0).length;
    const last = [...calc.auctions()].filter(a => a.sold).sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0];
    $("aTiles").innerHTML = [
      tile("Торгів", U.fmt(list.length), "", `з продажем: ${sold.length} · прибуткових ${plus}`),
      tile("Продано", U.fmt(vol / 1000, 1), "тис. МВт·год", `запропоновано ${U.fmt(list.reduce((s, r) => s + (r.volSet || 0), 0) / 1000, 1)} тис.`, "--teal"),
      tile("Середньозважена ціна", U.fmt(vwap, 2), "грн/МВт·год", "зважено за проданим обсягом", "--mint"),
      tile(`Прибуток при ${U.mwText()}`, `<span class="${U.cls(pmw)}">${U.signed(pmw, 0)}</span>`, "грн",
        `кожні торги по ${U.mwText()} щогодини поставки`, pmw >= 0 ? "--up" : "--down"),
      last ? tile("Останні торги", `<span style="font-size:17px">${U.esc(last.bulletin)}</span>`, "", `${U.dmy(last.date)} · поставка ${U.dm(last.from)}–${U.dm(last.to)} · ${U.fmt(last.vwap, 2)} грн`, "--s4") : "",
    ].join("");
  }

  function periodTiles(list) {
    const ok = list.filter(r => r.pmw != null);
    const pmw = ok.reduce((s, r) => s + r.pmw, 0);
    const st2 = list.map(r => calc.status(r.R));
    const name = { decade: "декад", month: "місяців", year: "років" }[st.step];
    $("aTiles").innerHTML = [
      tile(`Періодів (${name})`, U.fmt(list.length), "", `з торгами з продажем`),
      tile("Прибуткових", `${st2.filter(s => s === "p").length}<small>з ${list.length}</small>`, "", `збиткових ${st2.filter(s => s === "l").length}`, "--up"),
      tile(`Прибуток при ${U.mwText()}`, `<span class="${U.cls(pmw)}">${U.signed(pmw, 0)}</span>`, "грн",
        "сума за всі показані періоди", pmw >= 0 ? "--up" : "--down"),
      tile("Середня маржа", U.signed(U.mean(ok.map(r => r.margin).filter(v => v != null)), 2), "грн/МВт·год", "середнє по періодах", "--mint"),
    ].join("");
  }

  function chart(labels, vwap, rdn, titles, onClick) {
    U.chart("aChart", labels, [
      { label: "Середньозважена ціна торгів", data: vwap, c: "--s1", points: 3, fill: true },
      { label: "РДН за період поставки", data: rdn, c: "--s2", points: 3 },
    ], { unit: "грн/МВт·год", titles, onClick });
  }

  function bindClicks() {
    $("aTable").querySelectorAll("tr.click").forEach(tr =>
      tr.addEventListener("click", () => Hub.goProfit(tr.dataset.from, tr.dataset.to)));
  }

  function render() {
    syncStep();
    $("aYearF").hidden = st.step === "year";
    $("aSoldF").hidden = st.step !== "auction";
    const mwLabel = `Прибуток при ${U.mwText()}, грн`;
    const tariff = `РДН ${Hub.state.tariff ? "мінус тариф ОР" : "без тарифу ОР"}`;
    if (st.step === "auction") {
      const list = auctionRows();
      tiles(list);
      const pts = list.filter(r => r.a.sold).sort((a, b) => a.from.localeCompare(b.from));
      chart(pts.map(r => U.dmy(r.from)), pts.map(r => r.vwap), pts.map(r => r.rdn),
        pts.map(r => `${r.bulletin} · поставка ${U.dmy(r.from)}–${U.dmy(r.to)}`), i => Hub.goProfit(pts[i].from, pts[i].to));
      $("aTitle").textContent = "Наявні торги (бюлетені)";
      $("aSub").textContent = `${list.length} рядків · ціни й маржа грн/МВт·год без ПДВ · ${tariff}`;
      U.sortTable("aTable", COLS.map(c => c.key === "pmw" ? { ...c, label: mwLabel } : c), list, auctionCell, st.sort,
        s => { st.sort = s; render(); },
        r => `class="click" data-from="${r.from}" data-to="${r.to}" title="Прибутковість цих торгів погодинно"`);
    } else {
      const list = periodRows();
      periodTiles(list);
      const asc = [...list].sort((a, b) => a.p0.localeCompare(b.p0));
      chart(asc.map(r => st.step === "decade" ? U.decadeShort(r.k) + " " + r.k.slice(2, 4) : st.step === "month" ? r.k.slice(5) + "." + r.k.slice(0, 4) : r.k),
        asc.map(r => r.vwap), asc.map(r => r.rdn), asc.map(r => periodLabel(r.k)), i => Hub.goProfit(asc[i].p0, asc[i].p1));
      $("aTitle").textContent = { decade: "Торги по декадах", month: "Торги по місяцях", year: "Торги по роках" }[st.step];
      $("aSub").textContent = `${list.length} періодів · торги, що постачаються в періоді (лише години, які в нього потрапляють) · ${tariff}`;
      U.sortTable("aTable", PCOLS.map(c => c.key === "pmw" ? { ...c, label: mwLabel } : c), list, periodCell, st.psort,
        s => { st.psort = s; render(); },
        r => `class="click" data-from="${r.p0}" data-to="${r.p1}" title="Детально у вкладці «Прибутковість»"`);
    }
    bindClicks();
  }

  let syncStep = () => {};
  Hub.tab("auctions", {
    init() {
      const years = [...new Set(calc.auctions().map(a => (a.date || a.from).slice(0, 4)))].sort().reverse();
      st.year = years[0] || "all";
      U.fillSelect("aYear", [["all", "Усі роки"], ...years.map(y => [y, y])], st.year);
      syncStep = U.segmented("aStep", [["auction", "Торги"], ["decade", "Декада"], ["month", "Місяць"], ["year", "Рік"]],
        v => v === st.step, v => { st.step = v; render(); });
      $("aYear").addEventListener("change", e => { st.year = e.target.value; render(); });
      $("aSearch").addEventListener("input", e => { st.q = e.target.value; render(); });
      $("aSoldOnly").addEventListener("change", e => { st.soldOnly = e.target.checked; render(); });
    },
    render,
  });
})();
