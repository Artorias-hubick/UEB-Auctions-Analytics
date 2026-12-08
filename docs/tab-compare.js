/* Вкладка «Порівняння»: обраний період (спільний з «Прибутковістю») → усі продавці й усі торги з поставкою в ньому,
   картки продавців, прибуток при N МВт, ціна vs РДН, маржа по днях і годинах доби, таблиця всіх торгів. */
(() => {
  "use strict";
  const Hub = window.Hub, { U, calc } = Hub, $ = U.$;
  const tst = { sort: { key: "pmw", dir: "desc" }, open: new Set() };

  function sellerStats(p0, p1) {
    return Hub.D.sellers.map(s => {
      const R = calc.period(p0, p1, { seller: s.id });
      const known = R.withData.filter(r => r.marginSum != null);
      return { s, R, n: R.sold.length, offered: R.rows.length, hours: calc.hours(R), pmw: calc.atMw(R),
        plus: known.filter(r => r.marginSum > 0).length, known: known.length,
        margin: R.vwapTraded == null ? null : R.rdnTraded - R.vwapTraded };
    });
  }

  function result(stats, [p0, p1]) {
    const tot = stats.reduce((s, x) => s + (x.pmw || 0), 0), any = stats.some(x => x.pmw != null);
    const best = [...stats].filter(x => x.pmw != null).sort((a, b) => b.pmw - a.pmw)[0];
    const box = $("cResult");
    box.className = "result" + (any && tot < 0 ? " loss" : "");
    box.innerHTML = `<div class="meta"><span class="hl">${U.esc(Hub.period.label())}</span><span>${U.dmy(p0)} – ${U.dmy(p1)}</span><span>${U.damText()}</span></div>
      <div class="big">${any ? U.signed(tot, 0) + " грн" : "Немає даних"}</div>
      <div class="meta"><span class="hl">Разом усі продавці при ${U.mwText()} щогодини блоку</span>
        <span>${stats.reduce((s, x) => s + x.n, 0)} торгів з продажем</span>
        ${best ? `<span>найприбутковіший: <b>${U.esc(best.s.short)}</b> ${U.signed(best.pmw, 0)} грн</span>` : ""}</div>`;
  }

  function cards(stats) {
    $("cCards").innerHTML = stats.map(x => `<div class="scard" style="--c:var(${U.sellerColor(x.s.id)})">
      <div class="sc-head"><b>${U.esc(x.s.name)}</b>${x.n ? calc.tag(x.R) : '<span class="tag">немає торгів</span>'}</div>
      <div class="sc-big ${U.cls(x.pmw)}">${U.signed(x.pmw, 0)}<small> грн при ${U.mwText()}</small></div>
      <div class="sc-grid">
        <div><span>Торгів</span><b>${x.n}<small> / ${x.offered}</small></b></div>
        <div><span>Прибуткових</span><b>${x.known ? `${x.plus}<small> з ${x.known}</small>` : "—"}</b></div>
        <div><span>Ціна</span><b>${U.fmt(x.R.vwapTraded, 0)}</b></div>
        <div><span>РДН</span><b>${U.fmt(x.R.rdnTraded, 0)}</b></div>
        <div><span>Маржа</span><b class="${U.cls(x.margin)}">${U.signed(x.margin, 0)}</b></div>
        <div><span>Годин</span><b>${U.fmt(x.hours)}</b></div>
      </div></div>`).join("");
  }

  function charts(stats, days) {
    const names = stats.map(x => x.s.short), cols = stats.map(x => U.css(U.sellerColor(x.s.id)));
    U.chart("cProfit", names, [{ label: `При ${U.mwText()}`, data: stats.map(x => x.pmw), type: "bar", colors: cols }],
      { unit: "грн", zeroLine: true, digits: 0, labels: true, legend: false });
    U.chart("cPrice", names, [
      { label: "Ціна торгів", data: stats.map(x => x.R.vwapTraded), type: "bar", c: "--s1", colors: cols.map(c => U.alpha(c, .85)) },
      { label: "РДН у годинах торгів", data: stats.map(x => x.R.rdnTraded), type: "bar", c: "--s2" },
    ], { unit: "грн/МВт·год", digits: 2, labels: true, labelFmt: v => U.fmt(v, 0) });
    const active = stats.filter(x => x.n);
    const lbl = days.map(x => days.length > 120 ? U.dmy(x.d) : U.dm(x.d));
    U.chart("cDaily", lbl, active.map(x => ({ label: x.s.short, type: "bar", c: U.sellerColor(x.s.id), stack: "s",
      data: days.map(d => d.bySeller[x.s.id] == null ? null : d.bySeller[x.s.id] * Hub.state.mw) })),
    { unit: "грн", zeroLine: true, digits: 0, stacked: true, titles: days.map(x => U.dmy(x.d)), labels: days.length <= 31 && active.length === 1 });
    const hourly = active.map(x => {
      const ds = calc.daily(...Hub.period.range(), { seller: x.s.id });
      return Array.from({ length: 24 }, (_, h) => {
        const n = ds.reduce((s, d) => s + (d.hm[h] != null ? d.hc[h] : 0), 0);
        return n ? ds.reduce((s, d) => s + (d.hm[h] != null ? d.hm[h] * d.hc[h] : 0), 0) / n : null;
      });
    });
    U.chart("cHourly", Array.from({ length: 24 }, (_, h) => String(h + 1)),
      active.map((x, i) => ({ label: x.s.short, data: hourly[i], c: U.sellerColor(x.s.id), points: 3 })),
      { unit: "грн/МВт·год", zeroLine: true, allTicks: true, titles: Array.from({ length: 24 }, (_, h) => `Година ${h + 1}`),
        labels: active.length <= 2, labelFmt: v => U.fmt(v, 0) });
  }

  function render() {
    Hub.period.sync();
    const [p0, p1] = Hub.period.range();
    const stats = sellerStats(p0, p1);
    result(stats, [p0, p1]); cards(stats);
    charts(stats, calc.daily(p0, p1));
    const list = stats.flatMap(x => x.R.sold.map(r => r.a));
    $("cTableSub").textContent = `${list.length} торгів з поставкою в періоді · показники — лише за дні періоду · натисніть рядок, щоб розкрити бюлетень`;
    Hub.trades.render("cTable", list, tst, { range: [p0, p1] });
  }

  Hub.tab("compare", { render });
})();
