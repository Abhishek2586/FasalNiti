// server.js
// Entry point: connects DB, seeds data, then starts the HTTP server.
// FasalNiti — Unified Price-Aware Decision Framework v3.0
require("dotenv").config();

const app                       = require("./app");
const connectDB                 = require("./config/db");
const { seedMarketData }        = require("./services/market.service");
const { seedCropEconomics }     = require("./services/cropEconomics.service");
const { seedHistoricalPrices }  = require("./services/priceIntelligence.service");

const PORT = process.env.PORT || 5000;

const start = async () => {
  // 1. Connect to MongoDB
  await connectDB();

  // 2. Seed all data collections (no-ops if already populated)
  await seedMarketData();           // existing mandi prices
  await seedCropEconomics();        // FasalNiti: decay/dehydration constants
  await seedHistoricalPrices();     // FasalNiti: 2-yr price history for PIM

  // 3. Start HTTP server
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`\n🌾  FasalNiti API running on http://localhost:${PORT}`);
    console.log(`📋  Health check → http://localhost:${PORT}/health`);
    console.log(`🧠  Engines: PDE (planting-plan) | DDE (harvest-plan) | GADI`);
    console.log(`🌍  Environment  → ${process.env.NODE_ENV || "development"}\n`);
  });

  // Graceful shutdown
  const shutdown = (sig) => {
    console.log(`\n⚠️   ${sig} received — shutting down gracefully…`);
    server.close(() => {
      console.log("✅  HTTP server closed.");
      process.exit(0);
    });
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT",  () => shutdown("SIGINT"));
};

start().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});

// ── Global safety net ─────────────────────────────────────────────────────────
process.on("unhandledRejection", (reason, promise) => {
  console.error("⚠️  Unhandled Rejection at:", promise, "reason:", reason?.message || reason);
  // Do NOT exit — log and continue serving requests
});
process.on("uncaughtException", (err) => {
  console.error("⚠️  Uncaught Exception:", err.message);
  // Do NOT exit for non-fatal errors; exit only on truly fatal ones
  if (err.code === "ERR_INVALID_ARG_TYPE" || err.code === "MODULE_NOT_FOUND") {
    process.exit(1);
  }
});
