/* Вкладки «Учасники» і «Рейтинг учасників»: учасники по декадах (репозиторій UEB-Participants-Analytics),
   крок декада / місяць / рік, нові / додались / вибули, бюлетені періоду і рейтинг за коефіцієнтом прибутковості.

   Коефіцієнт прибутковості = (прибуткові + K × p̄) / (участі з відомим результатом + K), K = 5,
   p̄ — частка прибуткових серед усіх декад з відомим результатом. Це частка прибуткових участей,
   «підтягнута» до середньої, поки участей мало: 10 з 10 → вище, ніж 20 з 30, а 1 з 1 не обганяє 10 з 10. */
(() => {
  "use strict";
  const Hub = window.Hub, { U, calc } = Hub, $ = U.$;
  const PRIOR_WEIGHT = 5;
  const STEP_WORDS = {
    decade: { unit: "Декада", prev: "попередній декаді", this: "цій декаді", chart: "по декадах", delta: "до попередньої декади" },
    month: { unit: "Місяць", prev: "попередньому місяці", this: "цьому місяці", chart: "по місяцях", delta: "до попереднього місяця" },
    year: { unit: "Рік", prev: "попередньому році", this: "цьому році", chart: "по роках", delta: "до попереднього року" },
  };
  const st = { step: "decade", idx: 0, q: "", msort: { key: "coef", dir: "desc" }, rsort: { key: "rank", dir: "asc" } };
  let M = null;      // { decades, people }
  let units = [];    // періоди поточного кроку
  let syncStep = () => {};

  // ---------- модель
  function model() {
    const decades = Hub.P.decades.map(d => ({ ...d, set: new Set(d.names.map(U.normName)) }));
    const people = new Map();
    decades.forEach((d, i) => d.names.forEach(n => {
      const k = U.normName(n);
      if (!people.has(k)) people.set(k, { key: k, name: n, idx: [] });
      const p = people.get(k); p.name = n; p.idx.push(i);
    }));
    return { decades, people };
  }
  const person = n => M.people.get(U.normName(n));
  const statusOf = i => calc.decadeStatus(M.decades[i].key);

  function unitRange(step, key) {
    if (step === "decade") return calc.decadeRange(key);
    if (step === "month") return [`${key}-01`, calc.decadeRange(`${key}-3`)[1]];
    return [`${key}-01-01`, `${key}-12-31`];
  }
  function unitLabel(step, key, withDates) {
    if (step === "decade") {
      const [a, b] = calc.decadeRange(key);
      return U.decadeLabel(key) + (withDates ? ` (${U.dm(a)}–${U.dm(b)})` : "");
    }
    return step === "month" ? U.monthLabel(key) : `${key} рік`;
  }
  const unitShort = (step, key) => step === "decade" ? U.decadeShort(key) : step === "month" ? U.MONTHS[+key.slice(5, 7) - 1] : key;

  /** Періоди кроку (декади, місяці або роки) з об'єднаним списком учасників і новими. */
  function buildUnits(step) {
    const map = new Map();
    M.decades.forEach((d, i) => {
      const key = step === "decade" ? d.key : step === "month" ? d.key.slice(0, 7) : d.key.slice(0, 4);
      if (!map.has(key)) map.set(key, { key, idx: [], names: [], set: new Set(), sheets: [] });
      const u = map.get(key); u.idx.push(i); u.sheets.push(d.sheet);
      d.names.forEach(n => { const k = U.normName(n); if (!u.set.has(k)) { u.set.add(k); u.names.push(n); } });
    });
    const list = [...map.values()];
    const firstUnit = new Map();
    list.forEach((u, i) => u.set.forEach(k => { if (!firstUnit.has(k)) firstUnit.set(k, i); }));
    return list.map((u, i) => ({ ...u, range: unitRange(step, u.key),
      fresh: i === 0 ? [] : u.names.filter(n => firstUnit.get(U.normName(n)) === i) }));
  }

  // ---------- коефіцієнт
  function baseRate() {
    const s = M.decades.map((_, i) => statusOf(i)).filter(x => x !== "n");
    return s.length ? s.filter(x => x === "p").length / s.length : .5;
  }
  /** Статистика учасника за всі декади (з урахуванням поточного режиму тарифу ОР). */
  function stats(p, base) {
    const s = p.idx.map(statusOf);
    const profitable = s.filter(x => x === "p").length, loss = s.filter(x => x === "l").length, known = profitable + loss;
    const margins = p.idx.map(i => calc.decade(M.decades[i].key).marginAvg).filter(v => v != null);
    return { ...p, total: p.idx.length, profitable, loss, known,
      share: known ? profitable / known * 100 : null,
      coef: (profitable + PRIOR_WEIGHT * base) / (known + PRIOR_WEIGHT),
      first: p.idx[0], last: p.idx[p.idx.length - 1], avgMargin: U.mean(margins) };
  }
  const byCoef = (a, b) => b.coef - a.coef || b.profitable - a.profitable || a.loss - b.loss || a.name.localeCompare(b.name, "uk");
  const coefCell = p => `<td title="${p.profitable} прибуткових із ${p.known} участей з відомим результатом"><b>${U.fmt(p.coef, 3)}</b></td>`;
  const shareCell = p => `<td>${p.share == null ? "—" : U.fmt(p.share, 0) + "%"}</td>`;

  function strip(p) {
    const on = new Set(p.idx);
    return `<span class="strip">${M.decades.map((d, i) => `<i class="${on.has(i) ? statusOf(i) : ""}"
      title="${U.decadeLabel(d.key)}: ${on.has(i) ? "брав участь" : "не брав"}"></i>`).join("")}</span>`;
  }
  const list = (id, names, extra = () => "") => {
    $(id).innerHTML = names.length ? names.map(n => `<li><span>${U.esc(n)}</span>${extra(n)}</li>`).join("") :
      '<li class="none">Немає</li>';
  };
  const missing = id => {
    $(id).hidden = false;
    $(id).innerHTML = "Дані учасників не завантажено. Перевірте, що опубліковано репозиторій " +
      '<b>UEB-Participants-Analytics</b> (файл docs/participants-data.js).';
  };
  const filterQ = arr => { const q = U.normName(st.q); return q ? arr.filter(p => p.key.includes(q)) : arr; };
  const tile = (k, v, d, c) => `<div class="tile" style="--c:var(${c})"><div class="k">${k}</div><div class="v">${v}</div><div class="d">${d}</div></div>`;

  // ---------- «Учасники»
  function renderResult(u, R) {
    const [a, b] = u.range, box = $("mResult");
    const P = calc.atMw(R);
    box.className = "result" + (P != null && P < 0 ? " loss" : "");
    const sheetP = st.step === "decade" && Hub.P.sheetProfit ? Hub.P.sheetProfit[u.key] : null;
    const bulletins = R.rows.map(r => `<span class="tag ${r.a.sold ? "" : "warn"}" title="Торги ${U.dmy(r.a.date)}, поставка ${U.dmy(r.a.from)}–${U.dmy(r.a.to)}">
      ${U.esc(r.a.bulletin)} · ${r.a.sold ? U.fmt(r.a.vwap, 2) + " грн" : "без продажу"}</span>`).join("");
    box.innerHTML = `<div class="meta"><span class="hl">${unitLabel(st.step, u.key)}</span>
        <span>${U.dmy(a)} – ${U.dmy(b)} · ${u.sheets.length > 3 ? `листів декад: ${u.sheets.length}` : `${u.sheets.length === 1 ? "лист" : "листи"} «${u.sheets.map(U.esc).join("», «")}»`}</span></div>
      <div class="big">${P == null ? '<span style="color:var(--muted)">немає даних</span>' : U.signed(P, 0) + " грн"}</div>
      <div class="meta"><span>${calc.tag(R)}</span><span class="hl">при ${U.mwText()} щогодини</span>
        <span>ціна торгів ${U.fmt(R.vwap, 2)}</span><span>РДН ${U.fmt(R.rdnTraded, 2)}</span>
        <span>маржа ${U.signed(calc.hours(R) ? R.marginSum / calc.hours(R) : null, 2)} грн/МВт·год</span>
        ${sheetP != null ? `<span title="Рядок прибутку з листа «Аркуш1»">у таблиці учасників: ${U.signed(sheetP, 0)}</span>` : ""}</div>
      <div class="tags">${bulletins || '<span class="tag">бюлетенів з поставкою в цьому періоді немає</span>'}</div>`;
  }

  function renderMembers() {
    if (!M) { missing("mMissing"); return; }
    syncStep();
    const W = STEP_WORDS[st.step], i = st.idx, u = units[i], prev = i > 0 ? units[i - 1] : null;
    $("mUnitLbl").textContent = W.unit;
    $("mDecade").value = String(i);
    const R = calc.period(...u.range, calc.ATOM), base = baseRate();
    const added = prev ? u.names.filter(n => !prev.set.has(U.normName(n))) : [];
    const left = prev ? prev.names.filter(n => !u.set.has(U.normName(n))) : [];
    renderResult(u, R);

    const delta = prev ? u.names.length - prev.names.length : null;
    $("mTiles").innerHTML = [
      tile("Учасників", U.fmt(u.names.length), prev ? `${delta > 0 ? "+" : ""}${delta} ${W.delta}` : "перший період у даних", "--cyan"),
      tile("Нові", U.fmt(u.fresh.length), i === 0 ? "перший період — порівнювати нема з чим" : "уперше в торгах цього року", "--s4"),
      tile("Додались", U.fmt(added.length), `не брали участь у ${W.prev}`, "--up"),
      tile("Вибули", U.fmt(left.length), `брали участь у ${W.prev}`, "--down"),
    ].join("");

    const cnt = n => `<span class="muted">${person(n).idx.length} уч.</span>`;
    list("mNew", u.fresh, cnt); list("mAdded", added, cnt); list("mLeft", left, cnt);
    $("mNewSub").textContent = `Уперше з'явились у ${W.this} (раніше в жодній декаді)`;
    $("mAddedSub").textContent = `Не брали участь у ${W.prev}`;
    $("mLeftSub").textContent = `Брали участь у ${W.prev}, а в ${W.this} — ні`;

    const freshSet = new Set(u.fresh.map(U.normName)), addedSet = new Set(added.map(U.normName));
    const inUnit = new Set(u.idx);
    const rows = filterQ(u.names.map(n => {
      const p = stats(person(n), base);
      return { ...p, inUnit: p.idx.filter(x => inUnit.has(x)).length };
    }));
    $("mListSub").textContent = `${rows.length} з ${u.names.length} · згори — найвищий коефіцієнт прибутковості (за всі декади ${M.decades[0].key.slice(0, 4)} року)`;
    const cols = [
      { key: "name", label: "Учасник" }, { key: "tag", label: "Статус", sortable: false },
      ...(st.step === "decade" ? [] : [{ key: "inUnit", label: `Декад у періоді (з ${u.idx.length})` }]),
      { key: "coef", label: "Коефіцієнт" }, { key: "share", label: "% прибуткових" },
      { key: "profitable", label: "Прибуткових" }, { key: "total", label: "Участей за рік" },
      { key: "strip", label: "Декади", sortable: false },
    ];
    U.sortTable("mTable", cols, rows, (p, c) => {
      if (c.key === "name") return `<td class="name">${U.esc(p.name)}</td>`;
      if (c.key === "tag") return `<td>${freshSet.has(p.key) ? '<span class="tag new">новий</span>' : addedSet.has(p.key) ? '<span class="tag up">додався</span>' : '<span class="tag">постійний</span>'}</td>`;
      if (c.key === "strip") return `<td>${strip(p)}</td>`;
      if (c.key === "coef") return coefCell(p);
      if (c.key === "share") return shareCell(p);
      return `<td>${U.fmt(p[c.key])}</td>`;
    }, st.msort, s => { st.msort = s; renderMembers(); });

    const up = U.css("--up"), down = U.css("--down"), muted = U.css("--muted");
    const ust = units.map(x => calc.status(calc.period(...x.range, calc.ATOM)));
    $("mChartTitle").textContent = `Кількість учасників ${W.chart}`;
    U.chart("mChart", units.map(x => unitShort(st.step, x.key)), [
      { label: "Учасників", data: units.map(x => x.names.length), type: "bar",
        colors: units.map((_, j) => U.alpha({ p: up, l: down, n: muted }[ust[j]], j === i ? 1 : .55)) },
      { label: "Нових", data: units.map((x, j) => j === 0 ? null : x.fresh.length), c: "--s4", points: 3 },
    ], { unit: "учасників", digits: 0, labels: true, labelFmt: v => U.fmt(v, 0), titles: units.map(x => unitLabel(st.step, x.key, true)),
      onClick: j => { st.idx = j; renderMembers(); } });

    const warns = Hub.P.warnings || [];
    $("mWarn").hidden = !warns.length;
    $("mWarn").innerHTML = `<b>Перевірка таблиці учасників</b><ul>${warns.map(w => `<li>${U.esc(w)}</li>`).join("")}</ul>`;
  }

  // ---------- «Рейтинг»
  function renderRating() {
    if (!M) { missing("rMissing"); return; }
    const base = baseRate();
    const all = [...M.people.values()].map(p => stats(p, base)).sort(byCoef).map((p, i) => ({ ...p, rank: i + 1 }));
    const statuses = M.decades.map((_, i) => statusOf(i));
    const nP = statuses.filter(s => s === "p").length, nL = statuses.filter(s => s === "l").length;
    $("rTiles").innerHTML = [
      tile("Учасників за рік", U.fmt(all.length), `${M.decades.length} декад у таблиці`, "--cyan"),
      tile("Прибуткових декад", `${nP}<small> з ${nP + nL}</small>`, `збиткових ${nL}, без повних даних ${M.decades.length - nP - nL}`, "--up"),
      tile("Найвищий коефіцієнт", `<span style="font-size:15px">${U.esc(all[0].name)}</span>`,
        `${U.fmt(all[0].coef, 3)} · ${all[0].profitable} прибуткових із ${all[0].known}`, "--s4"),
      tile("Середня частка прибуткових", `${U.fmt(base * 100, 0)}%`, `p̄ у формулі коефіцієнта, K = ${PRIOR_WEIGHT}`, "--teal"),
    ].join("");

    const top = all.slice(0, 15);
    U.chart("rChart", top.map(p => p.name.replace(/,\s*(ТОВ|ПАТ|ПрАТ|ПП|АТ|ТзОВ)$/i, "")), [
      { label: "У прибуткових", data: top.map(p => p.profitable), type: "bar", c: "--up" },
      { label: "У збиткових", data: top.map(p => p.loss), type: "bar", c: "--down" },
    ], { horizontal: true, allTicks: true, digits: 0, unit: "декад", labels: true, labelFmt: v => v ? U.fmt(v, 0) : "",
      titles: top.map(p => `${p.name} · коефіцієнт ${U.fmt(p.coef, 3)}`) });

    U.sortTable("rTable", [
      { key: "rank", label: "#" }, { key: "name", label: "Учасник" },
      { key: "coef", label: "Коефіцієнт" }, { key: "share", label: "% прибуткових" },
      { key: "profitable", label: "У прибуткових" }, { key: "loss", label: "У збиткових" },
      { key: "total", label: "Усього участей" }, { key: "avgMargin", label: "Сер. маржа декад участі" },
      { key: "first", label: "Перша участь" }, { key: "last", label: "Остання" },
      { key: "strip", label: "Декади", sortable: false },
    ], filterQ(all), (p, c) => {
      switch (c.key) {
        case "name": return `<td class="name">${U.esc(p.name)}</td>`;
        case "coef": return coefCell(p);
        case "share": return shareCell(p);
        case "profitable": return `<td class="up"><b>${p.profitable}</b></td>`;
        case "loss": return `<td class="down">${p.loss}</td>`;
        case "avgMargin": return U.td(p.avgMargin, 2);
        case "first": case "last": return `<td>${U.decadeShort(M.decades[p[c.key]].key)}</td>`;
        case "strip": return `<td>${strip(p)}</td>`;
        default: return `<td>${U.fmt(p[c.key])}</td>`;
      }
    }, st.rsort, s => { st.rsort = s; renderRating(); });
  }

  // ---------- ініціалізація
  function setStep(step) {
    const cur = units[st.idx];
    const anchor = cur ? cur.idx[cur.idx.length - 1] : M.decades.length - 1; // остання декада поточного періоду
    st.step = step; units = buildUnits(step);
    st.idx = Math.max(0, units.findIndex(x => x.idx.includes(anchor)));
    U.fillSelect("mDecade", units.map((x, j) => [String(j), unitLabel(step, x.key, true)]), String(st.idx));
  }
  function initShared() {
    if (initShared.done) return; initShared.done = true;
    M = Hub.P && Hub.P.decades && Hub.P.decades.length ? model() : null;
    $("mSearch").addEventListener("input", e => { st.q = e.target.value; Hub.render(); });
    if (!M) return;
    setStep("decade");
    syncStep = U.segmented("mStep", [["decade", "Декада"], ["month", "Місяць"], ["year", "Рік"]],
      v => v === st.step, v => { setStep(v); renderMembers(); });
    $("mDecade").addEventListener("change", e => { st.idx = +e.target.value; renderMembers(); });
    $("mPrev").addEventListener("click", () => { if (st.idx > 0) { st.idx--; renderMembers(); } });
    $("mNext").addEventListener("click", () => { if (st.idx < units.length - 1) { st.idx++; renderMembers(); } });
  }

  Hub.tab("members", { init: initShared, render: renderMembers });
  Hub.tab("rating", { init: initShared, render: renderRating });
})();
