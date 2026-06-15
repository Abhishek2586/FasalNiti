// controllers/crop.controller.js
// HuggingFace Mistral-7B — AI crop recommendation
// Refactored: uses shared cropSuitability.service (also used by PDE)
const axios  = require("axios");
const { getWeatherByCoords }   = require("../services/weather.service");
const { buildLocationContext } = require("../services/location.service");
const { ruleScore }            = require("../services/cropSuitability.service");
const { success, validationError } = require("../utils/responseHandler");



const getCropRecommendation = async (req, res) => {
  const { lat, lon, state } = req.location;
  const { N, P, K, ph, rainfall } = req.body;

  const missing = ["N","P","K","ph","rainfall"].filter((k) => req.body[k] == null || req.body[k] === "");
  if (missing.length) return validationError(res, `Missing fields: ${missing.join(", ")}`);

  const params = { N:+N, P:+P, K:+K, ph:+ph, rain:+rainfall };
  if (Object.values(params).some(isNaN)) return validationError(res, "Sab values numbers honi chahiye.");

  // Live weather fetch — fallback to defaults on error
  let weather = { temperature: 25, humidity: 60, condition: "Clear" };
  try {
    weather = await getWeatherByCoords(lat, lon);
  } catch (err) {
    console.warn("Weather fetch failed in crop rec (using defaults):", err.message);
  }
  params.temp = weather.temperature;
  params.hum  = weather.humidity;

  const locCtx  = buildLocationContext(lat, lon, state);
  const key     = process.env.HUGGINGFACE_API_KEY;
  const ranked  = ruleScore(params);

  let recommended, alternatives, modelUsed, reasoning;

  if (key && key !== "your_huggingface_api_key_here") {
    try {
      const prompt = `You are an expert agronomist for Indian farmers. Based on the soil and weather data below, recommend ONLY ONE best crop name (single word or two words max). Do not explain, just give the crop name.

Soil Data:
- Nitrogen (N): ${N} kg/ha
- Phosphorus (P): ${P} kg/ha
- Potassium (K): ${K} kg/ha
- pH: ${ph}
- Rainfall: ${rainfall} mm/year

Weather (Live):
- Temperature: ${weather.temperature}°C
- Humidity: ${weather.humidity}%

Location:
- State: ${locCtx.state}
- Soil Type: ${locCtx.soil}
- Zone: ${locCtx.zone}

Reply with ONLY the crop name:`;

      const { data } = await axios.post(
        "https://api-inference.huggingface.co/models/mistralai/Mistral-7B-Instruct-v0.2",
        {
          inputs: `[INST] ${prompt} [/INST]`,
          parameters: {
            max_new_tokens:  15,
            temperature:     0.2,
            return_full_text: false,
          },
        },
        {
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          timeout: 30000,
        }
      );

      const aiCrop = data[0]?.generated_text?.trim().split(/[\n,.]/)[0].trim();

      recommended = {
        crop:       aiCrop || ranked[0].crop,
        confidence: "AI Powered",
        method:     "Mistral-7B AI Model",
      };
      alternatives = ranked.slice(0, 4).map((c) => ({
        crop: c.crop, confidence: c.confidence, method: "Rule-based"
      }));
      modelUsed = "mistralai/Mistral-7B-Instruct-v0.2";
      reasoning = `AI ne ${locCtx.state} ki ${locCtx.soil} mitti, ${weather.temperature}°C temperature, aur N:${N}/P:${P}/K:${K} soil values ke basis par ${aiCrop || ranked[0].crop} recommend kiya.`;

    } catch (err) {
      console.warn("AI crop failed, using rules:", err.message);
      recommended  = { crop: ranked[0].crop, confidence: ranked[0].confidence, method: "Rule-based fallback" };
      alternatives = ranked.slice(1, 4).map((c) => ({ crop: c.crop, confidence: c.confidence }));
      modelUsed    = "Rule-based (AI unavailable)";
      reasoning    = `Soil parameters aur weather ke basis par ${ranked[0].crop} sabse suitable hai.`;
    }
  } else {
    recommended  = { crop: ranked[0].crop, confidence: ranked[0].confidence, method: "Rule-based" };
    alternatives = ranked.slice(1, 4).map((c) => ({ crop: c.crop, confidence: c.confidence }));
    modelUsed    = "Rule-based scoring (HuggingFace key add karo AI ke liye)";
    reasoning    = `Soil parameters aur weather ke basis par ${ranked[0].crop} sabse suitable hai.`;
  }

  return success(res, "Crop recommendation ready", {
    location:    { lat, lon, state: locCtx.state, zone: locCtx.zone },
    weather:     { temperature: weather.temperature, humidity: weather.humidity, condition: weather.condition },
    soil:        { N, P, K, ph, rainfall, type: locCtx.soil },
    recommended,
    alternatives,
    reasoning,
    modelUsed,
  });
};

module.exports = { getCropRecommendation };
