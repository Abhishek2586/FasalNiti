// models/HistoricalPrice.js
// Daily mandi price records — ingested from Agmarknet / seeded data.
// Core data source for Price Intelligence Module (PIM).
const mongoose = require("mongoose");

const HistoricalPriceSchema = new mongoose.Schema(
  {
    crop:       { type: String, required: true, trim: true, lowercase: true },
    variety:    { type: String, trim: true, default: "General" },
    market:     { type: String, required: true, trim: true },      // Mandi name
    district:   { type: String, trim: true, default: "" },
    state:      { type: String, required: true, trim: true },
    minPrice:   { type: Number, required: true, min: 0 },          // ₹/quintal
    maxPrice:   { type: Number, required: true, min: 0 },
    modalPrice: { type: Number, required: true, min: 0 },          // Most common trade price
    unit:       { type: String, default: "quintal" },
    date:       { type: Date, required: true, index: true },
    source:     { type: String, default: "seed" },                 // "agmarknet" | "seed" | "manual"
  },
  { timestamps: true }
);

// Primary query index: district + crop + date (DDE/PDE lookups)
HistoricalPriceSchema.index({ district: 1, crop: 1, date: -1 });
HistoricalPriceSchema.index({ state: 1, crop: 1, date: -1 });
HistoricalPriceSchema.index({ crop: 1, date: -1 });

module.exports = mongoose.model("HistoricalPrice", HistoricalPriceSchema);
