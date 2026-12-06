var express = require("express");
var router = express.Router();
var relatorioController = require("../controllers/relatorioController");
var escopoUsuario = require("../utils/escopoUsuario");

router.post("/enviar-email", function (req, res) {
    relatorioController.enviarRelatorioPorEmail(req, res);
});

router.post(
    "/executiva/enviar-email",
    escopoUsuario.exigirUsuarioAutenticado,
    escopoUsuario.exigirGestor,
    function (req, res) {
        relatorioController.enviarRelatorioExecutivoPorEmail(req, res);
    }
);

router.post(
    "/historico-sazonal/enviar-email",
    escopoUsuario.exigirUsuarioAutenticado,
    escopoUsuario.exigirGestor,
    function (req, res) {
        relatorioController.enviarRelatorioHistoricoSazonalPorEmail(req, res);
    }
);

module.exports = router;
