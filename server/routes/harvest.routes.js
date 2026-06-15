// routes/harvest.routes.js
const express    = require("express");
const router     = express.Router();
const { optionalLocation } = require("../middleware/location.middleware");
const { getHarvestPlan, getPriceForecast } = require("../controllers/harvest.controller");

// POST /api/harvest-plan  — Run DDE, get DDI disposal rankings
router.post("/", optionalLocation, getHarvestPlan);

// GET  /api/harvest-plan/price-forecast — Returns cached price forecast
router.get("/price-forecast", getPriceForecast);

module.exports = router;
