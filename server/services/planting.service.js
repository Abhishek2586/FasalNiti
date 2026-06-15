// services/planting.service.js
// Orchestrates the Planting Decision Engine (PDE).
// Combines: crop suitability (existing RF logic) + yield estimates +
//           season-ahead price forecast (PIM) + economics → PDI via GADI.

const { ruleScore }            = require("./cropSuitability.service");
const { getAllEconomics }       = require("./cropEconomics.service");
const { getForecast }          = require("./priceIntelligence.service");
const { compute_pdi }          = require("./gadi.service");
const { textToSpeech }         = require("./bhashini.service");
const PlantingRecommendation   = require("../models/PlantingRecommendation");

/**
 * Run the full PDE pipeline.
 * @param {Object} params
 *   { N, P, K, ph, rainfall, temperature, humidity, district, state, fieldAcres, language, userId }
 * @returns {{ rankings, harvestWindow, voiceExplanation }}
 */
const runPDE = async ({
  N, P, K, ph, rainfall, temperature, humidity,
  district = "", state = "", fieldAcres = 1,
  language = "hi", userId = null,
}) => {
  // ── Step 1: Crop Suitability Scoring (existing logic, repurposed) ───────────
  const suitabilityRanked = ruleScore({ N: +N, P: +P, K: +K, ph: +ph, rain: +rainfall, temp: temperature, hum: humidity });
  // Take top 6 crops for PDE ranking
  const topCrops = suitabilityRanked.slice(0, 6).map((r) => ({
    crop:             r.crop.toLowerCase(),
    suitabilityScore: r.score / 7, // normalise 0-7 → 0-1
  }));

  // ── Step 2: Crop Economics Constants ────────────────────────────────────────
  const allEconomics = await getAllEconomics();
  const relevantEcon = allEconomics.filter((e) =>
    topCrops.some((c) => c.crop === e.crop)
  );

  // ── Step 3: Season-ahead Price Forecasts for each crop ───────────────────────
  const priceForecasts = await Promise.all(
    topCrops.map(async (c) => {
      try {
        const forecast = await getForecast({ crop: c.crop, district, state, horizon: "seasonal" });
        return { crop: c.crop, forecasts: forecast.forecasts };
      } catch (_) {
        return { crop: c.crop, forecasts: [{ price: 1500, priceLow: 1000, priceHigh: 2000 }] };
      }
    })
  );

  // ── Step 4: GADI → PDI Rankings ─────────────────────────────────────────────
  const rankings = compute_pdi({ crops: topCrops, economics: relevantEcon, priceForecasts, fieldAcres });

  // ── Step 5: Voice Explanation (top recommendation) ──────────────────────────
  const top       = rankings[0];
  const voiceText = top
    ? `${top.crop} ke liye PDI score ${top.pdiPercent} hai. Ek acre mein anumaanik laabh: rupaye ${top.expectedProfit}.` + top.explanation
    : "Koi recommendation nahi mili.";

  let voiceAudioB64 = null;
  try { voiceAudioB64 = await textToSpeech(top?.explanation || voiceText, language); } catch (_) {}

  // ── Step 6: Persist ──────────────────────────────────────────────────────────
  let savedId = null;
  if (global.MONGO_CONNECTED !== false) {
    try {
      const rec = await PlantingRecommendation.create({
        userId, district, state,
        soilParams: { N, P, K, ph, rainfall },
        weather:    { temp: temperature, humidity },
        fieldAcres, rankings,
        voiceExplanation: top?.explanation || null,
      });
      savedId = rec._id;
    } catch (_) {}
  }

  return { rankings, voiceExplanation: top?.explanation || null, voiceAudioB64, recommendationId: savedId };
};

/** Confirm sowing choice — starts GDD clock */
const confirmSowing = async (recommendationId, chosenCrop) => {
  if (!recommendationId || global.MONGO_CONNECTED === false) return null;
  return PlantingRecommendation.findByIdAndUpdate(
    recommendationId,
    { chosenCrop: chosenCrop.toLowerCase(), sowingDate: new Date() },
    { new: true }
  );
};

module.exports = { runPDE, confirmSowing };
