// services/gadi.service.js
// ─── GADI: Generalized Agricultural Decision Index ───────────────────────────
// Core IP of FasalNiti. Computes both:
//   PDI — Planting Decision Index (pre-sowing)
//   DDI — Disposal Decision Index (post-harvest)
//
// Each index is a calibrated weighted linear combination of normalized signals,
// each mapped to [0,1], with weights summing to 1.
//
// Default weights (rule-based, hand-set from agronomic literature intuition):
//   PDI: suitability 30%, yield 20%, price 35%, economics 15%
//   DDI: price 40%, economics/decay 35%, agronomy/timing 15%, disease 10%
// These can be recalibrated via synthetic oracle-regret minimization.

// ── PDI Weights ───────────────────────────────────────────────────────────────
const PDI_WEIGHTS = {
  suitability: 0.30,  // crop-soil-climate fit (existing RF suitability score)
  yield:       0.20,  // expected yield score
  price:       0.35,  // season-ahead price forecast (vs input cost)
  economics:   0.15,  // profitability margin ratio
};

// ── DDI Weights ───────────────────────────────────────────────────────────────
const DDI_WEIGHTS = {
  price:    0.40,  // price forecast trajectory
  decay:    0.35,  // perishability economics (sell-now vs store vs dehydrate)
  agronomy: 0.15,  // harvest window / GDD timing
  disease:  0.10,  // disease severity re-ranking signal
};

// ── Normalization helpers ─────────────────────────────────────────────────────
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const norm = (value, lo, hi) => clamp01((value - lo) / (hi - lo + 0.001));

// ─────────────────────────────────────────────────────────────────────────────
// compute_pdi — Planting Decision Index
// Input:
//   crops: [{ crop, suitabilityScore }]  ← from existing RF / rule scoring
//   economics: [{crop, inputCostPerAcre, typicalYieldQtlPerAcre}]
//   priceForecasts: [{crop, forecasts:[{price,priceLow,priceHigh}]}]
//   fieldAcres: number
// Output:
//   rankings: [{ crop, pdi, expectedProfit, ... }] sorted desc
// ─────────────────────────────────────────────────────────────────────────────
const compute_pdi = ({ crops, economics, priceForecasts, fieldAcres = 1 }) => {
  if (!crops || !crops.length) return [];

  const results = crops.map((c) => {
    const econ   = economics.find((e) => e.crop === c.crop.toLowerCase()) || {};
    const pf     = priceForecasts.find((f) => f.crop === c.crop.toLowerCase()) || {};

    const inputCost       = econ.inputCostPerAcre           || 15000;
    const yieldQtl        = econ.typicalYieldQtlPerAcre     || 10;
    const forecastedPrice = pf.forecasts?.[0]?.price        || 1500;
    const priceLow        = pf.forecasts?.[0]?.priceLow     || forecastedPrice * 0.8;
    const priceHigh       = pf.forecasts?.[0]?.priceHigh    || forecastedPrice * 1.2;

    const grossRevenue    = yieldQtl * forecastedPrice;            // ₹/acre
    const netProfit       = grossRevenue - inputCost;
    const netProfitLow    = yieldQtl * priceLow - inputCost;
    const netProfitHigh   = yieldQtl * priceHigh - inputCost;

    // Component scores [0,1]
    const suitabilityScore = clamp01(c.suitabilityScore || 0);
    // yield: normalise expected yield vs reference max (150 qtl/acre for high-yield veg)
    const yieldScore       = norm(yieldQtl, 2, 150);
    // price: normalise net profit vs band [–20000, 80000] ₹/acre
    const priceScore       = norm(netProfit, -20000, 80000);
    // economics: margin ratio (netProfit / inputCost), normalised [–1, 5]
    const marginRatio      = inputCost > 0 ? netProfit / inputCost : 0;
    const economicsScore   = norm(marginRatio, -1, 5);

    const pdi = clamp01(
      PDI_WEIGHTS.suitability * suitabilityScore +
      PDI_WEIGHTS.yield       * yieldScore       +
      PDI_WEIGHTS.price       * priceScore       +
      PDI_WEIGHTS.economics   * economicsScore
    );

    const explanation = buildPDIExplanation({
      crop: c.crop, pdi, suitabilityScore, yieldScore, priceScore, economicsScore,
      forecastedPrice, expectedProfit: netProfit, netProfitLow, netProfitHigh,
    });

    return {
      crop:             c.crop,
      pdi:              Math.round(pdi * 100) / 100,
      pdiPercent:       Math.round(pdi * 100),
      suitabilityScore: Math.round(suitabilityScore * 100) / 100,
      yieldScore:       Math.round(yieldScore * 100) / 100,
      priceScore:       Math.round(priceScore * 100) / 100,
      economicsScore:   Math.round(economicsScore * 100) / 100,
      expectedYieldQtl: Math.round(yieldQtl),
      forecastedPrice:  Math.round(forecastedPrice),
      priceLow:         Math.round(priceLow),
      priceHigh:        Math.round(priceHigh),
      inputCostPerAcre: Math.round(inputCost),
      expectedProfit:   Math.round(netProfit),
      profitLow:        Math.round(netProfitLow),
      profitHigh:       Math.round(netProfitHigh),
      explanation,
    };
  });

  return results.sort((a, b) => b.pdi - a.pdi);
};

