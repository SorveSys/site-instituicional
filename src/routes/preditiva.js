
const express = require("express");
const router = express.Router();

const preditivaController =
    require("../controllers/preditivaController");

const {
    exigirUsuarioAutenticado
} = require("../utils/escopoUsuario");


// ========================================
// TESTE DA API
// ========================================

router.get("/teste", function (req, res) {

    res.status(200).json({
        mensagem:
            "API de análise preditiva funcionando!"
    });
});


// ========================================
// LISTAR SERVIDORES
// ========================================

router.get(
    "/servidores",
    exigirUsuarioAutenticado,
    preditivaController.listarServidores
);


// ========================================
// LISTAR MÉTRICAS
// ========================================

router.get(
    "/metricas",
    exigirUsuarioAutenticado,
    preditivaController.listarMetricas
);


// ========================================
// ANÁLISE INDIVIDUAL
// ========================================

router.get(
    "/analisar/:idServidor/:idMetrica",
    exigirUsuarioAutenticado,
    preditivaController.analisar
);


// ========================================
// ANÁLISE CONSOLIDADA
// ========================================

router.get(
    "/consolidado/:idServidor",
    exigirUsuarioAutenticado,
    preditivaController.analisarConsolidado
);


// ========================================
// GERAR RELATÓRIO PDF
// ========================================

router.get(
    "/relatorio/:idServidor",
    exigirUsuarioAutenticado,
    preditivaController.gerarRelatorio
);


// ========================================
// ENVIAR RELATÓRIO POR E-MAIL
// ========================================

router.post(
    "/relatorio/:idServidor/enviar",
    exigirUsuarioAutenticado,
    preditivaController.enviarRelatorio
);


module.exports = router;
