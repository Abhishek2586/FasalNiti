// routes/planting.routes.js
const express    = require("express");
const router     = express.Router();
const { optionalLocation } = require("../middleware/location.middleware");
const { getPlantingPlan, confirmPlantingChoice } = require("../controllers/planting.controller");

// POST /api/planting-plan  — Run PDE, get PDI rankings
router.post("/", optionalLocation, getPlantingPlan);

// POST /api/planting-plan/confirm  — Record sowing choice, start GDD clock
router.post("/confirm", confirmPlantingChoice);

module.exports = router;
