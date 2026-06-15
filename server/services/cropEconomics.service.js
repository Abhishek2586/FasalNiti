// services/cropEconomics.service.js
// Seeds and retrieves CropEconomicsConstants.
// Data derived from: ICAR-CIPHET (2015), NABCONS (2022), MSME-DI, FAO.
const CropEconomicsConstants = require("../models/CropEconomicsConstants");

// ── Literature-derived seed constants ─────────────────────────────────────────
// decayRatePerDay: % modal-price loss per day after harvest
// weightLossRatio: fresh→dried weight fraction (0.10 = 10% of original weight remains)
// driedPriceMultiplier: dried price / fresh price (typical market ratio)
// inputCostPerAcre: ₹ seeds + fertiliser + labour (all-in average, India 2023-24)
// typicalYieldQtlPerAcre: quintal/acre national/state average
const ECONOMICS_SEED = [
  {
    crop: "onion", decayRatePerDay: 2.5, maxStorageDays: 60,
    canDehydrate: true,  processingCostPerKg: 8, weightLossRatio: 0.08, driedPriceMultiplier: 6.0,
    inputCostPerAcre: 22000, typicalYieldQtlPerAcre: 80,
    gddBase: 7, gddToMaturity: 900,
    source: "ICAR-CIPHET 2015 + NABCONS 2022", notes: "High price volatility; dehydration value very high"
  },
  {
    crop: "tomato", decayRatePerDay: 4.0, maxStorageDays: 14,
    canDehydrate: true,  processingCostPerKg: 10, weightLossRatio: 0.06, driedPriceMultiplier: 8.0,
    inputCostPerAcre: 28000, typicalYieldQtlPerAcre: 100,
    gddBase: 10, gddToMaturity: 800,
    source: "ICAR-CIPHET 2015", notes: "Very high perishability — early harvest trigger important"
  },
  {
    crop: "potato", decayRatePerDay: 1.2, maxStorageDays: 120,
    canDehydrate: false, processingCostPerKg: 0, weightLossRatio: 0, driedPriceMultiplier: 1,
    inputCostPerAcre: 35000, typicalYieldQtlPerAcre: 100,
    gddBase: 7, gddToMaturity: 1100,
    source: "ICAR-CIPHET 2015", notes: "Cold-storage viable; store signal valuable"
  },
  {
    crop: "wheat", decayRatePerDay: 0.1, maxStorageDays: 365,
    canDehydrate: false, processingCostPerKg: 0, weightLossRatio: 0, driedPriceMultiplier: 1,
    inputCostPerAcre: 18000, typicalYieldQtlPerAcre: 18,
    gddBase: 0, gddToMaturity: 1600,
    source: "ICAR-CIPHET 2015 + FAO", notes: "Low perishability; MSP floor important in DDE"
  },
  {
    crop: "soybean", decayRatePerDay: 0.15, maxStorageDays: 180,
    canDehydrate: false, processingCostPerKg: 0, weightLossRatio: 0, driedPriceMultiplier: 1,
    inputCostPerAcre: 8000, typicalYieldQtlPerAcre: 8,
    gddBase: 10, gddToMaturity: 1400,
    source: "NABCONS 2022", notes: "Low perishability; price volatility high"
  },
  {
    crop: "rice", decayRatePerDay: 0.2, maxStorageDays: 180,
    canDehydrate: false, processingCostPerKg: 0, weightLossRatio: 0, driedPriceMultiplier: 1,
    inputCostPerAcre: 20000, typicalYieldQtlPerAcre: 20,
    gddBase: 10, gddToMaturity: 1200,
    source: "ICAR-CIPHET 2015", notes: "MSP procurement important; storage 6mo"
  },
  {
    crop: "maize", decayRatePerDay: 0.3, maxStorageDays: 90,
    canDehydrate: false, processingCostPerKg: 0, weightLossRatio: 0, driedPriceMultiplier: 1,
    inputCostPerAcre: 10000, typicalYieldQtlPerAcre: 25,
    gddBase: 10, gddToMaturity: 1100,
    source: "ICAR-CIPHET 2015", notes: ""
  },
  {
    crop: "cotton", decayRatePerDay: 0.05, maxStorageDays: 365,
    canDehydrate: false, processingCostPerKg: 0, weightLossRatio: 0, driedPriceMultiplier: 1,
    inputCostPerAcre: 25000, typicalYieldQtlPerAcre: 6,
    gddBase: 15, gddToMaturity: 2000,
    source: "NABCONS 2022", notes: "Long season; lint quality degrades in rain"
  },
  {
    crop: "mustard", decayRatePerDay: 0.1, maxStorageDays: 270,
    canDehydrate: false, processingCostPerKg: 0, weightLossRatio: 0, driedPriceMultiplier: 1,
    inputCostPerAcre: 7000, typicalYieldQtlPerAcre: 7,
    gddBase: 0, gddToMaturity: 1000,
    source: "FAO + NABCONS", notes: "Rabi crop; good storage"
  },
  {
    crop: "chickpea", decayRatePerDay: 0.1, maxStorageDays: 365,
    canDehydrate: false, processingCostPerKg: 0, weightLossRatio: 0, driedPriceMultiplier: 1,
    inputCostPerAcre: 7000, typicalYieldQtlPerAcre: 6,
    gddBase: 0, gddToMaturity: 1200,
    source: "ICAR-CIPHET 2015", notes: "Excellent storage; MSP relevant"
  },
  {
    crop: "groundnut", decayRatePerDay: 0.5, maxStorageDays: 90,
    canDehydrate: false, processingCostPerKg: 0, weightLossRatio: 0, driedPriceMultiplier: 1,
    inputCostPerAcre: 15000, typicalYieldQtlPerAcre: 12,
    gddBase: 15, gddToMaturity: 1400,
    source: "ICAR-CIPHET 2015", notes: "Aflatoxin risk in damp storage"
  },
  {
    crop: "sugarcane", decayRatePerDay: 1.5, maxStorageDays: 7,
    canDehydrate: false, processingCostPerKg: 0, weightLossRatio: 0, driedPriceMultiplier: 1,
    inputCostPerAcre: 30000, typicalYieldQtlPerAcre: 350,
    gddBase: 10, gddToMaturity: 3500,
    source: "ICAR-CIPHET 2015", notes: "Must go to crusher immediately; no store option"
  },
  {
    crop: "banana", decayRatePerDay: 5.0, maxStorageDays: 10,
    canDehydrate: true,  processingCostPerKg: 12, weightLossRatio: 0.25, driedPriceMultiplier: 4.0,
    inputCostPerAcre: 40000, typicalYieldQtlPerAcre: 200,
    gddBase: 20, gddToMaturity: 2500,
    source: "ICAR-CIPHET 2015", notes: "Very high perishability; dehydration (chips) viable"
  },
];

