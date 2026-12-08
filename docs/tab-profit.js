/* Вкладка «Прибутковість»: обраний період (декада / місяць / рік / довільний) → усі торги з поставкою
   в ньому, середньозважена ціна проти погодинної РДН, прибуток/збиток, розбивка по днях, годинах і декадах. */
(() => {
  "use strict";
  const Hub = window.Hub, { U, calc } = Hub, $ = U.$;
  const HEAT_MAX_DAYS = 62;
  const st = { mode: "decade", year: null, month: 1, dec: 1, from: null, to: null, seller: "" };
  const pst = { sort: { key: "from", dir: "asc" }, open: new Set() };
  const filt = () => st.seller ? { seller: st.seller } : null;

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
    sync(); Hub.render();
  }

  let syncMode, syncDec, syncSeller;
  function sync() {
    syncMode(); syncDec(); syncSeller();
    const years = [...$("pYear").options].map(o => o.value);
    if (!years.includes(st.year)) U.fillSelect("pYear", [...new Set([...years, st.year])].sort().reverse().map(y => [y, y]));
    $("pYear").value = st.year; $("pMonth").value = String(st.month);
    const [a, b] = range(); $("pFrom").value = st.from || a; $("pTo").value = st.to || b;
    $("pYearF").hidden = st.mode === "range"; $("pMonthF").hidden = !["decade", "month"].includes(st.mode);
    $("pDecF").hidden = st.mode !== "decade"; $("pRangeF").hidden = st.mode !== "range";
    if (!["profit", "compare"].includes(Hub.panel())) ["pYearF", "pMonthF", "pDecF", "pRangeF"].forEach(id => { $(id).hidden = true; });
  }

  function result(R, lbl) {
    const box = $("pResult"), P = calc.atMw(R), loss = P != null && P < 0, hrs = calc.hours(R);
    box.className = "result" + (loss ? " loss" : "");
    const note = R.daysData < R.daysTotal ? ` · ціни РДН відомі за ${R.daysData} з ${R.daysTotal} дн.` : "";
    box.innerHTML = R.withData.length ? `
      <div class="meta"><span class="hl">${U.esc(lbl)}</span><span>${U.dmy(R.p0)} – ${U.dmy(R.p1)}${note}</span></div>
      <div class="big">${U.signed(P, 0)} грн</div>
      <div class="meta"><span class="hl" title="Кожні торги по N МВт щогодини: Σ (N × РДН − N × середньозважена ціна)">${loss ? "Збиток" : "Прибуток"} при ${U.mwText()} щогодини</span>
        <span>${R.withData.length} торгів · ${U.fmt(hrs)} год</span><span>обсяг ${U.fmt(hrs * Hub.state.mw, 1)} МВт·год</span>
        <span>маржа ${U.signed(hrs ? R.marginSum / hrs : null, 2)} грн/МВт·год</span>
        <span>${U.damText()}</span>${st.seller ? `<span>${U.esc(Hub.seller(st.seller).name)}</span>` : "<span>усі продавці</span>"}</div>` :
      `<div class="meta"><span class="hl">${U.esc(lbl)}</span><span>${U.dmy(R.p0)} – ${U.dmy(R.p1)}</span></div>
       <div class="big" style="color:var(--muted)">Немає даних</div>
       <div class="meta"><span>${R.sold.length ? "Ціни РДН за цей період ще не опубліковані" : "У цьому періоді немає торгів з продажем"}</span></div>`;
  }

  function tiles(R) {
    const plus = R.withData.filter(r => r.marginSum > 0).length;
    const t = (k, v, small, d, c) =>
      `<div class="tile" style="--c:var(${c})"><div class="k">${k}</div><div class="v">${v}<small>${small}</small></div><div class="d">${d}</div></div>`;
    $("pTiles").innerHTML = [
      t("Середньозважена ціна торгів", U.fmt(R.vwap, 2), "грн/МВт·год", "зважено за обсягом у періоді", "--cyan"),
      t("РДН у годинах торгів", U.fmt(R.rdnTraded, 2), "грн/МВт·год",
        `${U.damText()} · середня за всі години ${U.fmt(R.rdnNet, 2)}`, "--s2"),
      t("Маржа", `<span class="${U.cls(R.marginAvg)}">${U.signed(R.marginAvg, 2)}</span>`, "грн/МВт·год", "РДН − ціна торгів, зважено за обсягом", R.marginAvg >= 0 ? "--up" : "--down"),
      t("Прибуткових торгів", `${plus}<small>з ${R.withData.length}</small>`, "", R.rows.length > R.sold.length ?
        `ще ${R.rows.length - R.sold.length} торгів без продажу` : "усі торги періоду з продажем", "--mint"),
    ].join("");
  }

  function table(R) {
    Hub.trades.render("pTable", R.sold.map(r => r.a), pst, { range: [R.p0, R.p1] });
  }

  function charts(days) {
    const lbl = days.map(x => days.length > 120 ? U.dmy(x.d) : U.dm(x.d));
    $("pDailySub").textContent = `Середня ціна РДН доби (${U.damText()}) і зважена ціна торгів, що постачаються цього дня`;
    U.chart("pDaily", lbl, [
      { label: "РДН", data: days.map(x => x.rdnNet), c: "--s2", fill: true },
      { label: "Ціна торгів", data: days.map(x => x.vwap), c: "--s1", step: true },
    ], { unit: "грн/МВт·год", titles: days.map(x => U.dmy(x.d)), labels: days.length <= 31 });
    const up = U.css("--up"), down = U.css("--down");
    const pm = days.map(x => x.marginSum == null ? null : x.marginSum * Hub.state.mw);
    U.chart("pDailyProfit", lbl, [{ label: `Прибуток при ${U.mwText()}`, data: pm, type: "bar",
      colors: pm.map(v => v >= 0 ? up : down) }], { unit: "грн", zeroLine: true, digits: 0, titles: days.map(x => U.dmy(x.d)), labels: true });
    const prof = Array.from({ length: 24 }, (_, h) => {
      const n = days.reduce((s, x) => s + (x.hm[h] != null ? x.hc[h] : 0), 0);
      return n ? days.reduce((s, x) => s + (x.hm[h] != null ? x.hm[h] * x.hc[h] : 0), 0) / n : null;
    });
    U.chart("pHourly", prof.map((_, h) => String(h + 1)), [{ label: "Маржа", data: prof, type: "bar",
      colors: prof.map(v => v >= 0 ? up : down) }], { unit: "грн/МВт·год", zeroLine: true, allTicks: true, titles: prof.map((_, h) => `Година ${h + 1}`), labels: true, labelFmt: v => U.fmt(v, 0) });
  }

  function decades(p0, p1) {
    const rows = calc.decadesIn(p0, p1).map(k => ({ k, R: calc.decade(k, filt()) }));
    $("pDecades").innerHTML = `<thead><tr><th>Декада</th><th>Бюлетені</th><th>Ціна торгів</th><th>Маржа</th><th>При ${U.mwText()}, грн</th><th>Результат</th></tr></thead><tbody>${
      rows.map(({ k, R }) => {
        const s = calc.tag(R);
        return `<tr><td>${U.decadeShort(k)} ${k.slice(0, 4)}</td><td class="wrap" style="text-align:left">${[...new Set(R.sold.map(r => r.a.bulletin || "№ " + r.a.no))].slice(0, 10).map(U.esc).join(", ") || "—"}</td>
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
    const vals = days.flatMap(x => x.hm.filter(v => v != null));
    const lim = Math.max(1, ...vals.map(Math.abs));
    const up = U.css("--up"), down = U.css("--down");
    $("pHeatSub").textContent = "РДН години − ціна торгів, що покривають цю годину (середнє), грн/МВт·год · години за київським часом";
    $("pHeatMin").textContent = U.fmt(-lim, 0); $("pHeatMax").textContent = "+" + U.fmt(lim, 0);
    const head = `<tr><th>Доба</th>${Array.from({ length: width }, (_, h) => `<th>${h + 1}</th>`).join("")}</tr>`;
    const body = days.map(x => `<tr><td>${U.dm(x.d)}</td>${Array.from({ length: width }, (_, h) => {
      if (x.hm[h] == null) return "<td></td>";
      const v = x.hm[h], a = Math.min(1, Math.abs(v) / lim);
      return `<td class="cell${a > .6 ? " strong" : ""}" style="background:${U.alpha(v >= 0 ? up : down, .12 + a * .68)}"
        title="${U.dmy(x.d)}, година ${h + 1}: ${U.signed(v, 2)}">${U.fmt(v, 0)}</td>`;
    }).join("")}</tr>`).join("");
    $("pHeat").innerHTML = `<thead>${head}</thead><tbody>${body}</tbody>`;
  }

  function render() {
    sync();
    const [p0, p1] = range(), R = calc.period(p0, p1, filt()), days = calc.daily(p0, p1, filt());
    result(R, label([p0, p1])); tiles(R); table(R); charts(days); decades(p0, p1); heat(days);
  }

  Hub.goProfit = (from, to, seller) => {
    Object.assign(st, { mode: "range", from, to, seller: seller || st.seller }); Hub.show("profit");
  };
  /** Спільний вибір періоду для «Прибутковості» і «Порівняння». */
  Hub.period = { range, label: () => label(range()), sync: () => sync() };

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
          st.mode = v; Hub.render();
        });
      syncDec = U.segmented("pDec", [["1", "1 декада"], ["2", "2 декада"], ["3", "3 декада"]], v => +v === st.dec, v => { st.dec = +v; Hub.render(); });
      syncSeller = U.segmented("pSeller", [["", "Усі"], ...Hub.D.sellers.map(s => [s.id, s.short])], v => v === st.seller,
        v => { st.seller = v; Hub.render(); });
      $("pYear").addEventListener("change", e => { st.year = e.target.value; Hub.render(); });
      $("pMonth").addEventListener("change", e => { st.month = +e.target.value; Hub.render(); });
      $("pFrom").addEventListener("change", e => { if (e.target.value) { st.from = e.target.value; Hub.render(); } });
      $("pTo").addEventListener("change", e => { if (e.target.value) { st.to = e.target.value; Hub.render(); } });
      $("pPrev").addEventListener("click", () => step(-1));
      $("pNext").addEventListener("click", () => step(1));
    },
    render,
  });
})();
