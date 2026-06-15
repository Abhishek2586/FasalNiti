// services/priceIntelligence.service.js
// Price Intelligence Module (PIM) — dual-horizon forecasting.
// Baseline: seasonal-naive + moving-average (no external deps needed).
// Advanced: wraps Python ML microservice (Prophet) when ML_SERVICE_URL is set.
//
// Serves:
//   • short  horizon (2–6 wk ahead) → DDE / Disposal Decision Engine
//   • seasonal horizon (next harvest) → PDE / Planting Decision Engine

const axios              = require("axios");
const HistoricalPrice    = require("../models/HistoricalPrice");
const PriceForecast      = require("../models/PriceForecast");
const { ECONOMICS_SEED } = require("./cropEconomics.service");

const ML_SERVICE = process.env.ML_SERVICE_URL || null; // e.g. http://localhost:8000

// ── Historical price seed (2-year simulated Agmarknet data) ──────────────────
// Covers 4 crops × 2 districts with realistic seasonal patterns
const buildHistoricalSeed = () => {
  const records = [];
  const today   = new Date();
  const crops = [
    {
      crop:"onion", district:"Nashik", state:"Maharashtra",
      market:"Lasalgaon Mandi", basePrice:1200, amplitude:600, phase:0,
    },
    {
      crop:"onion", district:"Pune", state:"Maharashtra",
      market:"Pune Mandi", basePrice:1100, amplitude:500, phase:0.1,
    },
    {
      crop:"tomato", district:"Nashik", state:"Maharashtra",
      market:"Nashik Mandi", basePrice:1500, amplitude:800, phase:1,
    },
    {
      crop:"soybean", district:"Latur", state:"Maharashtra",
      market:"Latur Mandi", basePrice:4200, amplitude:400, phase:2,
    },
    {
      crop:"wheat", district:"Indore", state:"Madhya Pradesh",
      market:"Indore Mandi", basePrice:2200, amplitude:150, phase:0.5,
    },
    {
      crop:"potato", district:"Agra", state:"Uttar Pradesh",
      market:"Agra Mandi", basePrice:900, amplitude:300, phase:3,
    },
  ];

  // Generate 700 days of daily records per crop/district
  for (const c of crops) {
    for (let d = 700; d >= 0; d--) {
      const date  = new Date(today);
      date.setDate(today.getDate() - d);
      const t     = d / 365;
      // Seasonal sinusoidal price + trend + noise
      const seasonal = c.amplitude * Math.sin(2 * Math.PI * t + c.phase);
      const noise    = (Math.random() - 0.5) * c.amplitude * 0.2;
      const modal    = Math.max(200, Math.round(c.basePrice + seasonal + noise));
      records.push({
        crop:       c.crop,
        variety:    "Mixed",
        market:     c.market,
        district:   c.district,
        state:      c.state,
        minPrice:   Math.max(100, Math.round(modal * 0.85)),
        maxPrice:   Math.round(modal * 1.15),
        modalPrice: modal,
        date,
        source:     "seed",
      });
    }
  }
  return records;
};

/** Seed HistoricalPrices if empty */
const seedHistoricalPrices = async () => {
  if (global.MONGO_CONNECTED === false) return;
  try {
    const count = await HistoricalPrice.countDocuments();
    if (count < 100) {
      const records = buildHistoricalSeed();
      await HistoricalPrice.insertMany(records, { ordered: false });
      console.log(`📈  Seeded ${records.length} historical price records`);
    }
  } catch (e) {
    console.warn("HistoricalPrice seed warn:", e.message);
  }
};

// ── Seasonal-naive baseline forecast ─────────────────────────────────────────
const seasonalNaiveForecast = (historicalData, daysAhead, currentModalPrice) => {
  const today      = new Date();
  const forecasts  = [];
  const prices     = historicalData.map((d) => d.modalPrice);
  const n          = prices.length;

  // Rolling 30-day mean and std for confidence intervals
  const recent30 = prices.slice(-30);
  const mean30   = recent30.reduce((a, b) => a + b, 0) / (recent30.length || 1);
  const std30    = Math.sqrt(recent30.reduce((s, p) => s + (p - mean30) ** 2, 0) / (recent30.length || 1));

  // Seasonal pattern: compare same-week-last-year
  const safeBase = currentModalPrice || mean30 || 1000;
  for (let i = 1; i <= daysAhead; i++) {
    const futureDate   = new Date(today);
    futureDate.setDate(today.getDate() + i);
    const yearAgoIdx   = n - 365 + i;
    const yearAgoPrice = yearAgoIdx >= 0 ? (prices[yearAgoIdx] || safeBase) : safeBase;
    // Blend last-year pattern with recent trend
    const recentTrend  = n >= 14 ? (prices[n - 1] - prices[n - 14]) / 14 : 0;
    const forecast     = Math.max(100, Math.round(yearAgoPrice + recentTrend * i * 0.5));
    forecasts.push({
      date:      futureDate,
      price:     forecast,
      priceLow:  Math.max(100, Math.round(forecast - 1.5 * std30)),
      priceHigh: Math.round(forecast + 1.5 * std30),
    });
  }
  return forecasts;
};

