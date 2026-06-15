// models/PlantingRecommendation.js
// Stores computed Planting Decision Index (PDI) results per user/session.
// Used to persist sowing choices and start the GDD clock for DDE.
const mongoose = require("mongoose");

const PDIEntrySchema = new mongoose.Schema({
  crop:              { type: String, required: true },
  suitabilityScore:  { type: Number },   // 0–1 from crop suitability RF
  yieldScore:        { type: Number },   // 0–1 normalised expected yield
  priceScore:        { type: Number },   // 0–1 from season-ahead price forecast
  economicsScore:    { type: Number },   // 0–1 from input cost vs expected revenue
  pdi:               { type: Number },   // 0–1 final composite index
  expectedYieldQtl:  { type: Number },   // quintal/acre
  forecastedPrice:   { type: Number },   // ₹/quintal at harvest time
  expectedProfit:    { type: Number },   // ₹/acre net
  profitLow:         { type: Number },
  profitHigh:        { type: Number },
  explanation:       { type: String },
}, { _id: false });

const PlantingRecommendationSchema = new mongoose.Schema(
  {
    userId:      { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    sessionId:   { type: String },
    district:    { type: String, trim: true },
    state:       { type: String, trim: true },
    soilParams:  { type: mongoose.Schema.Types.Mixed },   // { N, P, K, ph, rainfall }
    weather:     { type: mongoose.Schema.Types.Mixed },   // { temp, humidity }
    fieldAcres:  { type: Number, default: 1 },
    rankings:    [PDIEntrySchema],
    chosenCrop:  { type: String, default: null },          // set when farmer confirms sowing
    sowingDate:  { type: Date,   default: null },          // GDD clock starts here
    voiceExplanation: { type: String, default: null },
  },
  { timestamps: true }
);

PlantingRecommendationSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model("PlantingRecommendation", PlantingRecommendationSchema);
