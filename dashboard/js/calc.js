/* THREADLINE calc.js — pure decision-support formulas (OSCA Day 2).
   No DOM, no data access. Browser: window.TLCalc. Node: module.exports.
   Units: demand per month, lead time in months, costs in $. */
(function (root) {
  'use strict';

  // Standard normal pdf / cdf (Abramowitz-Stegun 7.1.26 erf, |err| < 1.5e-7).
  function normPdf(z) { return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI); }
  function normCdf(z) {
    var x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
    var erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
  }

  // Inverse normal (Acklam), p in (0,1). zFromCSL(0.95) = 1.645.
  function normInv(p) {
    if (!(p > 0 && p < 1)) return NaN;
    var a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239],
        b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
        c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
        d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416], q, r;
    if (p < 0.02425) {
      q = Math.sqrt(-2 * Math.log(p));
      return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    if (p > 1 - 0.02425) return -normInv(1 - p);
    q = p - 0.5; r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  var zFromCSL = normInv;

  // Standard normal loss G(z) = phi(z) - z(1 - Phi(z)).
  function lossG(z) { return normPdf(z) - z * (1 - normCdf(z)); }

  // sigma of demand over lead time: sqrt(L*sigmaD^2 + D^2*sigmaL^2)
  function leadTimeSigma(D, sigmaD, L, sigmaL) { return Math.sqrt(L * sigmaD * sigmaD + D * D * (sigmaL || 0) * (sigmaL || 0)); }
  function safetyStock(z, D, sigmaD, L, sigmaL) { return z * leadTimeSigma(D, sigmaD, L, sigmaL); }
  function reorderPoint(D, L, ss) { return D * L + ss; }
  // EOQ = sqrt(2DS/H), D annual units, S $/order, H $/unit/yr
  function eoq(Dannual, S, H) { return Math.sqrt(2 * Dannual * S / H); }
  // (Q,R) fill rate = 1 - sigma_LT * G(z) / Q
  function fillRate(Q, sigmaLT, z) { return 1 - sigmaLT * lossG(z) / Q; }
  function annualCosts(Dannual, Q, ss, S, H) {
    var holding = H * (Q / 2 + ss), ordering = S * Dannual / Q;
    return { holding: holding, ordering: ordering, total: holding + ordering };
  }

  // Newsvendor: CR = Cu/(Cu+Co), Q* = mu + z(CR)*sigma
  function criticalRatio(Cu, Co) { return Cu / (Cu + Co); }
  function newsvendor(price, cost, salvage, mu, sigma) {
    var Cu = price - cost, Co = cost - salvage, cr = criticalRatio(Cu, Co), z = normInv(cr);
    return { Cu: Cu, Co: Co, cr: cr, z: z, q: mu + z * sigma, stockoutProb: 1 - cr };
  }

  // sigma of a sum with common pairwise correlation rho: sqrt(sum s_i^2 + rho * sum_{i!=j} s_i s_j)
  function pooledSigma(sigmas, rho) {
    var sum = 0, sumSq = 0;
    sigmas.forEach(function (s) { sum += s; sumSq += s * s; });
    return Math.sqrt(Math.max(0, sumSq + rho * (sum * sum - sumSq)));
  }

  // Promotion scenario: forecast + beta*discount*nSku, CI from coefficient CI (association, not causal).
  function promoScenario(mean, beta, ciLow, ciHigh, discountPct, nSku) {
    var k = discountPct * (nSku || 1);
    return {
      mean: mean.map(function (m) { return m + beta * k; }),
      lo: mean.map(function (m) { return m + ciLow * k; }),
      hi: mean.map(function (m) { return m + ciHigh * k; }),
      uplift: beta * k
    };
  }

  // Keep the first h points of every array in a forecast object.
  function sliceHorizon(fc, h) {
    var out = {};
    Object.keys(fc || {}).forEach(function (k) { out[k] = Array.isArray(fc[k]) ? fc[k].slice(0, h) : fc[k]; });
    return out;
  }
  function sum(a) { return (a || []).reduce(function (s, v) { return s + (+v || 0); }, 0); }
  function mean(a) { return a && a.length ? sum(a) / a.length : NaN; }
  // Element-wise sum of equal-length series (segment aggregation).
  function segmentSum(series) {
    if (!series.length) return [];
    return series[0].map(function (_, i) { return sum(series.map(function (s) { return s[i]; })); });
  }
  // 95% band on a horizon total assuming independent monthly errors: half = sqrt(sum(halfwidth_i^2)).
  function totalBand(means, lo, hi) {
    var t = sum(means), half = Math.sqrt(sum(means.map(function (m, i) { var w = (hi[i] - lo[i]) / 2; return w * w; })));
    return { total: t, lo: t - half, hi: t + half };
  }

  function toCSV(rows, cols) {
    cols = cols || (rows.length ? Object.keys(rows[0]) : []);
    var cell = function (v) {
      if (v === null || v === undefined) return '';
      var s = String(v);
      if (/^[=+\-@]/.test(s) && isNaN(+s)) s = "'" + s; // spreadsheet formula injection guard
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return [cols.join(',')].concat(rows.map(function (r) { return cols.map(function (c) { return cell(r[c]); }).join(','); })).join('\r\n');
  }

  // Inventory input validation: returns {field: message}; empty object = valid.
  function validateInventory(v) {
    var e = {};
    function num(k, label) {
      if (v[k] === '' || v[k] === null || v[k] === undefined || isNaN(+v[k])) { e[k] = label + ' is required and must be a number.'; return false; }
      if (+v[k] < 0) { e[k] = label + ' cannot be negative.'; return false; }
      return true;
    }
    if (num('leadTime', 'Lead time') && +v.leadTime === 0) e.leadTime = 'Lead time must be greater than 0 months.';
    num('leadTimeSd', 'Lead-time sd');
    if (num('csl', 'Service level') && (+v.csl <= 50 || +v.csl >= 100)) e.csl = 'Service level must be above 50% and below 100%.';
    num('orderCost', 'Ordering cost');
    if (num('holdingPct', 'Holding cost') && +v.holdingPct === 0) e.holdingPct = 'Holding cost must be greater than 0%.';
    if (num('unitCostPct', 'Unit cost') && (+v.unitCostPct === 0 || +v.unitCostPct >= 100)) e.unitCostPct = 'Unit cost must be above 0% and below 100% of price.';
    if (num('salvagePct', 'Salvage') && +v.salvagePct >= 100) e.salvagePct = 'Salvage must be below 100% of cost.';
    return e;
  }

  var api = { normPdf: normPdf, normCdf: normCdf, normInv: normInv, zFromCSL: zFromCSL, lossG: lossG,
    leadTimeSigma: leadTimeSigma, safetyStock: safetyStock, reorderPoint: reorderPoint, eoq: eoq, fillRate: fillRate,
    annualCosts: annualCosts, criticalRatio: criticalRatio, newsvendor: newsvendor, pooledSigma: pooledSigma,
    promoScenario: promoScenario, sliceHorizon: sliceHorizon, sum: sum, mean: mean, segmentSum: segmentSum,
    totalBand: totalBand, toCSV: toCSV, validateInventory: validateInventory };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TLCalc = api;
})(this);
