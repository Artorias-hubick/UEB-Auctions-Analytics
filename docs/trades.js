/* Спільна таблиця торгів (вкладки продавців і «Порівняння»): короткі назви колонок з підказками,
   колонка «Продавець» — клік розкриває бюлетень (усі лоти цього бюлетеня і розрахунок) рядком під рядком. */
(() => {
  "use strict";
  const Hub = window.Hub, { U, calc } = Hub;

  const COLS = [
    { key: "date", label: "Дата", title: "Дата торгів" },
    { key: "seller", label: "Продавець", title: "Продавець. Натисніть рядок, щоб розкрити бюлетень" },
    { key: "block", label: "Блок", title: "Години поставки (1–24) і тип днів: всі / робочі (пн–пт) / неробочі (сб–нд)",
      sortVal: r => r.a.h0 * 100 + r.a.h1 },
    { key: "from", label: "Поставка", title: "Період поставки з – по" },
    { key: "days", label: "Дн.", title: "Днів поставки (лише дні типу блоку; у «Порівнянні» — у межах періоду)" },
    { key: "lotsSold", label: 'Лоти<small class="sub-h">заявлені / акцептовані</small>', title: "Лоти: заявлені / акцептовані" },
    { key: "volSold", label: 'МВт·год<small class="sub-h">заявлений / акцептований</small>', title: "Обсяг: заявлений / акцептований, МВт·год" },
    { key: "pct", label: "%", title: "Частка проданого обсягу" },
    { key: "minPrice", label: "Старт", title: "Стартова ціна (у таблиці — Min_price), грн/МВт·год" },
    { key: "maxPrice", label: "Макс.", title: "Максимальна ціна, грн/МВт·год" },
    { key: "vwap", label: "Середньозважена ціна", title: "Середньозважена ціна торгів (VWAP), грн/МВт·год" },
    { key: "rdn", label: "РДН", title: "" },
    { key: "margin", label: "Маржа", title: "РДН − ціна торгів, грн/МВт·год (середнє по годинах блоку)" },
    { key: "pmw", label: "", title: "" },
  ];

  const sellerCell = r => {
    const s = Hub.seller(r.a.seller);
    return `<td class="seller" title="${U.esc(r.a.bulletin ? "Бюлетень " + r.a.bulletin : "Угода № " + r.a.no)}">
      <span class="ms chev">${r.open ? "expand_less" : "expand_more"}</span><i class="sw" style="background:var(${U.sellerColor(s.id)})"></i>${U.esc(s.short)}</td>`;
  };

  function cell(r, c) {
    const v = r[c.key], a = r.a;
    switch (c.key) {
      case "date": return `<td>${a.date ? U.dmy(a.date) : "—"}</td>`;
      case "seller": return sellerCell(r);
      case "block": return `<td class="blk">${a.full ? '<span class="muted">1–24, всі</span>' : `${a.win} <span class="muted">${calc.DAY_WORD[a.day]}</span>`}</td>`;
      case "from": return `<td>${U.dm(a.from)}–${U.dmy(a.to)}</td>`;
      case "lotsSold": return `<td>${a.lotsSold == null && a.lotsOff == null ? "—" : `${U.fmt(a.lotsOff)} <span class="muted">/</span> ${U.fmt(a.lotsSold)}`}</td>`;
      case "volSold": return `<td>${a.volSet ? U.fmt(a.volSet) : "—"} <span class="muted">/</span> ${U.fmt(a.volSold)}</td>`;
      case "pct": return `<td>${v == null ? "—" : U.fmt(v, 0) + "%"}</td>`;
      case "minPrice": case "maxPrice": case "vwap": return `<td>${v ? U.fmt(v, 2) : "—"}</td>`;
      case "rdn": return `<td title="${r.missing ? `немає цін РДН за ${r.missing} дн.` : ""}">${U.fmt(v, 2)}${r.missing ? " ⚠" : ""}</td>`;
      case "margin": return a.sold ? U.td(v, 2) : `<td>${U.fmt(0, 2)}</td>`; // нічого не акцептовано → 0
      case "pmw": return a.sold ? `<td class="${U.cls(v)}"><b>${U.signed(v, 0)}</b></td>` : "<td><b>0</b></td>";
      default: return `<td>${v ? U.fmt(v, 0) : "—"}</td>`;
    }
  }

  /** Рядок таблиці для торгів a (результат за поставку або за перетин з range). */
  function row(a, range, open) {
    const r = range ? calc.auction(a, range[0], range[1]) : calc.auction(a, a.from, a.to);
    return { a, r, open: open.has(a.id), date: a.date, seller: Hub.seller(a.seller).short, block: a.block, from: a.from,
      days: r.days, lotsSold: a.lotsSold, volSold: a.volSold, pct: a.volSet ? a.volSold / a.volSet * 100 : null,
      minPrice: a.minPrice, maxPrice: a.maxPrice, vwap: a.vwap, rdn: r.rdnNet, margin: a.sold ? r.marginAvg : 0,
      pmw: !a.sold ? 0 : r.marginSum == null ? null : r.marginSum * Hub.state.mw, missing: r.missing };
  }

  const kv = (k, v) => `<div><div class="k">${k}</div><div class="v">${v}</div></div>`;

  /** Розкриття: бюлетень (усі лоти цього бюлетеня) і розрахунок цих торгів. */
  function detail(x, n) {
    if (!x.open) return "";
    const a = x.a, r = x.r, s = Hub.seller(a.seller);
    const lots = a.bulletin ? calc.auctions().filter(b => b.seller === a.seller && b.bulletin === a.bulletin) : [a];
    const lotRows = lots.map(b => {
      const br = calc.auction(b, b.from, b.to);
      return `<tr class="${b.id === a.id ? "cur" : ""}"><td>${b.full ? "1–24, всі" : b.block}</td><td>${U.dmy(b.from)} – ${U.dmy(b.to)}</td>
        <td>${b.lotsSold == null && b.lotsOff == null ? "—" : `${U.fmt(b.lotsOff)} / ${U.fmt(b.lotsSold)}`}</td>
        <td>${b.volSet ? U.fmt(b.volSet) : "—"} / ${U.fmt(b.volSold)}</td><td>${b.minPrice ? U.fmt(b.minPrice, 2) : "—"}</td>
        <td>${b.maxPrice ? U.fmt(b.maxPrice, 2) : "—"}</td><td>${b.vwap ? U.fmt(b.vwap, 2) : "—"}</td>
        ${b.sold ? U.td(br.marginAvg, 2) : `<td>${U.fmt(0, 2)}</td>`}${b.sold ? U.td(br.marginSum == null ? null : br.marginSum * Hub.state.mw, 0) : "<td>0</td>"}</tr>`;
    }).join("");
    const ref = a.refProfit != null ? kv("За таблицею ГарПок", `<span class="${U.cls(a.refProfit)}">${U.signed(a.refProfit, 0)}</span>
      <small>грн · ${U.fmt(a.refRent, 2)}%</small>`) : "";
    return `<tr class="sub"><td colspan="${n}"><div class="bulletin">
      <div class="b-head"><i class="sw" style="background:var(${U.sellerColor(s.id)})"></i><b>${U.esc(s.name)}</b>
        <span class="tag">${a.bulletin ? "Бюлетень " + U.esc(a.bulletin) : "Угода № " + U.esc(a.no)}</span>
        ${a.date ? `<span class="muted">торги ${U.dmy(a.date)}</span>` : ""}
        <span class="spacer"></span>
        <button class="btn btn-sm" type="button" data-go="${a.id}"><span class="ms">monitoring</span>Погодинно</button></div>
      <div class="kv">
        ${kv("Блок", a.full ? "1–24, всі дні" : `${a.win} <small>${calc.DAY_WORD[a.day]} дні</small>`)}
        ${kv("Днів / годин", `${U.fmt(r.days)} <small>/ ${U.fmt(r.hours)} год з РДН</small>`)}
        ${kv("Потужність", `${U.fmt(a.mw, 2)} <small>МВт${a.mwFix ? " (з таблиці)" : ""}</small>`)}
        ${kv("РДН у годинах блоку", `${U.fmt(r.rdnAvg, 2)} <small>→ ${U.fmt(r.rdnNet, 2)}</small>`)}
        ${kv("Маржа", `<span class="${U.cls(r.marginAvg)}">${U.signed(r.marginAvg, 2)}</span> <small>грн/МВт·год</small>`)}
        ${kv("Прибуток (весь обсяг)", `<span class="${U.cls(r.profit)}">${U.signed(r.profit, 0)}</span> <small>грн</small>`)}
        ${kv(`За ${U.mwText()}`, `<span class="${U.cls(x.pmw)}">${U.signed(x.pmw, 0)}</span> <small>грн</small>`)}
        ${ref}
      </div>
      ${lots.length ? `<div class="tablewrap"><table class="mini"><thead><tr><th>Блок</th><th>Поставка</th><th title="Лоти: заявлені / акцептовані">Лоти <small>заявл. / акцепт.</small></th>
        <th title="Обсяг: заявлений / акцептований">МВт·год <small>заявл. / акцепт.</small></th><th>Старт</th><th>Макс.</th><th>Середньозважена ціна</th><th>Маржа</th>
        <th>За ${U.mwText()}</th></tr></thead><tbody>${lotRows}</tbody></table></div>` : ""}
      <div class="note">РДН: ${U.damText()}. Ціна торгів протягується лише на години блоку в дні відповідного типу.</div>
    </div></td></tr>`;
  }

  /** Малює таблицю торгів. st = {sort, open: Set}; opts = {range?, noBlock?, noSeller?}; порожні «Дата» й «Лоти» ховаються. */
  function render(tableId, list, st, opts = {}) {
    const rows = list.map(a => row(a, opts.range, st.open));
    const hide = new Set([...(opts.noBlock ? ["block"] : []), ...(opts.noSeller ? ["seller"] : []),
      ...(list.every(x => !x.date) ? ["date"] : []), ...(list.every(x => x.lotsOff == null && x.lotsSold == null) ? ["lotsSold"] : [])]);
    const cols = COLS.filter(c => !hide.has(c.key)).map(c =>
      c.key === "pmw" ? { ...c, label: `За ${U.mwText()}`, title: `Прибуток за ${U.mwText()} щогодини блоку: Σ (РДН − ціна) × МВт, грн` }
        : c.key === "rdn" ? { ...c, title: `Середня ціна РДН у годинах блоку: ${U.damText()}, грн/МВт·год` } : c);
    const t = U.$(tableId);
    U.sortTable(tableId, cols, rows, cell, st.sort, s => { st.sort = s; render(tableId, list, st, opts); },
      x => `class="click${x.open ? " open" : ""}" data-id="${x.a.id}"`, detail);
    if (!t.dataset.bound) {
      t.dataset.bound = "1";
      t.addEventListener("click", e => {
        const go = e.target.closest("[data-go]");
        if (go) { const a = calc.auctions()[+go.dataset.go]; Hub.goProfit(a.from, a.to, a.seller); return; }
        const tr = e.target.closest("tr.click");
        if (!tr) return;
        const id = +tr.dataset.id;
        if (t._st.open.has(id)) t._st.open.delete(id); else t._st.open.add(id);
        t._redraw();
      });
    }
    t._st = st; t._redraw = () => render(tableId, list, st, opts);
    return rows;
  }

  Hub.trades = { render, row };
})();
