const express = require("express");
const router = express.Router();
const redeController = require("../controllers/alyController");

router.get("/dashboard", redeController.buscarDashboard);
router.get("/relatorio", redeController.gerarRelatorio);
router.post("/relatorio", redeController.gerarRelatorio);

module.exports = router;