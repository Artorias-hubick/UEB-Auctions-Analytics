/* Вкладки «Учасники» і «Рейтинг учасників»: списки учасників по декадах (репозиторій UEB-Participants-Analytics),
   прив'язка до бюлетенів, що постачаються в цій декаді, нові/додані/вибулі учасники й рейтинг участі в прибуткових декадах. */
(() => {
  "use strict";
  const Hub = window.Hub, { U, calc } = Hub, $ = U.$;
  const st = { idx: null, q: "", msort: { key: "total", dir: "desc" }, rsort: { key: "rank", dir: "asc" } };
  let M = null; // модель учасників

  function model() {
    const P = Hub.P, decades = P.decades.map(d => ({ ...d, set: new Set(d.names.map(U.normName)) }));
    const people = new Map();
    decades.forEach((d, i) => d.names.forEach(n => {
      const k = U.normName(n);
      if (!people.has(k)) people.set(k, { key: k, name: n, idx: [] });
      const p = people.get(k); p.name = n; p.idx.push(i);
    }));
    return { decades, people: [...people.values()] };
  }
  const statusOf = i => calc.decadeStatus(M.decades[i].key);
  const missing = id => {
    $(id).hidden = false;
    $(id).innerHTML = "Дані учасників не завантажено. Перевірте, що опубліковано репозиторій " +
      '<b>UEB-Participants-Analytics</b> (файл docs/participants-data.js).';
  };
  const filterQ = list => { const q = st.q.trim().toUpperCase(); return q ? list.filter(p => p.key.includes(q)) : list; };

  /** Статистика учасника з урахуванням поточного режиму тарифу. */
  function stats(p) {
    const s = p.idx.map(statusOf);
    const margins = p.idx.map(i => calc.decade(M.decades[i].key).marginAvg).filter(v => v != null);
    return { ...p, total: p.idx.length, profitable: s.filter(x => x === "p").length, loss: s.filter(x => x === "l").length,
      first: p.idx[0], last: p.idx[p.idx.length - 1], pct: p.idx.length / M.decades.length * 100,
      avgMargin: U.mean(margins) };
  }
  function strip(p) {
    const on = new Set(p.idx);
    return `<span class="strip">${M.decades.map((d, i) => `<i class="${on.has(i) ? statusOf(i) : ""}"
      title="${U.decadeLabel(d.key)}: ${on.has(i) ? "брав участь" : "не брав"}"></i>`).join("")}</span>`;
  }
  const list = (id, names, extra = () => "") => {
    $(id).innerHTML = names.length ? names.map(n => `<li><span>${U.esc(n)}</span>${extra(n)}</li>`).join("") :
      '<li class="none">Немає</li>';
  };

  // ---------- «Учасники»
  function renderMembers() {
    if (!M) { missing("mMissing"); return; }
    const i = st.idx, d = M.decades[i], prev = i > 0 ? M.decades[i - 1] : null;
    $("mDecade").value = String(i);
    const [a, b] = calc.decadeRange(d.key), R = calc.decade(d.key);
    const names = d.names;
    const fresh = i === 0 ? [] : names.filter(n => M.people.find(p => p.key === U.normName(n)).idx[0] === i);
    const added = prev ? names.filter(n => !prev.set.has(U.normName(n))) : [];
    const left = prev ? prev.names.filter(n => !d.set.has(U.normName(n))) : [];

    const loss = R.profit != null && R.profit < 0, box = $("mResult");
    box.className = "result" + (loss ? " loss" : "");
    const sheetP = Hub.P.sheetProfit && Hub.P.sheetProfit[d.key];
    const bulletins = R.rows.map(r => `<span class="tag ${r.a.sold ? "" : "warn"}" title="Торги ${U.dmy(r.a.date)}, поставка ${U.dmy(r.a.from)}–${U.dmy(r.a.to)}">
      ${U.esc(r.a.bulletin)} · ${r.a.sold ? U.fmt(r.a.vwap, 2) + " грн" : "без продажу"}</span>`).join("");
    box.innerHTML = `<div class="meta"><span class="hl">${U.decadeLabel(d.key)}</span><span>${U.dmy(a)} – ${U.dmy(b)} · лист «${U.esc(d.sheet)}»</span></div>
      <div class="big">${R.profit == null ? '<span style="color:var(--muted)">немає даних</span>' : U.signed(R.profit, 0) + " грн"}</div>
      <div class="meta"><span>${calc.statusTag(d.key)}</span>
        <span>ціна торгів ${U.fmt(R.vwap, 2)}</span><span>РДН ${U.fmt(Hub.state.tariff ? R.rdnNet : R.rdnAvg, 2)}</span>
        <span>маржа ${U.signed(R.marginAvg, 2)} грн/МВт·год</span>
        ${sheetP != null ? `<span title="Рядок прибутку з листа «Аркуш1»">у таблиці учасників: ${U.signed(sheetP, 0)}</span>` : ""}</div>
      <div class="tags">${bulletins || '<span class="tag">бюлетенів з поставкою в цій декаді немає</span>'}</div>`;

    const t = (k, v, dd, c) => `<div class="tile" style="--c:var(${c})"><div class="k">${k}</div><div class="v">${v}</div><div class="d">${dd}</div></div>`;
    const delta = prev ? names.length - prev.names.length : null;
    $("mTiles").innerHTML = [
      t("Учасників", U.fmt(names.length), prev ? `${delta > 0 ? "+" : ""}${delta} до попередньої декади` : "перша декада в даних", "--cyan"),
      t("Нові", U.fmt(fresh.length), i === 0 ? "перша декада — порівнювати нема з чим" : "уперше в торгах цього року", "--s4"),
      t("Додались", U.fmt(added.length), "не було в попередній декаді", "--up"),
      t("Вибули", U.fmt(left.length), "були в попередній декаді", "--down"),
    ].join("");

    const cnt = n => { const p = M.people.find(x => x.key === U.normName(n)); return `<span class="muted">${p.idx.length} уч.</span>`; };
    list("mNew", fresh, cnt); list("mAdded", added, cnt); list("mLeft", left, cnt);

    const freshSet = new Set(fresh.map(U.normName)), addedSet = new Set(added.map(U.normName));
    const rows = filterQ(names.map(n => stats(M.people.find(p => p.key === U.normName(n)))));
    $("mListSub").textContent = `${rows.length} з ${names.length} · смужка — участь у кожній декаді ${M.decades[0].key.slice(0, 4)} року`;
    U.sortTable("mTable", [
      { key: "name", label: "Учасник" }, { key: "tag", label: "Статус", sortable: false },
      { key: "total", label: "Участей" }, { key: "profitable", label: "У прибуткових" }, { key: "loss", label: "У збиткових" },
      { key: "strip", label: "Декади", sortable: false },
    ], rows, (p, c) => {
      if (c.key === "name") return `<td class="name">${U.esc(p.name)}</td>`;
      if (c.key === "tag") return `<td>${freshSet.has(p.key) ? '<span class="tag new">новий</span>' : addedSet.has(p.key) ? '<span class="tag up">додався</span>' : '<span class="tag">постійний</span>'}</td>`;
      if (c.key === "strip") return `<td>${strip(p)}</td>`;
      return `<td>${U.fmt(p[c.key])}</td>`;
    }, st.msort, s => { st.msort = s; renderMembers(); });

    const up = U.css("--up"), down = U.css("--down"), muted = U.css("--muted");
    const firsts = M.decades.map((_, j) => j === 0 ? null : M.people.filter(p => p.idx[0] === j).length);
    U.chart("mChart", M.decades.map(x => U.decadeShort(x.key)), [
      { label: "Учасників", data: M.decades.map(x => x.names.length), type: "bar",
        colors: M.decades.map((_, j) => U.alpha({ p: up, l: down, n: muted }[statusOf(j)], j === i ? 1 : .55)) },
      { label: "Нових", data: firsts, c: "--s4", points: 3 },
    ], { unit: "учасників", digits: 0, titles: M.decades.map(x => U.decadeLabel(x.key)), onClick: j => { st.idx = j; renderMembers(); } });

    const warns = Hub.P.warnings || [];
    $("mWarn").hidden = !warns.length;
    $("mWarn").innerHTML = `<b>Перевірка таблиці учасників</b><ul>${warns.map(w => `<li>${U.esc(w)}</li>`).join("")}</ul>`;
  }

  // ---------- «Рейтинг»
  function renderRating() {
    if (!M) { missing("rMissing"); return; }
    const all = M.people.map(stats).sort((a, b) => b.profitable - a.profitable || b.total - a.total || a.name.localeCompare(b.name, "uk"));
    all.forEach((p, i) => { p.rank = i + 1; });
    const statuses = M.decades.map((_, i) => statusOf(i));
    const nP = statuses.filter(s => s === "p").length, nL = statuses.filter(s => s === "l").length;
    const t = (k, v, dd, c) => `<div class="tile" style="--c:var(${c})"><div class="k">${k}</div><div class="v">${v}</div><div class="d">${dd}</div></div>`;
    $("rTiles").innerHTML = [
      t("Учасників за рік", U.fmt(all.length), `${M.decades.length} декад у таблиці`, "--cyan"),
      t("Прибуткових декад", `${nP}<small>з ${M.decades.length}</small>`, `збиткових ${nL}, без даних ${M.decades.length - nP - nL}`, "--up"),
      t("Лідер у прибуткових", `<span style="font-size:15px">${U.esc(all[0].name)}</span>`, `${all[0].profitable} прибуткових із ${all[0].total} участей`, "--s4"),
      t("Середньо на декаду", U.fmt(U.mean(M.decades.map(d => d.names.length)), 0), "учасників", "--teal"),
    ].join("");

    const top = all.slice(0, 15);
    U.chart("rChart", top.map(p => p.name.replace(/,\s*(ТОВ|ПАТ|ПрАТ|ПП|АТ|ТзОВ)$/i, "")), [
      { label: "У прибуткових", data: top.map(p => p.profitable), type: "bar", c: "--up" },
      { label: "У збиткових", data: top.map(p => p.loss), type: "bar", c: "--down" },
    ], { horizontal: true, allTicks: true, digits: 0, unit: "декад", titles: top.map(p => p.name) });

    const rows = filterQ(all);
    U.sortTable("rTable", [
      { key: "rank", label: "#" }, { key: "name", label: "Учасник" },
      { key: "profitable", label: "У прибуткових" }, { key: "loss", label: "У збиткових" },
      { key: "total", label: "Усього участей" }, { key: "pct", label: "% декад" },
      { key: "avgMargin", label: "Сер. маржа декад участі" },
      { key: "first", label: "Перша участь" }, { key: "last", label: "Остання" },
      { key: "strip", label: "Декади", sortable: false },
    ], rows, (p, c) => {
      switch (c.key) {
        case "name": return `<td class="name">${U.esc(p.name)}</td>`;
        case "profitable": return `<td class="up"><b>${p.profitable}</b></td>`;
        case "loss": return `<td class="down">${p.loss}</td>`;
        case "pct": return `<td>${U.fmt(p.pct, 0)}%</td>`;
        case "avgMargin": return U.td(p.avgMargin, 2);
        case "first": case "last": return `<td>${U.decadeShort(M.decades[p[c.key]].key)}</td>`;
        case "strip": return `<td>${strip(p)}</td>`;
        default: return `<td>${U.fmt(p[c.key])}</td>`;
      }
    }, st.rsort, s => { st.rsort = s; renderRating(); });
  }

  function initShared() {
    if (initShared.done) return; initShared.done = true;
    M = Hub.P && Hub.P.decades && Hub.P.decades.length ? model() : null;
    $("mSearch").addEventListener("input", e => { st.q = e.target.value; Hub.render(); });
    if (!M) return;
    st.idx = M.decades.length - 1;
    U.fillSelect("mDecade", M.decades.map((d, i) => [String(i), `${U.decadeShort(d.key)} ${d.key.slice(0, 4)} · ${d.sheet}`]), String(st.idx));
    $("mDecade").addEventListener("change", e => { st.idx = +e.target.value; renderMembers(); });
    $("mPrev").addEventListener("click", () => { if (st.idx > 0) { st.idx--; renderMembers(); } });
    $("mNext").addEventListener("click", () => { if (st.idx < M.decades.length - 1) { st.idx++; renderMembers(); } });
  }

  Hub.tab("members", { init: initShared, render: renderMembers });
  Hub.tab("rating", { init: initShared, render: renderRating });
})();
