var express = require("express");
var router = express.Router();
var diagnosticoController = require("../controllers/diagnosticoController");

// Rotas da API de Diagnóstico de Servidores (Dashboard Secundária)
router.get("/incidentes", function (req, res) {
    diagnosticoController.listarServidoresComIncidentes(req, res);
});

router.get("/servidor/:idServidor", function (req, res) {
    diagnosticoController.obterDiagnosticoServidor(req, res);
});

router.get("/:idServidor", function (req, res) {
    diagnosticoController.obterDiagnosticoServidor(req, res);
});

router.get("/", function (req, res) {
    if (req.query.servidor || req.query.id) {
        return diagnosticoController.obterDiagnosticoServidor(req, res);
    }
    return diagnosticoController.listarServidoresComIncidentes(req, res);
});

module.exports = router;
