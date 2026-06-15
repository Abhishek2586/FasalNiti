// services/harvestWindow.service.js
// Harvest Window Predictor — GDD-based maturity estimation.
// No ML required: pure agronomy (Growing Degree Day accumulation).
// Also tracks GDD state for active planted crops.
//
// Formula: GDD_day = max(0, (T_max + T_min) / 2 - T_base)
// Maturity when: cumulative GDD >= crop.gddToMaturity

const { getWeatherByCoords } = require("./weather.service");

// ── GDD accumulation for a historical period ──────────────────────────────────
// Simulates GDD using sowing date and a climate proxy
const estimateGDDAccumulated = ({ sowingDate, gddBase = 10, avgDailyTemp = 25 }) => {
  if (!sowingDate) return { gdd: 0, daysSinceSowing: 0 };
  const daysSinceSowing = Math.max(
    0,
    Math.floor((Date.now() - new Date(sowingDate).getTime()) / 86400000)
  );
  const dailyGDD = Math.max(0, avgDailyTemp - gddBase);
  const gdd      = Math.round(dailyGDD * daysSinceSowing);
  return { gdd, daysSinceSowing, dailyGDD };
};

// ── Days to maturity from current GDD state ───────────────────────────────────
const daysToMaturity = ({ gddAccumulated, gddToMaturity, gddBase, avgDailyTemp = 25 }) => {
  if (gddAccumulated >= gddToMaturity) return 0;
  const remaining = gddToMaturity - gddAccumulated;
  const dailyGDD  = Math.max(1, avgDailyTemp - gddBase);
  return Math.ceil(remaining / dailyGDD);
};

// ── Water stress index (from irrigation controller output) ────────────────────
// Water-stressed crops may mature 5–15% faster (phenological acceleration)
const applyWaterStressAdjustment = (remainingDays, waterStressIndex = 0) => {
  // waterStressIndex: 0 (none) → 1 (severe)
  const acceleration = 1 - waterStressIndex * 0.12;
  return Math.max(0, Math.round(remainingDays * acceleration));
};

// ── Full harvest window prediction ────────────────────────────────────────────
const predictHarvestWindow = async ({
  sowingDate, crop, cropEconomics, lat, lon, waterStressIndex = 0,
}) => {
  const gddBase      = cropEconomics?.gddBase       || 10;
  const gddToMat     = cropEconomics?.gddToMaturity || 1200;

  // Get current temperature for live GDD computation
  let avgTemp = 25;
  try {
    if (lat && lon) {
      const weather = await getWeatherByCoords(lat, lon);
      avgTemp = weather.temperature || 25;
    }
  } catch (_) { /* non-fatal */ }

  const { gdd, daysSinceSowing, dailyGDD } = estimateGDDAccumulated({
    sowingDate, gddBase, avgDailyTemp: avgTemp,
  });

  const maturityPct     = gddToMat > 0 ? Math.min(100, Math.round((gdd / gddToMat) * 100)) : 100;
  const rawDaysLeft     = daysToMaturity({ gddAccumulated: gdd, gddToMaturity: gddToMat, gddBase, avgDailyTemp: avgTemp });
  const adjDaysLeft     = applyWaterStressAdjustment(rawDaysLeft, waterStressIndex);

  const harvestDateEst  = new Date();
  harvestDateEst.setDate(harvestDateEst.getDate() + adjDaysLeft);

  // Determine DDE activation: when < 14 days to maturity
  const ddeActive       = adjDaysLeft <= 14;
  const ddeApproaching  = adjDaysLeft <= 30;

  return {
    crop,
    sowingDate:      sowingDate ? new Date(sowingDate).toISOString().slice(0, 10) : null,
    daysSinceSowing,
    gddAccumulated:  gdd,
    gddToMaturity:   gddToMat,
    maturityPercent: maturityPct,
    daysToHarvest:   adjDaysLeft,
    estimatedHarvestDate: harvestDateEst.toISOString().slice(0, 10),
    ddeActive,
    ddeApproaching,
    dailyGDD:        Math.round(dailyGDD),
    currentTemp:     avgTemp,
    waterStressIndex,
    status: ddeActive
      ? "🚨 फसल कटाई का समय! Disposal Decision Engine सक्रिय।"
      : ddeApproaching
        ? `⏳ ${adjDaysLeft} दिनों में कटाई — Harvest Planner तैयार करें।`
        : `🌱 खेत में बढ़ रहा है — ${adjDaysLeft} दिन शेष (${maturityPct}% पूर्ण)।`,
  };
};

module.exports = { predictHarvestWindow, estimateGDDAccumulated, daysToMaturity };
