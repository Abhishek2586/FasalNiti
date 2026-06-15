// controllers/harvest.controller.js
// Disposal Decision Engine (DDE) — POST /api/harvest-plan
// GET  /api/price-forecast
const { runDDE }     = require("../services/harvest.service");
const { getForecast, getCurrentPrice } = require("../services/priceIntelligence.service");
const { success, validationError, error } = require("../utils/responseHandler");

/**
 * POST /api/harvest-plan
 * Body: { crop, district, state, harvestQtl, diseaseSeverity, diseaseClass,
 *         plantingRefId, sowingDate, waterStressIndex, language }
 * Headers: x-latitude, x-longitude, x-state
 */
const getHarvestPlan = async (req, res) => {
  const { lat, lon, state: headerState } = req.location || {};
  const {
    crop, district = "", harvestQtl = 10,
    diseaseSeverity = 0, diseaseClass = null,
    plantingRefId = null, sowingDate = null,
    waterStressIndex = 0, language = "hi",
  } = req.body;

  const state = req.body.state || headerState || "";

  if (!crop) return validationError(res, "crop is required (e.g. onion, wheat, tomato).");

  try {
    const userId = req.user?._id || null;
    const result = await runDDE({
      crop, district, state, lat, lon,
      harvestQtl: +harvestQtl,
      diseaseSeverity: Math.min(1, Math.max(0, +diseaseSeverity || 0)),
      diseaseClass, plantingRefId, sowingDate,
      waterStressIndex: +waterStressIndex || 0,
      language, userId,
    });

    return success(res, "Harvest plan ready — DDI disposal rankings computed", {
      location: { lat, lon, state, district },
      ...result,
      gadiWeights: require("../services/gadi.service").DDI_WEIGHTS,
    });
  } catch (err) {
    console.error("DDE error:", err.message, err.stack);
    return error(res, `Harvest plan failed: ${err.message}`, 500);
  }
};

/**
 * GET /api/price-forecast?crop=&district=&state=&horizon=short|seasonal
 */
const getPriceForecast = async (req, res) => {
  const { crop, district = "", state = "", horizon = "short" } = req.query;
  if (!crop) return validationError(res, "crop query param required.");

  try {
    const forecast     = await getForecast({ crop, district, state, horizon });
    const currentPrice = await getCurrentPrice({ crop, district, state }).catch(() => null);
    return success(res, "Price forecast ready", { crop, district, state, horizon, currentPrice, ...forecast });
  } catch (err) {
    return error(res, `Price forecast failed: ${err.message}`, 500);
  }
};

module.exports = { getHarvestPlan, getPriceForecast };
