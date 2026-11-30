
const redeModel = require("../models/redeModel");

function registroEhCritico(reg) {
  const valor = Number(reg.valor);
  if (Number.isNaN(valor)) return true;
  if (reg.fk_metrica === 6) return valor > 20;      // Latência (ms)
  if (reg.fk_metrica === 7) return valor === 0;     // Conectividade (0 = offline)
  if (reg.fk_metrica === 8) return valor >= 3;      // Status rede crítico
  if (reg.fk_metrica === 9) return valor >= 50;     // Perda de pacotes (%)
  return false;
}

async function obterDashboardRede(req, res) {
  try {
    const fkConfig = Number(req.query.fkConfig || 4);
    const info = await redeModel.buscarInfoConfig(fkConfig);

    if (!info) {
      return res.status(404).json({ erro: "Configuração não encontrada." });
    }

    const registros = await redeModel.buscarRegistros(fkConfig, 80);
    const alertas = await redeModel.buscarAlertas(fkConfig, 20);

    const ultimasLatencias = registros.filter((r) => r.fk_metrica === 6 && r.valor !== null);
    const ultimasConectividades = registros.filter((r) => r.fk_metrica === 7 && r.valor !== null);
    const ultimasPerdas = registros.filter((r) => r.fk_metrica === 9 && r.valor !== null);

    const ultimaLatencia = ultimasLatencias[0] ? Number(ultimasLatencias[0].valor) : 0;
    const mediaLatencia =
      ultimasLatencias.length > 0
        ? ultimasLatencias.reduce((acc, r) => acc + Number(r.valor), 0) / ultimasLatencias.length
        : 0;

    const ultimaConectividade = ultimasConectividades[0] ? Number(ultimasConectividades[0].valor) : 1;
    const conectividadePct = ultimaConectividade > 0 ? 100 : 0;
    const estadoRede = ultimaConectividade > 0 ? "ONLINE" : "OFFLINE";

    const ultimaPerda = ultimasPerdas[0] ? Number(ultimasPerdas[0].valor) : 0;
    const perdaMax =
      ultimasPerdas.length > 0
        ? Math.max(...ultimasPerdas.map((r) => Number(r.valor)))
        : 0;

    const serieLatencia = [...ultimasLatencias]
      .slice(0, 15)
      .reverse()
      .map((r) => ({
        hora: new Date(r.dt_hora).toLocaleTimeString("pt-BR", { hour12: false }),
        valor: Number(r.valor),
      }));

    const seriePerda = [...ultimasPerdas]
      .slice(0, 15)
      .reverse()
      .map((r) => ({
        hora: new Date(r.dt_hora).toLocaleTimeString("pt-BR", { hour12: false }),
        valor: Number(r.valor),
      }));

    const registrosFormatados = registros.map((r) => ({
      ...r,
      critico: registroEhCritico(r),
    }));

    return res.json({
      config: {
        fkConfig: info.fk_config,
        componente: info.componente,
        servidor: info.tipo_servidor,
        tipoServidor: info.tipo_servidor,
        ipServidor: info.ip_servidor || "-",
        ipDestino: "-",
        praca: info.nome_praca,
        rodovia: info.rodovia,
      },
      kpis: {
        conectividadePct,
        estadoRede,
        latenciaAtual: ultimaLatencia,
        mediaLatencia,
        perdaAtual: ultimaPerda,
        perdaMax,
      },
      graficos: {
        latencia: serieLatencia,
        perda: seriePerda,
      },
      registros: registrosFormatados,
      alertas,
      atualizadoEm: new Date().toLocaleTimeString("pt-BR", { hour12: false }),
    });
  } catch (err) {
    console.error("Erro no controller de rede:", err);
    return res.status(500).json({ erro: "Erro interno ao carregar dados de rede." });
  }
}

module.exports = {
  obterDashboardRede,
};