// ── Seasonal peak for PDE (season-ahead) ─────────────────────────────────────
const seasonalPeakForecast = (historicalData, crop) => {
  const prices = historicalData.map((d) => d.modalPrice);
  const n      = prices.length;
  if (n < 30) return { price: prices[n - 1] || 1000, priceLow: 800, priceHigh: 1200 };

  // Find seasonal peak in last 365 days
  const last365 = prices.slice(-365);
  const peak    = Math.max(...last365);
  const avg     = last365.reduce((a, b) => a + b, 0) / last365.length;
  const std     = Math.sqrt(last365.reduce((s, p) => s + (p - avg) ** 2, 0) / last365.length);

  return {
    price:     Math.round(avg * 1.05),   // slight upward bias (historical average inflation)
    priceLow:  Math.max(100, Math.round(avg - 1.0 * std)),
    priceHigh: Math.round(avg + 1.5 * std),
    peakObserved: Math.round(peak),
  };
};

// ── Main entry: get or compute forecast ──────────────────────────────────────
const getForecast = async ({ crop, district = "", state = "", horizon = "short" }) => {
  const cropLower = crop.toLowerCase().trim();

  // 1. Check cache (MongoDB)
  if (global.MONGO_CONNECTED !== false) {
    const cached = await PriceForecast.findOne({
      crop: cropLower, district, horizon,
      expiresAt: { $gt: new Date() },
    }).lean();
    if (cached) return { ...cached, fromCache: true };
  }

  // 2. Try ML microservice (Prophet)
  if (ML_SERVICE) {
    try {
      const { data } = await axios.post(`${ML_SERVICE}/price-forecast`, {
        crop: cropLower, district, state, horizon,
      }, { timeout: 10000 });
      if (data?.forecasts?.length) return { forecasts: data.forecasts, method: "prophet", fromCache: false };
    } catch (e) {
      console.warn("ML microservice unavailable, using baseline:", e.message);
    }
  }

  // 3. Baseline seasonal-naive
  let history = [];
  if (global.MONGO_CONNECTED !== false) {
    history = await HistoricalPrice.find({
      crop: cropLower,
      $or: [{ district: new RegExp(district, "i") }, { state: new RegExp(state, "i") }],
    }).sort({ date: 1 }).lean();
  }
  if (!history.length) {
    // Use in-memory seed as fallback
    const { buildHistoricalSeed: _ } = require("./priceIntelligence.service");
    history = buildHistoricalSeed().filter((r) => r.crop === cropLower).sort((a, b) => a.date - b.date);
  }

  const currentPrice = history.length ? history[history.length - 1].modalPrice : 1000;
  const daysAhead    = horizon === "short" ? 42 : 180;

  let forecasts;
  if (horizon === "seasonal") {
    const peak     = seasonalPeakForecast(history, cropLower);
    // Return single seasonal estimate as one forecast point (6 months out)
    const futureDate = new Date(); futureDate.setDate(futureDate.getDate() + 150);
    forecasts = [{ date: futureDate, price: peak.price, priceLow: peak.priceLow, priceHigh: peak.priceHigh }];
  } else {
    forecasts = seasonalNaiveForecast(history, daysAhead, currentPrice);
  }

  const result = { crop: cropLower, district, state, horizon, forecasts, method: "seasonal_naive", fromCache: false };

  // Cache result
  if (global.MONGO_CONNECTED !== false) {
    const expiresAt = new Date(); expiresAt.setHours(expiresAt.getHours() + 24);
    await PriceForecast.create({ ...result, generatedAt: new Date(), expiresAt }).catch(() => {});
  }

  return result;
};

/** Get current (latest) mandi price for a crop in a district/state */
const getCurrentPrice = async ({ crop, district = "", state = "" }) => {
  const cropLower = crop.toLowerCase().trim();
  if (global.MONGO_CONNECTED !== false) {
    const rec = await HistoricalPrice.findOne({
      crop: cropLower,
      $or: [
        { district: new RegExp(district, "i") },
        { state: new RegExp(state, "i") },
      ],
    }).sort({ date: -1 }).lean();
    if (rec) return rec.modalPrice;
  }
  // Fallback from seed
  const all = buildHistoricalSeed().filter((r) => r.crop === cropLower);
  if (all.length) return all[all.length - 1].modalPrice;
  return 1000;
};

module.exports = { seedHistoricalPrices, getForecast, getCurrentPrice, buildHistoricalSeed };
