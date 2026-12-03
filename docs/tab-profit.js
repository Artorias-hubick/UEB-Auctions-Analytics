/* Вкладка «Прибутковість»: обраний період (декада / місяць / рік / довільний) → усі торги з поставкою
   в ньому, середньозважена ціна проти погодинної РДН, прибуток/збиток, розбивка по днях, годинах і декадах. */
(() => {
  "use strict";
  const Hub = window.Hub, { U, calc } = Hub, $ = U.$;
  const HEAT_MAX_DAYS = 62;
  const st = { mode: "decade", year: null, month: 1, dec: 1, from: null, to: null };

  function range() {
    const y = st.year, m = String(st.month).padStart(2, "0");
    if (st.mode === "decade") return calc.decadeRange(`${y}-${m}-${st.dec}`);
    if (st.mode === "month") return calc.decadeRange(`${y}-${m}-1`).map((d, i) => i ? calc.decadeRange(`${y}-${m}-3`)[1] : d);
    if (st.mode === "year") return [`${y}-01-01`, `${y}-12-31`];
    return st.from <= st.to ? [st.from, st.to] : [st.to, st.from];
  }
  function label([a, b]) {
    if (st.mode === "decade") return U.decadeLabel(`${st.year}-${String(st.month).padStart(2, "0")}-${st.dec}`);
    if (st.mode === "month") return `${U.MONTHS[st.month - 1]} ${st.year}`;
    if (st.mode === "year") return `${st.year} рік`;
    return `${U.dmy(a)} – ${U.dmy(b)}`;
  }
  function step(dir) {
    if (st.mode === "decade") {
      let k = st.dec + dir, m = st.month, y = +st.year;
      if (k > 3) { k = 1; m++; } if (k < 1) { k = 3; m--; }
      if (m > 12) { m = 1; y++; } if (m < 1) { m = 12; y--; }
      Object.assign(st, { dec: k, month: m, year: String(y) });
    } else if (st.mode === "month") {
      let m = st.month + dir, y = +st.year;
      if (m > 12) { m = 1; y++; } if (m < 1) { m = 12; y--; }
      Object.assign(st, { month: m, year: String(y) });
    } else if (st.mode === "year") st.year = String(+st.year + dir);
    else {
      const n = U.daysBetween(st.from, st.to) + 1;
      st.from = U.addDays(st.from, dir * n); st.to = U.addDays(st.to, dir * n);
    }
    sync(); render();
  }

  let syncMode, syncDec;
  function sync() {
    syncMode(); syncDec();
    const years = [...$("pYear").options].map(o => o.value);
    if (!years.includes(st.year)) U.fillSelect("pYear", [...new Set([...years, st.year])].sort().reverse().map(y => [y, y]));
    $("pYear").value = st.year; $("pMonth").value = String(st.month);
    const [a, b] = range(); $("pFrom").value = st.from || a; $("pTo").value = st.to || b;
    $("pYearF").hidden = st.mode === "range"; $("pMonthF").hidden = !["decade", "month"].includes(st.mode);
    $("pDecF").hidden = st.mode !== "decade"; $("pRangeF").hidden = st.mode !== "range";
    if (Hub.state.tab !== "profit") ["pYearF", "pMonthF", "pDecF", "pRangeF"].forEach(id => { $(id).hidden = true; });
  }

  function result(R, lbl) {
    const box = $("pResult"), loss = R.profit != null && R.profit < 0;
    box.className = "result" + (loss ? " loss" : "");
    const note = R.daysData < R.daysTotal ? ` · ціни РДН відомі за ${R.daysData} з ${R.daysTotal} дн.` : "";
    box.innerHTML = R.withData.length ? `
      <div class="meta"><span class="hl">${U.esc(lbl)}</span><span>${U.dmy(R.p0)} – ${U.dmy(R.p1)}${note}</span></div>
      <div class="big">${U.signed(R.profit, 0)} грн</div>
      <div class="meta"><span>${loss ? "Збиток" : "Прибуток"} ${R.withData.length} торгів відносно РДН</span>
        <span>обсяг ${U.fmt(R.volume, 0)} МВт·год</span><span>маржа ${U.signed(R.marginAvg, 2)} грн/МВт·год</span>
        <span class="hl" title="Кожні торги по N МВт щогодини: Σ (N × РДН − N × середньозважена ціна)">при ${U.mwText()}: ${U.signed(R.marginSum * Hub.state.mw, 0)} грн</span>
        <span>РДН ${Hub.state.tariff ? "мінус тариф ОР" : "без тарифу ОР"}</span></div>` :
      `<div class="meta"><span class="hl">${U.esc(lbl)}</span><span>${U.dmy(R.p0)} – ${U.dmy(R.p1)}</span></div>
       <div class="big" style="color:var(--muted)">Немає даних</div>
       <div class="meta"><span>${R.sold.length ? "Ціни РДН за цей період ще не опубліковані" : "У цьому періоді немає торгів з продажем"}</span></div>`;
  }

  function tiles(R) {
    const plus = R.withData.filter(r => r.profit > 0).length;
    const t = (k, v, small, d, c) =>
      `<div class="tile" style="--c:var(${c})"><div class="k">${k}</div><div class="v">${v}<small>${small}</small></div><div class="d">${d}</div></div>`;
    $("pTiles").innerHTML = [
      t("Середньозважена ціна торгів", U.fmt(R.vwap, 2), "грн/МВт·год", "зважено за обсягом у періоді", "--cyan"),
      t("Середня ціна РДН", U.fmt(Hub.state.tariff ? R.rdnNet : R.rdnAvg, 2), "грн/МВт·год",
        Hub.state.tariff ? `без тарифу ОР: ${U.fmt(R.rdnAvg, 2)}` : "погодинна, ОЕС", "--s2"),
      t("Маржа", `<span class="${U.cls(R.marginAvg)}">${U.signed(R.marginAvg, 2)}</span>`, "грн/МВт·год", "РДН − ціна торгів", R.marginAvg >= 0 ? "--up" : "--down"),
      t("Прибуткових торгів", `${plus}<small>з ${R.withData.length}</small>`, "", R.rows.length > R.sold.length ?
        `ще ${R.rows.length - R.sold.length} торгів без продажу` : "усі торги періоду з продажем", "--mint"),
    ].join("");
  }

  const TCOLS = [
    { key: "bulletin", label: "Бюлетень" }, { key: "date", label: "Дата торгів" },
    { key: "delivery", label: "Поставка" }, { key: "inPeriod", label: "У періоді" },
    { key: "hours", label: "Годин" }, { key: "mw", label: "Потужність, МВт" },
    { key: "vwap", label: "Середньозваж. ціна" }, { key: "rdn", label: "РДН" },
    { key: "margin", label: "Маржа" }, { key: "pmw", label: "MW" }, { key: "profit", label: "Прибуток (весь обсяг), грн" },
  ];
  let tsort = { key: "date", dir: "asc" };
  function table(R) {
    const rows = R.sold.map(r => ({ bulletin: r.a.bulletin, date: r.a.date, delivery: r.a.from, inPeriod: r.from, r,
      hours: r.hours, mw: r.a.mw, vwap: r.a.vwap, rdn: r.rdnNet, margin: r.marginAvg, pmw: r.marginSum * Hub.state.mw, profit: r.profit }));
    const total = { volume: R.volume, profit: R.profit };
    const cols = TCOLS.map(c => c.key === "pmw" ? { ...c, label: `При ${U.mwText()}, грн` } : c);
    U.sortTable("pTable", cols, rows, (x, c) => {
      const r = x.r;
      switch (c.key) {
        case "bulletin": return `<td><b>${U.esc(x.bulletin)}</b></td>`;
        case "date": return `<td>${U.dmy(x.date)}</td>`;
        case "delivery": return `<td>${U.dm(r.a.from)}–${U.dmy(r.a.to)}</td>`;
        case "inPeriod": return `<td>${U.dm(r.from)}–${U.dmy(r.to)}${r.missing ? ` <span class="tag warn" title="немає цін РДН">−${r.missing} дн.</span>` : ""}</td>`;
        case "hours": return `<td>${U.fmt(x.hours)}</td>`;
        case "mw": return `<td>${U.fmt(x.mw, 1)}</td>`;
        case "vwap": case "rdn": return `<td>${U.fmt(x[c.key], 2)}</td>`;
        case "margin": return U.td(x.margin, 2);
        case "pmw": return `<td class="${U.cls(x.pmw)}"><b>${U.signed(x.pmw, 0)}</b></td>`;
        default: return U.td(x.profit, 0);
      }
    }, tsort, s => { tsort = s; table(R); });
    if (rows.length > 1) {
      $("pTable").querySelector("tbody").insertAdjacentHTML("beforeend",
        `<tr class="total"><td>Разом</td><td></td><td></td><td></td><td>${U.fmt(R.withData.reduce((s, r) => s + r.hours, 0))}</td><td></td>
        <td>${U.fmt(R.vwap, 2)}</td><td>${U.fmt(Hub.state.tariff ? R.rdnNet : R.rdnAvg, 2)}</td>${U.td(R.marginAvg, 2)}${U.td(R.marginSum * Hub.state.mw, 0)}${U.td(total.profit, 0)}</tr>`);
    }
  }

  function charts(days) {
    const lbl = days.map(x => days.length > 120 ? U.dmy(x.d) : U.dm(x.d));
    $("pDailySub").textContent = `Середня ціна РДН доби${Hub.state.tariff ? " (мінус тариф ОР)" : ""} і середньозважена ціна торгів, що постачаються цього дня`;
    U.chart("pDaily", lbl, [
      { label: "РДН", data: days.map(x => x.rdnNet), c: "--s2", fill: true },
      { label: "Ціна торгів", data: days.map(x => x.vwap), c: "--s1", step: true },
    ], { unit: "грн/МВт·год", titles: days.map(x => U.dmy(x.d)) });
    const up = U.css("--up"), down = U.css("--down");
    const pm = days.map(x => x.marginSum == null ? null : x.marginSum * Hub.state.mw);
    U.chart("pDailyProfit", lbl, [{ label: `Прибуток при ${U.mwText()}`, data: pm, type: "bar",
      colors: pm.map(v => v >= 0 ? up : down) }], { unit: "грн", zeroLine: true, digits: 0, titles: days.map(x => U.dmy(x.d)) });
    const prof = Array.from({ length: 24 }, (_, h) => U.mean(days.filter(x => x.net && x.vwap != null && x.net[h] != null).map(x => x.net[h] - x.vwap)));
    U.chart("pHourly", prof.map((_, h) => String(h + 1)), [{ label: "Маржа", data: prof, type: "bar",
      colors: prof.map(v => v >= 0 ? up : down) }], { unit: "грн/МВт·год", zeroLine: true, allTicks: true, titles: prof.map((_, h) => `Година ${h + 1}`) });
  }

  function decades(p0, p1) {
    const rows = calc.decadesIn(p0, p1).map(k => ({ k, R: calc.decade(k) }));
    $("pDecades").innerHTML = `<thead><tr><th>Декада</th><th>Бюлетені</th><th>Ціна торгів</th><th>Маржа</th><th>При ${U.mwText()}, грн</th><th>Результат</th></tr></thead><tbody>${
      rows.map(({ k, R }) => {
        const s = calc.statusTag(k);
        return `<tr><td>${U.decadeShort(k)} ${k.slice(0, 4)}</td><td class="wrap" style="text-align:left">${R.sold.map(r => U.esc(r.a.bulletin)).join(", ") || "—"}</td>
          <td>${U.fmt(R.vwap, 2)}</td>${U.td(R.marginAvg, 2)}${U.td(R.marginSum == null ? null : R.marginSum * Hub.state.mw, 0)}<td>${s}</td></tr>`;
      }).join("")}</tbody>`;
  }

  function heat(days) {
    const card = $("pHeatCard");
    if (days.length > HEAT_MAX_DAYS) {
      $("pHeatSub").textContent = `Оберіть декаду, місяць або період до ${HEAT_MAX_DAYS} діб, щоб побачити теплову карту`;
      $("pHeat").innerHTML = ""; $("pHeatMin").textContent = $("pHeatMax").textContent = "—";
      return;
    }
    card.hidden = false;
    const width = Math.max(24, ...days.map(x => x.net ? x.net.length : 0));
    const vals = days.flatMap(x => x.net && x.vwap != null ? x.net.map(v => v - x.vwap) : []);
    const lim = Math.max(1, ...vals.map(Math.abs));
    const up = U.css("--up"), down = U.css("--down");
    $("pHeatSub").textContent = "РДН години − середньозважена ціна торгів цієї доби, грн/МВт·год · години за київським часом";
    $("pHeatMin").textContent = U.fmt(-lim, 0); $("pHeatMax").textContent = "+" + U.fmt(lim, 0);
    const head = `<tr><th>Доба</th>${Array.from({ length: width }, (_, h) => `<th>${h + 1}</th>`).join("")}</tr>`;
    const body = days.map(x => `<tr><td>${U.dm(x.d)}</td>${Array.from({ length: width }, (_, h) => {
      if (!x.net || x.vwap == null || x.net[h] == null) return "<td></td>";
      const v = x.net[h] - x.vwap, a = Math.min(1, Math.abs(v) / lim);
      return `<td class="cell${a > .6 ? " strong" : ""}" style="background:${U.alpha(v >= 0 ? up : down, .12 + a * .68)}"
        title="${U.dmy(x.d)}, година ${h + 1}: ${U.signed(v, 2)}">${U.fmt(v, 0)}</td>`;
    }).join("")}</tr>`).join("");
    $("pHeat").innerHTML = `<thead>${head}</thead><tbody>${body}</tbody>`;
  }

  function render() {
    sync();
    const [p0, p1] = range(), R = calc.period(p0, p1), days = calc.daily(p0, p1);
    result(R, label([p0, p1])); tiles(R); table(R); charts(days); decades(p0, p1); heat(days);
  }

  Hub.goProfit = (from, to) => { Object.assign(st, { mode: "range", from, to }); Hub.show("profit"); };

  Hub.tab("profit", {
    init() {
      const years = [...new Set(calc.auctions().filter(a => a.sold).map(a => a.from.slice(0, 4)))].sort().reverse();
      U.fillSelect("pYear", years.map(y => [y, y]));
      U.fillSelect("pMonth", U.MONTHS.map((m, i) => [String(i + 1), m]));
      // за замовчуванням — остання декада, для якої вже відомі всі ціни РДН
      const last = calc.rdnLast();
      let key = calc.decadeKey(last);
      if (calc.decadeRange(key)[1] > last) key = calc.decadeKey(U.addDays(calc.decadeRange(key)[0], -1));
      const [y, m, k] = key.split("-");
      Object.assign(st, { year: y, month: +m, dec: +k });
      syncMode = U.segmented("pMode", [["decade", "Декада"], ["month", "Місяць"], ["year", "Рік"], ["range", "Період"]],
        v => v === st.mode, v => {
          if (v === "range") { const [a, b] = range(); st.from = a; st.to = b; }
          st.mode = v; render();
        });
      syncDec = U.segmented("pDec", [["1", "1 декада"], ["2", "2 декада"], ["3", "3 декада"]], v => +v === st.dec, v => { st.dec = +v; render(); });
      $("pYear").addEventListener("change", e => { st.year = e.target.value; render(); });
      $("pMonth").addEventListener("change", e => { st.month = +e.target.value; render(); });
      $("pFrom").addEventListener("change", e => { if (e.target.value) { st.from = e.target.value; render(); } });
      $("pTo").addEventListener("change", e => { if (e.target.value) { st.to = e.target.value; render(); } });
      $("pPrev").addEventListener("click", () => step(-1));
      $("pNext").addEventListener("click", () => step(1));
    },
    render,
  });
})();
