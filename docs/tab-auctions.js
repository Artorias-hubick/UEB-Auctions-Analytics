/* Вкладка «Торги»: таблиця бюлетенів (дата, бюлетень, поставка, лоти, обсяг, ціни) і графік VWAP vs РДН. */
(() => {
  "use strict";
  const Hub = window.Hub, { U, calc } = Hub, $ = U.$;
  const st = { year: "all", q: "", soldOnly: true, sort: { key: "date", dir: "desc" } };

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
    { key: "profit", label: "Прибуток, грн" },
  ];

  function rows() {
    const q = st.q.trim().toLowerCase();
    return calc.auctions()
      .filter(a => st.year === "all" || (a.date || a.from).startsWith(st.year))
      .filter(a => !st.soldOnly || a.sold)
      .filter(a => !q || a.bulletin.toLowerCase().includes(q))
      .map(a => {
        const r = calc.auction(a, a.from, a.to);
        return { ...a, a, pct: a.volSet ? a.volSold / a.volSet * 100 : null, rdn: r.rdnNet,
          margin: r.marginAvg, profit: r.profit, missing: r.missing };
      });
  }

  function cell(r, c) {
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
      case "profit": return r.a.sold ? U.td(v, 0) : "<td>—</td>";
      default: return `<td>${v ? U.fmt(v, 0) : "—"}</td>`;
    }
  }

  function tiles(list) {
    const sold = list.filter(r => r.a.sold);
    const vol = sold.reduce((s, r) => s + r.volSold, 0);
    const vwap = vol ? sold.reduce((s, r) => s + r.vwap * r.volSold, 0) / vol : null;
    const profit = sold.reduce((s, r) => s + (r.profit || 0), 0);
    const last = [...calc.auctions()].filter(a => a.sold).sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0];
    const t = (k, v, small, d, c = "--cyan") =>
      `<div class="tile" style="--c:var(${c})"><div class="k">${k}</div><div class="v">${v}<small>${small}</small></div><div class="d">${d}</div></div>`;
    $("aTiles").innerHTML = [
      t("Торгів", U.fmt(list.length), "", `з продажем: ${sold.length}`),
      t("Продано", U.fmt(vol / 1000, 1), "тис. МВт·год", `запропоновано ${U.fmt(list.reduce((s, r) => s + (r.volSet || 0), 0) / 1000, 1)} тис.`, "--teal"),
      t("Середньозважена ціна", U.fmt(vwap, 2), "грн/МВт·год", "зважено за проданим обсягом", "--mint"),
      t("Прибуток відносно РДН", `<span class="${U.cls(profit)}">${U.signed(profit / 1e6, 2)}</span>`, "млн грн",
        "Σ по торгах з продажем", profit >= 0 ? "--up" : "--down"),
      last ? t("Останні торги", `<span style="font-size:17px">${U.esc(last.bulletin)}</span>`, "", `${U.dmy(last.date)} · поставка ${U.dm(last.from)}–${U.dm(last.to)} · ${U.fmt(last.vwap, 2)} грн`, "--s4") : "",
    ].join("");
  }

  function chart(list) {
    const pts = list.filter(r => r.a.sold).sort((a, b) => a.from.localeCompare(b.from));
    U.chart("aChart", pts.map(r => U.dmy(r.from)), [
      { label: "Середньозважена ціна торгів", data: pts.map(r => r.vwap), c: "--s1", points: 3, fill: true },
      { label: "РДН за період поставки", data: pts.map(r => r.rdn), c: "--s2", points: 3 },
    ], { unit: "грн/МВт·год", titles: pts.map(r => `${r.bulletin} · поставка ${U.dmy(r.from)}–${U.dmy(r.to)}`),
      onClick: i => Hub.goProfit(pts[i].from, pts[i].to) });
  }

  function render() {
    const list = rows();
    tiles(list); chart(list);
    $("aSub").textContent = `${list.length} рядків · ціни й маржа грн/МВт·год без ПДВ · РДН ${Hub.state.tariff ? "мінус тариф ОР" : "без тарифу ОР"}`;
    U.sortTable("aTable", COLS, list, cell, st.sort, s => { st.sort = s; render(); },
      r => `class="click" data-from="${r.from}" data-to="${r.to}" title="Прибутковість цих торгів погодинно"`);
    $("aTable").querySelectorAll("tr.click").forEach(tr =>
      tr.addEventListener("click", () => Hub.goProfit(tr.dataset.from, tr.dataset.to)));
  }

  Hub.tab("auctions", {
    init() {
      const years = [...new Set(calc.auctions().map(a => (a.date || a.from).slice(0, 4)))].sort().reverse();
      st.year = years[0] || "all";
      U.fillSelect("aYear", [["all", "Усі роки"], ...years.map(y => [y, y])], st.year);
      $("aYear").addEventListener("change", e => { st.year = e.target.value; render(); });
      $("aSearch").addEventListener("input", e => { st.q = e.target.value; render(); });
      $("aSoldOnly").addEventListener("change", e => { st.soldOnly = e.target.checked; render(); });
    },
    render,
  });
})();
