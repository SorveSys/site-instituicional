const database = require("../database/config");

async function buscarDadosDashboard(fkConfig) {
  const infoRows = await database.executar(
    `
      SELECT
        cfg.id AS fk_config,
        CONCAT('Servidor ', s.id) AS nome_servidor,
        s.tipo AS tipo_servidor,
        s.ip AS ip_servidor,
        NULL AS ip_destino,
        e.razao_social AS razao_social,
        c.nome_praca AS nome_praca,
        u.nome AS nome_usuario
      FROM config cfg
      INNER JOIN servidor s ON s.id = cfg.fk_servidor
      LEFT JOIN concessionaria c ON c.id = s.fk_concessionaria
      LEFT JOIN empresa e ON e.id = c.fk_empresa
      LEFT JOIN usuario u ON u.fk_concessionaria = c.id
      WHERE cfg.id = ?
      LIMIT 1
    `,
    [fkConfig]
  );

  if (!infoRows.length) return null;
  const info = infoRows[0];

  const statusRows = await database.executar(
    `
      SELECT valor
      FROM registro_monitoramento
      WHERE fk_config = ? AND fk_metrica = 7
      ORDER BY dt_hora DESC, id DESC
      LIMIT 1
    `,
    [fkConfig]
  );

  const registros = await database.executar(
    `
      SELECT
        r.id,
        r.fk_config,
        r.fk_metrica,
        m.tipo AS metrica,
        r.valor,
        DATE_FORMAT(r.dt_hora, '%d/%m/%Y %H:%i:%s') AS dt_hora,
        CASE
          WHEN r.fk_metrica = 6 AND r.valor > 20 THEN 1
          WHEN r.fk_metrica IN (7, 8) AND r.valor = 0 THEN 1
          ELSE 0
        END AS critico
      FROM registro_monitoramento r
      LEFT JOIN metrica m ON m.id = r.fk_metrica
      WHERE r.fk_config = ?
      ORDER BY r.dt_hora DESC, r.id DESC
      LIMIT 50
    `,
    [fkConfig]
  );

  const latenciaRows = await database.executar(
    `
      SELECT
        DATE_FORMAT(dt_hora, '%H:%i:%s') AS hora,
        valor
      FROM registro_monitoramento
      WHERE fk_config = ? AND fk_metrica = 6
      ORDER BY dt_hora DESC, id DESC
      LIMIT 20
    `,
    [fkConfig]
  );

  const statusRedeRows = await database.executar(
    `
      SELECT
        DATE_FORMAT(dt_hora, '%H:%i:%s') AS hora,
        valor
      FROM registro_monitoramento
      WHERE fk_config = ? AND fk_metrica = 8
      ORDER BY dt_hora DESC, id DESC
      LIMIT 20
    `,
    [fkConfig]
  );

  const perdaRows = await database.executar(
    `
      SELECT
        DATE_FORMAT(dt_hora, '%H:%i:%s') AS hora,
        valor
      FROM registro_monitoramento
      WHERE fk_config = ? AND fk_metrica = 9
      ORDER BY dt_hora DESC, id DESC
      LIMIT 20
    `,
    [fkConfig]
  );

  const alertas = await database.executar(
    `
      SELECT
        a.id,
        a.categoria,
        a.descricao,
        a.fk_registro,
        CONCAT('Servidor ', s.id) AS servidor,
        DATE_FORMAT(r.dt_hora, '%d/%m/%Y %H:%i:%s') AS dt_hora
      FROM alerta a
      INNER JOIN registro_monitoramento r ON r.id = a.fk_registro
      INNER JOIN config cfg ON cfg.id = r.fk_config
      INNER JOIN servidor s ON s.id = cfg.fk_servidor
      WHERE cfg.id = ?
      ORDER BY a.id DESC
      LIMIT 20
    `,
    [fkConfig]
  );

  const serieLat = latenciaRows.slice().reverse();
  const serieRede = statusRedeRows.slice().reverse();
  const seriePerda = perdaRows.slice().reverse();

  const latenciaAtual = serieLat.length ? Number(serieLat[serieLat.length - 1].valor) : null;
  const mediaLatencia = serieLat.length
    ? serieLat.reduce((acc, p) => acc + Number(p.valor || 0), 0) / serieLat.length
    : null;

  const statusRedeAtual = serieRede.length
    ? Number(serieRede[serieRede.length - 1].valor)
    : null;
  const perdaAtual = seriePerda.length ? Number(seriePerda[seriePerda.length - 1].valor) : null;
  const perdaMax = seriePerda.length
    ? Math.max(...seriePerda.map((p) => Number(p.valor || 0)))
    : null;

  const conectividadePct = statusRows.length
    ? Number(statusRows[0].valor) > 0 ? 100 : 0
    : null;

  return {
    ...info,
    kpis: {
      conectividadePct,
      estadoRede: conectividadePct === null
        ? "SEM DADOS"
        : conectividadePct > 0 ? "ONLINE" : "OFFLINE",
      latenciaAtual,
      mediaLatencia,
      statusRedeAtual,
      perdaAtual,
      perdaMax,
    },
    graficos: {
      latencia: serieLat,
      rede: serieRede,
      perda: seriePerda,
    },
    registros,
    alertas,
  };
}

module.exports = {
  buscarDadosDashboard,
};