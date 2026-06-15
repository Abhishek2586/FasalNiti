// services/harvest.service.js
// Orchestrates the Disposal Decision Engine (DDE).
// Combines: harvest window prediction + short-horizon price forecast (PIM)
//           + crop economics + disease severity → DDI via GADI.

const { getEconomicsForCrop }  = require("./cropEconomics.service");
const { getForecast,
        getCurrentPrice }       = require("./priceIntelligence.service");
const { compute_ddi }          = require("./gadi.service");
const { predictHarvestWindow } = require("./harvestWindow.service");
const { textToSpeech }         = require("./bhashini.service");
const DisposalRecommendation   = require("../models/DisposalRecommendation");
const PlantingRecommendation   = require("../models/PlantingRecommendation");
const { getMarketPrices }      = require("./market.service");

/**
 * Run the full DDE pipeline.
 * @param {Object} params
 *   { crop, district, state, lat, lon, harvestQtl, diseaseSeverity, diseaseClass,
 *     plantingRefId, sowingDate, waterStressIndex, language, userId }
 * @returns {{ harvestWindow, priceOutlook, actions, topAction, voiceExplanation }}
 */
const runDDE = async ({
  crop, district = "", state = "", lat, lon,
  harvestQtl = 10, diseaseSeverity = 0, diseaseClass = null,
  plantingRefId = null, sowingDate = null, waterStressIndex = 0,
  language = "hi", userId = null,
}) => {
  const cropLower = (crop || "wheat").toLowerCase().trim();

  // ── Step 1: Crop Economics Constants ────────────────────────────────────────
  const economics = await getEconomicsForCrop(cropLower);

  // ── Step 2: Harvest Window (GDD) ────────────────────────────────────────────
  // Get sowing date from planting recommendation if not provided
  let effectiveSowingDate = sowingDate;
  if (!effectiveSowingDate && plantingRefId && global.MONGO_CONNECTED !== false) {
    try {
      const rec = await PlantingRecommendation.findById(plantingRefId).lean();
      effectiveSowingDate = rec?.sowingDate || null;
    } catch (_) {}
  }

  const harvestWindow = await predictHarvestWindow({
    sowingDate: effectiveSowingDate, crop: cropLower, cropEconomics: economics,
    lat, lon, waterStressIndex,
  }).catch(() => ({
    gddAccumulated: 1200, maturityPercent: 100, daysToHarvest: 0, ddeActive: true, status: "Ready for harvest."
  }));

  // ── Step 3: Short-Horizon Price Forecast ─────────────────────────────────────
  const priceForecastData = await getForecast({ crop: cropLower, district, state, horizon: "short" })
    .catch(() => ({ forecasts: [] }));
  const shortForecast = priceForecastData.forecasts || [];

  // ── Step 4: Current Price from Mandi Data ────────────────────────────────────
  const currentPrice = await getCurrentPrice({ crop: cropLower, district, state }).catch(() => 1000);

  // ── Step 5: Nearby Mandis ────────────────────────────────────────────────────
  const rawMandis  = await getMarketPrices({ crop: cropLower, state }).catch(() => []);
  const nearbyMandis = rawMandis.slice(0, 5).map((m) => ({
    name:  m.market,
    price: m.modalPrice,
    state: m.state,
    trend: m.trend,
  }));

  // ── Step 6: GADI → DDI ───────────────────────────────────────────────────────
  const { actions, topAction } = compute_ddi({
    crop: cropLower, harvestQtl, currentPrice, shortForecast, economics,
    gddAccumulated:  harvestWindow.gddAccumulated  || 0,
    gddToMaturity:   economics.gddToMaturity        || 1200,
    diseaseSeverity, nearbyMandis,
  });

  // ── Step 7: Price Outlook Summary ────────────────────────────────────────────
  const peek7  = shortForecast.slice(0, 7).map((f) => f.price).filter(Boolean);
  const peek14 = shortForecast.slice(0, 14).map((f) => f.price).filter(Boolean);
  const priceOutlook = {
    today:         Math.round(currentPrice),
    in7days:       peek7.length  ? Math.round(peek7[peek7.length - 1])   : Math.round(currentPrice),
    in14days:      peek14.length ? Math.round(peek14[peek14.length - 1]) : Math.round(currentPrice),
    trend:         peek7.length && peek7[peek7.length - 1] > currentPrice ? "up" : "down",
    forecastMethod: priceForecastData.method || "seasonal_naive",
    nearbyMandis,
  };

  // ── Step 8: Voice Explanation ────────────────────────────────────────────────
  const topAction_ = actions[0];
  const voiceText  = topAction_
    ? `${cropLower} ke liye sabse acchi salah: ${topAction_.action === "sell_now" ? "aaj bech do" : topAction_.action === "store" ? `${topAction_.waitDays} din ruko phir becho` : "sukhao aur phir becho"}. ` +
      topAction_.explanation
    : "Koi salah nahi mili.";

  let voiceAudioB64 = null;
  try { voiceAudioB64 = await textToSpeech(voiceText, language); } catch (_) {}

  // ── Step 9: Persist ──────────────────────────────────────────────────────────
  let savedId = null;
  if (global.MONGO_CONNECTED !== false) {
    try {
      const rec = await DisposalRecommendation.create({
        userId, plantingRefId, crop: cropLower, district, state,
        harvestQtl, gddAccumulated: harvestWindow.gddAccumulated || 0,
        diseaseSeverity, diseaseClass, actions, topAction,
        voiceExplanation: topAction_?.explanation || null,
        triggeredByDisease: diseaseSeverity > 0.5,
      });
      savedId = rec._id;
    } catch (_) {}
  }

  return {
    crop:               cropLower,
    harvestWindow,
    priceOutlook,
    actions,
    topAction,
    voiceExplanation:   topAction_?.explanation || null,
    voiceAudioB64,
    diseaseSeverity,
    triggeredByDisease: diseaseSeverity > 0.5,
    recommendationId:   savedId,
  };
};

module.exports = { runDDE };
