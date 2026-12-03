/* Розрахунок прибутковості торгів УЕБ відносно РДН.
   Для кожних торгів середньозважена ціна (VWAP) протягується на кожну годину поставки (1–24),
   маржа години = ціна РДН години − тариф ОР (якщо увімкнено) − VWAP;
   прибуток = Σ маржа × потужність, потужність (МВт) = обсяг продано / (днів поставки × 24). */
(() => {
  "use strict";
  const Hub = window.Hub, { U } = Hub;
  let cache = new Map();

  const calc = Hub.calc = {
    clear() { cache = new Map(); },
    /** Торги як об'єкти (поля з data.js). */
    auctions() {
      if (!calc._auctions) {
        const D = Hub.D;
        calc._auctions = D.auctions.map((r, i) => {
          const a = Object.fromEntries(D.fields.map((f, j) => [f, r[j]]));
          a.id = i;
          a.sold = (a.volSold || 0) > 0 && (a.vwap || 0) > 0;
          a.mw = a.sold ? a.volSold / (a.days * 24) : 0;
          return a;
        });
      }
      return calc._auctions;
    },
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
    fee: day => Hub.state.tariff ? (Hub.D.fees[day.slice(0, 4)] || 0) : 0,

    /** Результат торгів a за перетин поставки з [p0, p1]; null — не перетинаються. */
    auction(a, p0, p1) {
      const from = a.from > p0 ? a.from : p0, to = a.to < p1 ? a.to : p1;
      if (from > to) return null;
      let days = 0, missing = 0, hours = 0, rdnSum = 0, feeSum = 0, margin = 0;
      for (let d = from; d <= to; d = U.addDays(d, 1)) {
        days++;
        const arr = calc.rdn(d);
        if (!arr) { missing++; continue; }
        const f = calc.fee(d);
        for (const v of arr) { hours++; rdnSum += v; feeSum += f; margin += v - f - (a.vwap || 0); }
      }
      return {
        a, from, to, days, missing, hours,
        rdnAvg: hours ? rdnSum / hours : null,
        rdnNet: hours ? (rdnSum - feeSum) / hours : null,
        marginAvg: hours && a.sold ? margin / hours : null,
        marginSum: hours && a.sold ? margin : null, // Σ маржі годин = результат для 1 МВт
        profit: a.sold && hours ? margin * a.mw : null,
        volume: a.sold ? a.mw * hours : 0,
      };
    },

    /** Підсумок періоду: торги, що перетинаються з [p0, p1]. */
    period(p0, p1) {
      const key = `${p0}|${p1}|${Hub.state.tariff}`;
      if (cache.has(key)) return cache.get(key);
      const rows = calc.auctions().map(a => calc.auction(a, p0, p1)).filter(Boolean);
      const sold = rows.filter(r => r.a.sold);
      const withData = sold.filter(r => r.hours > 0);
      const volume = withData.reduce((s, r) => s + r.volume, 0);
      const profit = withData.reduce((s, r) => s + r.profit, 0);
      const vwap = volume ? withData.reduce((s, r) => s + r.a.vwap * r.volume, 0) / volume : null;
      // середня РДН за всі години періоду, для яких є ціни
      let rh = 0, rs = 0, fs = 0, daysTotal = 0, daysData = 0;
      for (let d = p0; d <= p1; d = U.addDays(d, 1)) {
        daysTotal++;
        const arr = calc.rdn(d); if (!arr) continue;
        daysData++; const f = calc.fee(d);
        for (const v of arr) { rh++; rs += v; fs += f; }
      }
      const res = {
        p0, p1, rows, sold, withData, volume,
        profit: withData.length ? profit : null,
        marginAvg: volume ? profit / volume : null,
        vwap, rdnAvg: rh ? rs / rh : null, rdnNet: rh ? (rs - fs) / rh : null,
        daysTotal, daysData,
        marginSum: withData.length ? withData.reduce((s, r) => s + r.marginSum, 0) : null, // кожні торги по 1 МВт
        incomplete: sold.some(r => r.missing > 0),
      };
      cache.set(key, res);
      return res;
    },

    /** По днях періоду: середня РДН (з тарифом), зважена VWAP активних торгів, прибуток доби. */
    daily(p0, p1) {
      const sold = calc.auctions().filter(a => a.sold && a.to >= p0 && a.from <= p1);
      const out = [];
      for (let d = p0; d <= p1; d = U.addDays(d, 1)) {
        const act = sold.filter(a => a.from <= d && a.to >= d);
        const mw = act.reduce((s, a) => s + a.mw, 0);
        const vwap = mw ? act.reduce((s, a) => s + a.vwap * a.mw, 0) / mw : null;
        const arr = calc.rdn(d), f = calc.fee(d);
        const net = arr ? arr.map(v => v - f) : null;
        const avg = net ? U.mean(net) : null;
        const profit = net && mw ? net.reduce((s, v) => s + (v - vwap) * mw, 0) : null;
        // кожні активні торги по 1 МВт: Σ торгів Σ годин (РДН − VWAP торгів)
        const marginSum = net && act.length ? act.reduce((s, a) => s + net.reduce((t, v) => t + v - a.vwap, 0), 0) : null;
        out.push({ d, mw, vwap, net, rdnNet: avg, margin: avg != null && vwap != null ? avg - vwap : null, profit, marginSum });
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
    decade(key) { const [a, b] = calc.decadeRange(key); return calc.period(a, b); },
    /** "p" прибуткова, "l" збиткова, "n" немає повних даних (немає продажів або ще не всі ціни РДН). */
    decadeStatus: key => calc.status(calc.decade(key)),
    statusTag: key => calc.tag(calc.decade(key)),
    /** Результат періоду: прибутковий лише якщо відомі ціни РДН за всі його дні. */
    status: r => r.marginSum == null || r.daysData < r.daysTotal ? "n" : r.marginSum > 0 ? "p" : "l",
    /** Прибуток періоду при обраному обсязі: кожні торги по N МВт щогодини, Σ (N × РДН − N × VWAP). */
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
