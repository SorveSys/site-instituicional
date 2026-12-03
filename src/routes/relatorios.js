var express = require("express");
var router = express.Router();
var relatorioController = require("../controllers/relatorioController");

router.post("/enviar-email", function (req, res) {
    relatorioController.enviarRelatorioPorEmail(req, res);
});

module.exports = router;
