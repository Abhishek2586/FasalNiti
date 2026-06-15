// models/PriceForecast.js
// Cached outputs of the Price Intelligence Module (Prophet / seasonal-naive).
// TTL: 24h. Serves both PDE (season-ahead) and DDE (short-horizon) forecasts.
const mongoose = require("mongoose");

const ForecastPointSchema = new mongoose.Schema({
  date:       { type: Date,   required: true },
  price:      { type: Number, required: true }, // ₹/quintal (modal)
  priceLow:   { type: Number },                 // confidence lower bound
  priceHigh:  { type: Number },                 // confidence upper bound
}, { _id: false });

const PriceForecastSchema = new mongoose.Schema(
  {
    crop:      { type: String, required: true, trim: true, lowercase: true },
    district:  { type: String, trim: true, default: "" },
    state:     { type: String, trim: true, default: "" },
    horizon:   { type: String, enum: ["short", "seasonal"], required: true },
    // short    → 2–6 week ahead (for DDE)
    // seasonal → next-season peak estimate (for PDE)
    method:    { type: String, default: "seasonal_naive" }, // "prophet" | "seasonal_naive" | "moving_avg"
    forecasts: [ForecastPointSchema],
    generatedAt: { type: Date, default: Date.now },
    expiresAt:   { type: Date, index: { expires: 0 } },   // TTL index
  },
  { timestamps: true }
);

PriceForecastSchema.index({ crop: 1, district: 1, horizon: 1, expiresAt: 1 });

module.exports = mongoose.model("PriceForecast", PriceForecastSchema);
