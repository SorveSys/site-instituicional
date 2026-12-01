
const redeModel = require("../models/alyModel");

async function buscarDashboard(req, res) {
  try {
    const fkConfig = Number(req.query.fkConfig) || 4;
    const dados = await redeModel.buscarDadosDashboard(fkConfig);

    if (!dados) {
      return res.status(404).json({ erro: `Configuração #${fkConfig} não encontrada.` });
    }

    const nomeLimpo = String(dados.nome_usuario || dados.usuario || "")
      .replace(/#/g, "")
      .trim() || null;

    const razaoSocial =
      dados.razao_social ||
      dados.nome_concessionaria ||
      dados.nome_praca ||
      null;

    return res.status(200).json({
      atualizadoEm: new Date().toLocaleTimeString("pt-BR"),
      config: {
        fkConfig,
        servidor: dados.nome_servidor || null,
        tipoServidor: dados.tipo_servidor || null,
        ipServidor: dados.ip_servidor || null,
        ipDestino: dados.ip_destino || null,
        nomeUsuario: nomeLimpo,
        razaoSocial,
      },
      operador: {
        nomeUsuario: nomeLimpo,
        razaoSocial,
      },
      kpis: dados.kpis || {},
      graficos: dados.graficos || { latencia: [], rede: [], perda: [] },
      registros: dados.registros || [],
      alertas: dados.alertas || [],
    });
  } catch (erro) {
    console.error("[redeController.buscarDashboard]", erro);
    return res.status(500).json({ erro: "Erro ao consultar dados de rede no banco." });
  }
}

module.exports = {
  buscarDashboard,
};