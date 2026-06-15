// controllers/planting.controller.js
// Planting Decision Engine (PDE) — POST /api/planting-plan
// GET  /api/planting-plan/confirm/:id
const { runPDE, confirmSowing } = require("../services/planting.service");
const { getWeatherByCoords }    = require("../services/weather.service");
const { success, validationError, error } = require("../utils/responseHandler");

/**
 * POST /api/planting-plan
 * Body: { N, P, K, ph, rainfall, district, state, fieldAcres, language }
 * Headers: x-latitude, x-longitude, x-state (via location middleware)
 */
const getPlantingPlan = async (req, res) => {
  const { lat, lon, state: headerState } = req.location || {};
  const {
    N, P, K, ph, rainfall,
    district = "", fieldAcres = 1, language = "hi",
  } = req.body;

  const state = req.body.state || headerState || "";

  // Validate soil params
  const missing = ["N", "P", "K", "ph", "rainfall"].filter((k) => req.body[k] == null || req.body[k] === "");
  if (missing.length) return validationError(res, `Missing soil parameters: ${missing.join(", ")}`);

  const soilParams = { N: +N, P: +P, K: +K, ph: +ph, rainfall: +rainfall };
  if (Object.values(soilParams).some(isNaN)) return validationError(res, "All soil values must be numbers.");

  try {
    // Get live weather for temperature/humidity
    let temperature = 25, humidity = 60;
    if (lat && lon) {
      const w = await getWeatherByCoords(lat, lon).catch(() => ({}));
      temperature = w.temperature || temperature;
      humidity    = w.humidity    || humidity;
    }

    const userId = req.user?._id || null;

    const result = await runPDE({
      ...soilParams, temperature, humidity,
      district, state, fieldAcres: +fieldAcres,
      language, userId,
    });

    return success(res, "Planting plan ready — PDI rankings computed", {
      location:   { lat, lon, state, district },
      weather:    { temperature, humidity },
      soil:       soilParams,
      fieldAcres: +fieldAcres,
      ...result,
      gadiWeights:  require("../services/gadi.service").PDI_WEIGHTS,
    });
  } catch (err) {
    console.error("PDE error:", err.message, err.stack);
    return error(res, `Planting plan failed: ${err.message}`, 500);
  }
};

/**
 * POST /api/planting-plan/confirm
 * Body: { recommendationId, chosenCrop }
 */
const confirmPlantingChoice = async (req, res) => {
  const { recommendationId, chosenCrop } = req.body;
  if (!recommendationId || !chosenCrop)
    return validationError(res, "recommendationId and chosenCrop required.");

  try {
    const updated = await confirmSowing(recommendationId, chosenCrop);
    return success(res, `Sowing confirmed for ${chosenCrop}. GDD tracking started.`, {
      recommendationId,
      chosenCrop,
      sowingDate: updated?.sowingDate || new Date().toISOString(),
      message:    "Harvest Planner will activate 14 days before estimated maturity.",
    });
  } catch (err) {
    return error(res, `Confirm sowing failed: ${err.message}`, 500);
  }
};

module.exports = { getPlantingPlan, confirmPlantingChoice };
