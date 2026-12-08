/* Розрахунок прибутковості торгів УЕБ відносно РДН.
   Ціна торгів (VWAP) протягується лише на години блоку (нумерація 1–24) у межах поставки: блок задано масками
   годин для робочих (пн–пт, hw) і неробочих (сб–нд, ho) днів, напр. «1-7, 24-24, всі» або «8-22, робочі».
   маржа години = ціна РДН години (у режимі: чиста / зі знижкою / мінус комісія ОР) − VWAP;
   прибуток = Σ маржа × потужність, потужність (МВт) = обсяг продано / години поставки (для ГарПок — з таблиці). */
(() => {
  "use strict";
  const Hub = window.Hub, { U } = Hub;
  const DAY_WORD = { a: "всі", w: "робочі", o: "неробочі", m: "змішані" };
  const hoursOf = mask => { const out = []; for (let h = 1; h <= 24; h++) if (mask & (1 << (h - 1))) out.push(h); return out; };
  /** [1,2,3,7,24] → "1-3, 7, 24" */
  const rangesText = hours => {
    const out = [];
    for (let i = 0; i < hours.length; i++) {
      let j = i; while (j + 1 < hours.length && hours[j + 1] === hours[j] + 1) j++;
      out.push(i === j ? String(hours[i]) : `${hours[i]}-${hours[j]}`); i = j;
    }
    return out.join(", ");
  };
  let cache = new Map();

  const calc = Hub.calc = {
    DAY_WORD,
    ATOM: { seller: "atom" },
    clear() { cache = new Map(); },
    weekend: day => { const wd = U.weekday(day); return wd === 0 || wd === 6; },
    /** Години блоку торгів a в цю добу (масив 1–24; порожній — доба не входить у блок). */
    hoursAt: (a, day) => calc.weekend(day) ? a.hoursO : a.hoursW,
    /** Торги як об'єкти (поля з data.js). */
    auctions() {
      if (!calc._auctions) {
        const D = Hub.D;
        calc._auctions = D.auctions.map((r, i) => {
          const a = Object.fromEntries(D.fields.map((f, j) => [f, r[j]]));
          a.id = i;
          a.hoursW = hoursOf(a.hw); a.hoursO = hoursOf(a.ho);
          a.day = a.hw === a.ho ? "a" : !a.ho ? "w" : !a.hw ? "o" : "m";
          a.win = a.day === "m" ? `${rangesText(a.hoursW)} / ${rangesText(a.hoursO)}` : rangesText(a.hw ? a.hoursW : a.hoursO);
          a.block = `${a.win}, ${DAY_WORD[a.day]}`;
          const all = [...a.hoursW, ...a.hoursO];
          a.h0 = Math.min(...all); a.h1 = Math.max(...all);
          a.full = a.day === "a" && a.hoursW.length === 24;
          let n = 0, ph = 0;
          for (let d = a.from; d <= a.to; d = U.addDays(d, 1)) { const hs = calc.hoursAt(a, d); if (hs.length) { n++; ph += hs.length; } }
          a.days = n;
          a.planHours = ph;
          a.sold = (a.volSold || 0) > 0 && (a.vwap || 0) > 0;
          a.mw = !a.sold ? 0 : a.mwFix || (a.planHours ? a.volSold / a.planHours : 0);
          return a;
        });
      }
      return calc._auctions;
    },
    /** Фільтр торгів: {seller?, day?, win?} — продавець, тип днів, години блоку. */
    match: (a, f) => !f || ((!f.seller || a.seller === f.seller) && (!f.day || a.day === f.day) && (!f.win || a.win === f.win)),
    fkey: f => f ? `${f.seller || "*"}|${f.day || "*"}|${f.win || "*"}` : "*",
    /** Погодинні ціни РДН доби або null. */
    rdn(day) {
      const R = Hub.D.rdn, i = U.daysBetween(R.start, day);
      return i >= 0 && i < R.days.length ? R.days[i] : null;
    },
    rdnFirst: () => Hub.D.rdn.start,
    rdnLast() {
      const R = Hub.D.rdn;
      for (let i = R.days.length - 1; i >= 0; i--) if (R.days[i]) return U.addDays(R.start, i);
      return R.start;
    },
    fee: day => Hub.D.fees[day.slice(0, 4)] || 0,
    /** Ціна РДН у поточному режимі (чиста / зі знижкою / мінус комісія ОР). */
    adj(v, day) {
      const d = Hub.state.dam;
      if (d.mode === "fee") return v - calc.fee(day);
      if (d.mode === "disc") return d.kind === "pct" ? v * (1 - d.value / 100) : v - d.value;
      return v;
    },
    damKey: () => { const d = Hub.state.dam; return `${d.mode}:${d.kind}:${d.value}`; },

    /** Результат торгів a за перетин поставки з [p0, p1]; null — не перетинаються. */
    auction(a, p0, p1) {
      const from = a.from > p0 ? a.from : p0, to = a.to < p1 ? a.to : p1;
      if (from > to) return null;
      let days = 0, missing = 0, hours = 0, rdnSum = 0, adjSum = 0, margin = 0;
      for (let d = from; d <= to; d = U.addDays(d, 1)) {
        const hs = calc.hoursAt(a, d);
        if (!hs.length) continue;
        days++;
        const arr = calc.rdn(d);
        if (!arr) { missing++; continue; }
        for (const h of hs) {
          if (h > arr.length) continue;
          const v = arr[h - 1], x = calc.adj(v, d);
          hours++; rdnSum += v; adjSum += x; margin += x - (a.vwap || 0);
        }
      }
      return {
        a, from, to, days, missing, hours,
        rdnAvg: hours ? rdnSum / hours : null,
        rdnNet: hours ? adjSum / hours : null,
        marginAvg: hours && a.sold ? margin / hours : null,
        marginSum: hours && a.sold ? margin : null, // Σ маржі годин = результат для 1 МВт
        profit: a.sold && hours ? margin * a.mw : null,
        volume: a.sold ? a.mw * hours : 0,
      };
    },

    /** Підсумок періоду: торги (за фільтром f), що перетинаються з [p0, p1]. */
    period(p0, p1, f = null) {
      const key = `${p0}|${p1}|${calc.fkey(f)}|${calc.damKey()}`;
      if (cache.has(key)) return cache.get(key);
      const rows = calc.auctions().filter(a => calc.match(a, f)).map(a => calc.auction(a, p0, p1)).filter(r => r && r.days > 0);
      const sold = rows.filter(r => r.a.sold);
      const withData = sold.filter(r => r.hours > 0);
      const volume = withData.reduce((s, r) => s + r.volume, 0);
      const profit = withData.reduce((s, r) => s + r.profit, 0);
      const vwap = volume ? withData.reduce((s, r) => s + r.a.vwap * r.volume, 0) / volume : null;
      const hrs = withData.reduce((s, r) => s + r.hours, 0);
      // середня РДН за всі години періоду, для яких є ціни
      let rh = 0, rs = 0, as = 0, daysTotal = 0, daysData = 0;
      for (let d = p0; d <= p1; d = U.addDays(d, 1)) {
        daysTotal++;
        const arr = calc.rdn(d); if (!arr) continue;
        daysData++;
        for (const v of arr) { rh++; rs += v; as += calc.adj(v, d); }
      }
      const marginSum = withData.length ? withData.reduce((s, r) => s + r.marginSum, 0) : null;
      const res = {
        p0, p1, rows, sold, withData, volume,
        profit: withData.length ? profit : null,
        marginAvg: volume ? profit / volume : null,
        vwap, rdnAvg: rh ? rs / rh : null, rdnNet: rh ? as / rh : null,
        // РДН і ціна в годинах торгів (кожні торги по 1 МВт)
        rdnTraded: hrs ? withData.reduce((s, r) => s + r.rdnNet * r.hours, 0) / hrs : null,
        vwapTraded: hrs ? withData.reduce((s, r) => s + r.a.vwap * r.hours, 0) / hrs : null,
        daysTotal, daysData, marginSum,
        incomplete: sold.some(r => r.missing > 0),
      };
      cache.set(key, res);
      return res;
    },

    /** По днях періоду: РДН доби (у режимі), зважена ціна активних торгів, прибуток доби,
        hm — середня маржа кожної години (лише торги, що покривають цю годину), bySeller — Σ маржі на 1 МВт. */
    daily(p0, p1, f = null) {
      const sold = calc.auctions().filter(a => a.sold && a.to >= p0 && a.from <= p1 && calc.match(a, f));
      const out = [];
      for (let d = p0; d <= p1; d = U.addDays(d, 1)) {
        const act = sold.filter(a => a.from <= d && a.to >= d && calc.hoursAt(a, d).length);
        const arr = calc.rdn(d);
        const net = arr ? arr.map(v => calc.adj(v, d)) : null;
        let mw = 0, wsum = 0, profit = null, marginSum = null;
        const hs = new Array(24).fill(0), hc = new Array(24).fill(0), bySeller = {};
        act.forEach(a => {
          const hrs = calc.hoursAt(a, d), nh = hrs.length;
          mw += a.mw * nh; wsum += a.vwap * a.mw * nh;
          if (!net) return;
          let m = 0;
          for (const h of hrs) { if (h > net.length) continue; const x = net[h - 1] - a.vwap; m += x; hs[h - 1] += x; hc[h - 1]++; }
          marginSum = (marginSum || 0) + m;
          profit = (profit || 0) + m * a.mw;
          bySeller[a.seller] = (bySeller[a.seller] || 0) + m;
        });
        const vwap = mw ? wsum / mw : null;
        const avg = net ? U.mean(net) : null;
        out.push({ d, mw: mw / 24, vwap, net, rdnNet: avg, margin: avg != null && vwap != null ? avg - vwap : null,
          profit, marginSum, bySeller, hm: hs.map((s, h) => hc[h] ? s / hc[h] : null), hc });
      }
      return out;
    },

    // ---------- декади
    decadeKey(day) { const dd = +day.slice(8); return `${day.slice(0, 7)}-${dd <= 10 ? 1 : dd <= 20 ? 2 : 3}`; },
    decadeRange(key) {
      const [y, m, k] = key.split("-").map(Number);
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const ym = `${y}-${String(m).padStart(2, "0")}`;
      return [`${ym}-${String(k === 1 ? 1 : k === 2 ? 11 : 21).padStart(2, "0")}`,
        `${ym}-${String(k === 1 ? 10 : k === 2 ? 20 : last).padStart(2, "0")}`];
    },
    decadesIn(p0, p1) {
      const keys = [];
      for (let d = p0; d <= p1; d = U.addDays(d, 1)) { const k = calc.decadeKey(d); if (keys[keys.length - 1] !== k) keys.push(k); }
      return keys;
    },
    /** Декада; за замовчуванням — торги Енергоатома (учасники й рейтинг рахуються по них). */
    decade(key, f = calc.ATOM) { const [a, b] = calc.decadeRange(key); return calc.period(a, b, f); },
    /** "p" прибуткова, "l" збиткова, "n" немає повних даних (немає продажів або ще не всі ціни РДН). */
    decadeStatus: (key, f) => calc.status(calc.decade(key, f)),
    statusTag: (key, f) => calc.tag(calc.decade(key, f)),
    /** Результат періоду: прибутковий лише якщо відомі ціни РДН за всі його дні. */
    status: r => r.marginSum == null || r.daysData < r.daysTotal ? "n" : r.marginSum > 0 ? "p" : "l",
    /** Прибуток періоду при обраному обсязі: кожні торги по N МВт щогодини блоку, Σ (N × РДН − N × VWAP). */
    atMw: r => r.marginSum == null ? null : r.marginSum * Hub.state.mw,
    /** Години торгів з відомою РДН у періоді (сума по торгах). */
    hours: r => r.withData.reduce((s, x) => s + x.hours, 0),
    tag(r) {
      const s = calc.status(r);
      if (s === "p") return '<span class="tag up">прибуткова</span>';
      if (s === "l") return '<span class="tag down">збиткова</span>';
      return r.marginSum == null ? '<span class="tag">немає даних</span>'
        : `<span class="tag warn">неповні дані (РДН ${r.daysData} з ${r.daysTotal} дн.)</span>`;
    },
  };
})();