/** Seed if empty */
const seedCropEconomics = async () => {
  if (global.MONGO_CONNECTED === false) return;
  try {
    const count = await CropEconomicsConstants.countDocuments();
    if (count === 0) {
      await CropEconomicsConstants.insertMany(ECONOMICS_SEED, { ordered: false });
      console.log(`🌾  Seeded ${ECONOMICS_SEED.length} crop economics constants`);
    }
  } catch (e) {
    console.warn("CropEconomics seed warn:", e.message);
  }
};

/** Get constants for one crop (case-insensitive). Returns in-memory default if not in DB. */
const getEconomicsForCrop = async (cropName) => {
  const name = cropName.toLowerCase().trim();
  if (global.MONGO_CONNECTED !== false) {
    const doc = await CropEconomicsConstants.findOne({ crop: name }).lean();
    if (doc) return doc;
  }
  return ECONOMICS_SEED.find((d) => d.crop === name) || ECONOMICS_SEED[0];
};

/** Get all constants (for PDE batch) */
const getAllEconomics = async () => {
  if (global.MONGO_CONNECTED !== false) {
    const docs = await CropEconomicsConstants.find().lean();
    if (docs.length) return docs;
  }
  return ECONOMICS_SEED;
};

module.exports = { seedCropEconomics, getEconomicsForCrop, getAllEconomics, ECONOMICS_SEED };
