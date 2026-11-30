// routes/redeRoutes.js
const express = require("express");
const router = express.Router();
const redeController = require("../controllers/redeController");

router.get("/dashboard", redeController.obterDashboardRede);

module.exports = router;