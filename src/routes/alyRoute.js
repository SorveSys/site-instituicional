const express = require("express");
const router = express.Router();
const redeController = require("../controllers/alyController");

router.get("/dashboard", redeController.buscarDashboard);

module.exports = router;