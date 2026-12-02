var alyModel = require("../models/alyModel");

async function buscarDashboard(req, res) {
  var fkConfigParam = req.query.fkConfig ? Number(req.query.fkConfig) : null;

  try {
    var infoRows = await alyModel.buscarConfigRedeAtiva(fkConfigParam);

    if (!infoRows || infoRows.length === 0) {
      return res.status(404).json({
        erro: "Nenhuma configuração de rede encontrada no banco."
      });
    }

    var info = infoRows[0];
    var fkConfig = Number(info.fk_config);

    var [registros, latenciaDesc, perdaDesc, alertas] = await Promise.all([
      alyModel.buscarRegistros(fkConfig),
      alyModel.buscarSerieMetrica(fkConfig, 6),
      alyModel.buscarSerieMetrica(fkConfig, 9),
      alyModel.buscarAlertas(fkConfig)
    ]);

    var serieLatencia = (latenciaDesc || []).slice().reverse();
    var seriePerda = (perdaDesc || []).slice().reverse();

    var latenciaAtual = serieLatencia.length
      ? Number(serieLatencia[serieLatencia.length - 1].valor)
      : 0;

    var mediaLatencia = serieLatencia.length
      ? serieLatencia.reduce(function (soma, item) {
        return soma + Number(item.valor || 0);
      }, 0) / serieLatencia.length
      : 0;

    var perdaAtual = seriePerda.length
      ? Number(seriePerda[seriePerda.length - 1].valor)
      : 0;

    var perdaMax = seriePerda.length
      ? Math.max.apply(null, seriePerda.map(function (item) {
        return Number(item.valor || 0);
      }))
      : 0;

    var conectividadePct = perdaAtual >= 100 ? 0 : Math.max(0, 100 - perdaAtual);

    var nomeLimpo = String(info.nome_usuario || "")
      .replace(/#/g, "")
      .trim() || null;

    var razaoSocial = info.razao_social || info.nome_praca || null;

    return res.status(200).json({
      atualizadoEm: new Date().toLocaleTimeString("pt-BR"),
      config: {
        fkConfig: fkConfig,
        servidor: info.nome_servidor || "-",
        tipoServidor: info.tipo_servidor || "-",
        ipServidor: info.ip_servidor || "-",
        ipDestino: "1.1.1.1:443"
      },
      operador: {
        nomeUsuario: nomeLimpo,
        razaoSocial: razaoSocial
      },
      kpis: {
        conectividadePct: conectividadePct,
        estadoRede: conectividadePct > 0 ? "ONLINE" : "OFFLINE",
        latenciaAtual: latenciaAtual,
        mediaLatencia: mediaLatencia,
        perdaAtual: perdaAtual,
        perdaMax: perdaMax
      },
      graficos: {
        latencia: serieLatencia,
        perda: seriePerda
      },
      registros: registros || [],
      alertas: alertas || []
    });
  } catch (erro) {
    console.error("[alyController.buscarDashboard] Erro:", erro.sqlMessage || erro.message || erro);
    return res.status(500).json({
      erro: erro.sqlMessage || erro.message || "Erro interno ao consultar dados de rede."
    });
  }
}

module.exports = {
  buscarDashboard
};