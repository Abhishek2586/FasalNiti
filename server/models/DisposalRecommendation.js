// models/DisposalRecommendation.js
// Stores computed Disposal Decision Index (DDI) results per user/session.
// Tracks sell/store/dehydrate recommendations and final outcome.
const mongoose = require("mongoose");

const DDIActionSchema = new mongoose.Schema({
  action:         { type: String, enum: ["sell_now","store","dehydrate"], required: true },
  mandi:          { type: String },           // recommended market
  waitDays:       { type: Number, default: 0 },
  expectedNetRs:  { type: Number },           // ₹/quintal net of costs/losses
  netLow:         { type: Number },
  netHigh:        { type: Number },
  ddi:            { type: Number },           // 0–1 composite score for this action
  explanation:    { type: String },
}, { _id: false });

const DisposalRecommendationSchema = new mongoose.Schema(
  {
    userId:        { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    sessionId:     { type: String },
    plantingRefId: { type: mongoose.Schema.Types.ObjectId, ref: "PlantingRecommendation" },
    crop:          { type: String, required: true },
    district:      { type: String, trim: true },
    state:         { type: String, trim: true },
    harvestQtl:    { type: Number },           // farmer-reported harvest quantity (quintal)
    gddAccumulated:{ type: Number },           // GDD at time of query
    diseaseSeverity: { type: Number, default: 0 }, // 0–1 from Disease Severity Engine
    diseaseClass:  { type: String, default: null },
    actions:       [DDIActionSchema],          // ranked: best first
    topAction:     { type: String, enum: ["sell_now","store","dehydrate"] },
    voiceExplanation: { type: String, default: null },
    triggeredByDisease: { type: Boolean, default: false },
  },
  { timestamps: true }
);

DisposalRecommendationSchema.index({ userId: 1, createdAt: -1 });
DisposalRecommendationSchema.index({ crop: 1, district: 1 });

module.exports = mongoose.model("DisposalRecommendation", DisposalRecommendationSchema);