// ─────────────────────────────────────────────────────────────────────────────
// compute_ddi — Disposal Decision Index
// Input:
//   crop: string
//   harvestQtl: number (quintals available)
//   currentPrice: number (₹/quintal, today)
//   shortForecast: [{date,price,priceLow,priceHigh}] (2–6wk ahead)
//   economics: { decayRatePerDay, maxStorageDays, canDehydrate, ... }
//   gddAccumulated: number (for harvest timing score)
//   gddToMaturity: number
//   diseaseSeverity: 0–1 (from Disease Severity Engine)
//   nearbyMandis: [{ name, price }]
// Output:
//   actions: [{ action, ddi, expectedNetRs, ... }] ranked desc
// ─────────────────────────────────────────────────────────────────────────────
const compute_ddi = ({
  crop, harvestQtl = 10, currentPrice = 1000,
  shortForecast = [], economics = {},
  gddAccumulated = 0, gddToMaturity = 1200,
  diseaseSeverity = 0, nearbyMandis = [],
}) => {
  const decay         = economics.decayRatePerDay      || 1;
  const maxStore      = economics.maxStorageDays        || 30;
  const canDehydrate  = economics.canDehydrate          || false;
  const procCost      = economics.processingCostPerKg   || 0;
  const weightLoss    = economics.weightLossRatio        || 0;
  const driedMult     = economics.driedPriceMultiplier   || 1;

  // Best store horizon: find forecast peak within 0–maxStorageDays
  const storeWindow   = shortForecast.slice(0, maxStore).filter(Boolean);
  const peakForecast  = storeWindow.length
    ? storeWindow.reduce((best, f) => f.price > best.price ? f : best, storeWindow[0])
    : { price: currentPrice, priceLow: currentPrice * 0.85, priceHigh: currentPrice * 1.15, date: new Date() };
  const waitDays      = storeWindow.indexOf(peakForecast) + 1;

  // ── Action 1: Sell Now ────────────────────────────────────────────────────
  const sellNowPrice  = nearbyMandis.length
    ? Math.max(...nearbyMandis.map((m) => m.price || currentPrice))
    : currentPrice;
  const bestMandi     = nearbyMandis.length
    ? nearbyMandis.find((m) => m.price === sellNowPrice)?.name || "Local Mandi"
    : "Local Mandi";
  const sellNowNet    = sellNowPrice;

  // Price score for sell-now: how good is today's price vs recent range
  const allForecastPrices = [currentPrice, ...storeWindow.map((f) => f.price)];
  const maxForecast       = Math.max(...allForecastPrices);
  const minForecast       = Math.min(...allForecastPrices);
  const sellNowPriceScore = norm(sellNowPrice, minForecast, maxForecast);
  // Decay score for sell-now: no decay, always 1
  const sellNowDecayScore = 1.0;
  // Agronomy: penalise if crop not yet fully mature
  const maturityRatio     = gddToMaturity > 0 ? clamp01(gddAccumulated / gddToMaturity) : 1;
  const sellNowAgroScore  = maturityRatio;
  // Disease: high severity → push toward sell-now
  const sellNowDiseaseScore = diseaseSeverity;

  const sellNowDDI = clamp01(
    DDI_WEIGHTS.price    * sellNowPriceScore    +
    DDI_WEIGHTS.decay    * sellNowDecayScore    +
    DDI_WEIGHTS.agronomy * sellNowAgroScore     +
    DDI_WEIGHTS.disease  * sellNowDiseaseScore
  );

  // ── Action 2: Store N Days ────────────────────────────────────────────────
  const decayFraction   = Math.max(0, 1 - (decay / 100) * waitDays);
  const storedNetPrice  = Math.round(peakForecast.price * decayFraction);
  const storedNetLow    = Math.round((peakForecast.priceLow || peakForecast.price * 0.85) * decayFraction);
  const storedNetHigh   = Math.round((peakForecast.priceHigh || peakForecast.price * 1.15) * decayFraction);
  const storeGain       = storedNetPrice - currentPrice;

  const storePriceScore  = norm(storedNetPrice, minForecast, maxForecast);
  // Decay score for store: penalise by how much decay occurs
  const storeDecayScore  = decayFraction;
  // Agronomy: only beneficial if crop is mature
  const storeAgroScore   = maturityRatio;
  // Disease: high severity → penalise storage (crop may deteriorate faster)
  const storeDiseaseScore = Math.max(0, 1 - diseaseSeverity * 1.5);

  const storeDDI = waitDays > 0 && storedNetPrice > sellNowNet ? clamp01(
    DDI_WEIGHTS.price    * storePriceScore    +
    DDI_WEIGHTS.decay    * storeDecayScore    +
    DDI_WEIGHTS.agronomy * storeAgroScore     +
    DDI_WEIGHTS.disease  * storeDiseaseScore
  ) : 0;

  // ── Action 3: Dehydrate Then Sell ─────────────────────────────────────────
  let dehydrateAction = null;
  if (canDehydrate) {
    const driedYield     = harvestQtl * 100 * weightLoss;          // kg dried
    const driedPrice     = currentPrice * driedMult;               // ₹/kg dried
    const grossDried     = driedYield * driedPrice;                // ₹ total
    const processCost    = harvestQtl * 100 * procCost;            // ₹ total processing
    const netDried       = Math.round((grossDried - processCost) / harvestQtl); // ₹/quintal
    const dehydNetLow    = Math.round(netDried * 0.85);
    const dehydNetHigh   = Math.round(netDried * 1.15);

    const dehydPriceScore  = norm(netDried, minForecast, maxForecast * driedMult);
    const dehydDecayScore  = 0.9; // drying preserves value — high score
    const dehydAgroScore   = maturityRatio;
    const dehydDiseaseScore = Math.max(0, 1 - diseaseSeverity * 0.8);

    const dehydDDI = clamp01(
      DDI_WEIGHTS.price    * dehydPriceScore    +
      DDI_WEIGHTS.decay    * dehydDecayScore    +
      DDI_WEIGHTS.agronomy * dehydAgroScore     +
      DDI_WEIGHTS.disease  * dehydDiseaseScore
    );

    dehydrateAction = {
      action:        "dehydrate",
      mandi:         "Processed Goods Market",
      waitDays:      14, // typical drying time
      expectedNetRs: netDried,
      netLow:        dehydNetLow,
      netHigh:       dehydNetHigh,
      ddi:           Math.round(dehydDDI * 100) / 100,
      ddiPercent:    Math.round(dehydDDI * 100),
      explanation:   buildDDIExplanation("dehydrate", { netDried, procCost: processCost / harvestQtl, driedYield, driedPrice, diseaseSeverity }),
    };
  }

  // ── Compile actions ───────────────────────────────────────────────────────
  const actions = [
    {
      action:        "sell_now",
      mandi:         bestMandi,
      waitDays:      0,
      expectedNetRs: Math.round(sellNowNet),
      netLow:        Math.round(sellNowNet * 0.92),
      netHigh:       Math.round(sellNowNet * 1.08),
      ddi:           Math.round(sellNowDDI * 100) / 100,
      ddiPercent:    Math.round(sellNowDDI * 100),
      explanation:   buildDDIExplanation("sell_now", { price: sellNowNet, bestMandi, maturityRatio, diseaseSeverity }),
    },
    {
      action:        "store",
      mandi:         bestMandi,
      waitDays:      Math.max(waitDays, 0),
      expectedNetRs: Math.round(storedNetPrice),
      netLow:        Math.round(storedNetLow),
      netHigh:       Math.round(storedNetHigh),
      ddi:           Math.round(storeDDI * 100) / 100,
      ddiPercent:    Math.round(storeDDI * 100),
      explanation:   buildDDIExplanation("store", { storedNetPrice, waitDays, decay, storeGain, diseaseSeverity }),
    },
    ...(dehydrateAction ? [dehydrateAction] : []),
  ].sort((a, b) => b.ddi - a.ddi);

  // Disease override: if severity > 0.7, force sell_now to top
  if (diseaseSeverity > 0.7) {
    const sellIdx = actions.findIndex((a) => a.action === "sell_now");
    if (sellIdx > 0) {
      const [sell] = actions.splice(sellIdx, 1);
      actions.unshift(sell);
    }
  }

  return { actions, topAction: actions[0].action };
};

