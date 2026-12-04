var express = require("express");
var router = express.Router();

var monitoramentoController = require("../controllers/monitoramentoController");
var executivaController = require("../controllers/executivaController");
var historicoSazonalController = require("../controllers/historicoSazonalController");
var escopoUsuario = require("../utils/escopoUsuario");

router.get("/overview", function (req, res) {
    monitoramentoController.obterOverview(req, res);
});

router.get("/alertas", function (req, res) {
    monitoramentoController.listarAlertas(req, res);
});

router.get("/dashboard", function (req, res) {
    monitoramentoController.obterDashboard(req, res);
});

router.get("/dashboard/:idServidor", function (req, res) {
    monitoramentoController.obterDashboard(req, res);
});

router.get("/executiva/resumo", escopoUsuario.exigirUsuarioAutenticado, function (req, res) {
    executivaController.obterResumo(req, res);
});

router.get("/executiva/ranking", escopoUsuario.exigirUsuarioAutenticado, function (req, res) {
    executivaController.listarRankingCompleto(req, res);
});

router.get("/executiva/sla", escopoUsuario.exigirUsuarioAutenticado, function (req, res) {
    executivaController.obterHistoricoSla(req, res);
});

router.get("/executiva/historico-sazonal", escopoUsuario.exigirUsuarioAutenticado, function (req, res) {
    historicoSazonalController.obterHistoricoSazonal(req, res);
});

module.exports = router;
