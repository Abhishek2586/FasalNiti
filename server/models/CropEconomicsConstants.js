// models/CropEconomicsConstants.js
// Per-crop economics constants used by the Disposal Decision Engine (DDE).
// Sources: ICAR-CIPHET (2015), NABCONS (2022), MSME-DI project profiles.
// These are literature-derived defaults — can be overridden via admin API.
const mongoose = require("mongoose");

const CropEconomicsSchema = new mongoose.Schema(
  {
    crop:             { type: String, required: true, trim: true, lowercase: true, unique: true },
    // ── Perishability ─────────────────────────────────────────────────────────
    decayRatePerDay:  { type: Number, required: true },  // % quality/value loss per day post-harvest
    maxStorageDays:   { type: Number, default: 30 },     // after which crop is unsaleable
    // ── Dehydration / Processing Economics ───────────────────────────────────
    canDehydrate:     { type: Boolean, default: false },
    processingCostPerKg: { type: Number, default: 0 },  // ₹/kg (electricity, labour, packaging)
    weightLossRatio:  { type: Number, default: 0 },     // fraction: dried weight / fresh weight (e.g. 0.10)
    driedPriceMultiplier: { type: Number, default: 1 }, // dried modal price / fresh modal price
    // ── Input Cost (for PDI / PDE) ────────────────────────────────────────────
    inputCostPerAcre: { type: Number, default: 15000 }, // ₹/acre seeds + fertiliser + labour
    typicalYieldQtlPerAcre: { type: Number, default: 10 }, // quintal/acre — baseline for PDI
    // ── Growing Degree Days (for Harvest Window Predictor) ───────────────────
    gddBase:          { type: Number, default: 10 },    // °C base temp for GDD accumulation
    gddToMaturity:    { type: Number, default: 1200 },  // cumulative GDD to physiological maturity
    // ── Metadata ─────────────────────────────────────────────────────────────
    source:           { type: String, default: "ICAR-CIPHET 2015" },
    notes:            { type: String, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("CropEconomicsConstants", CropEconomicsSchema);