// ── Explanation builders ───────────────────────────────────────────────────────
function buildPDIExplanation({ crop, pdi, suitabilityScore, priceScore, forecastedPrice, expectedProfit }) {
  const pdiPct = Math.round(pdi * 100);
  const grade  = pdiPct >= 70 ? "उत्कृष्ट" : pdiPct >= 50 ? "अच्छा" : "औसत";
  return `${crop} के लिए Planting Decision Index ${pdiPct}/100 है — ${grade}। ` +
         `मिट्टी-जलवायु अनुकूलता ${Math.round(suitabilityScore * 100)}%, ` +
         `मूल्य संकेत ${Math.round(priceScore * 100)}% (अनुमानित ₹${forecastedPrice}/क्विंटल)। ` +
         `अनुमानित शुद्ध लाभ: ₹${Math.round(expectedProfit)}/एकड़।`;
}

function buildDDIExplanation(action, params) {
  if (action === "sell_now") {
    const diseaseNote = params.diseaseSeverity > 0.5 ? " (रोग गंभीर — तुरंत बेचना उचित है)" : "";
    return `आज ₹${params.price}/क्विंटल पर ${params.bestMandi} में बेचें${diseaseNote}। ` +
           `कोई भंडारण हानि नहीं — तत्काल नकद प्राप्ति।`;
  }
  if (action === "store") {
    return `${params.waitDays} दिन भंडारण के बाद ₹${params.storedNetPrice}/क्विंटल मिलने की संभावना। ` +
           `भंडारण हानि: ${params.decay}%/दिन। अतिरिक्त लाभ: ₹${Math.round(params.storeGain || 0)}/क्विंटल।` +
           (params.diseaseSeverity > 0.4 ? " ⚠️ रोग के कारण भंडारण जोखिम बढ़ा है।" : "");
  }
  if (action === "dehydrate") {
    return `निर्जलीकरण (dehydration) के बाद ₹${params.netDried}/क्विंटल शुद्ध आय। ` +
           `प्रसंस्करण लागत: ₹${Math.round(params.procCost)}/क्विंटल। ` +
           `सूखे उत्पाद की कीमत ताजे से ${params.driedPrice ? Math.round(params.driedPrice) : "अधिक"} गुना अधिक।`;
  }
  return "";
}

module.exports = { compute_pdi, compute_ddi, PDI_WEIGHTS, DDI_WEIGHTS };
