var fs = require("fs");
var path = require("path");
var execFile = require("child_process").execFile;
var alyModel = require("../models/alyModel");

function obterCaminhoScriptRelatorio() {
  var caminhos = [
    path.resolve(__dirname, "../../../CODIGOS_CAPTURAS/codigos_Alicia/relatorio_raiox.py"),
    path.resolve(__dirname, "../../scripts/relatorio_raiox.py")
  ];

  if (process.env.PYTHON_SCRIPT_RAIOX) {
    caminhos.unshift(process.env.PYTHON_SCRIPT_RAIOX);
  }

  for (var i = 0; i < caminhos.length; i++) {
    if (fs.existsSync(caminhos[i])) {
      return caminhos[i];
    }
  }

  return caminhos[0];
}

async function buscarDashboard(req, res) {
  var fkConfigParam = req.query.fkConfig ? Number(req.query.fkConfig) : null;
  var idUsuario = Number(req.headers["x-usuario-id"]);
  var idUsuarioValido = Number.isSafeInteger(idUsuario) && idUsuario > 0;
  var idEmpresaParam = Number(req.query.idEmpresa || req.headers["x-empresa-id"]);
  var idEmpresaValido = Number.isSafeInteger(idEmpresaParam) && idEmpresaParam > 0 ? idEmpresaParam : null;

  try {
    var consultas = [
      alyModel.buscarConfigRedeAtiva(fkConfigParam),
      idUsuarioValido ? alyModel.buscarOperadorPorId(idUsuario) : Promise.resolve([]),
      alyModel.listarConfigsRede(idEmpresaValido)
    ];
    var [infoRows, operadorRows, servidoresRows] = await Promise.all(consultas);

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

    var operador = operadorRows && operadorRows[0] ? operadorRows[0] : {};
    var nomeOperador = String(operador.nome_usuario || nomeLimpo || "")
      .replace(/#/g, "")
      .trim() || null;
    var razaoSocial = operador.nome_fantasia || operador.razao_social || info.razao_social || info.nome_praca || null;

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
        nomeUsuario: nomeOperador,
        perfil: operador.perfil || null,
        empresa: razaoSocial,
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
      alertas: alertas || [],
      servidores: servidoresRows || []
    });
  } catch (erro) {
    console.error("[alyController.buscarDashboard] Erro:", erro.sqlMessage || erro.message || erro);
    return res.status(500).json({
      erro: erro.sqlMessage || erro.message || "Erro interno ao consultar dados de rede."
    });
  }
}

function gerarRelatorio(req, res) {
  var origem = req.method === "GET" ? req.query : (req.body || {});
  var modo = String(origem.modo || req.query.modo || "local").toLowerCase();

  if (modo !== "local" && modo !== "email") {
    return res.status(400).json({
      erro: "Modo inválido. Escolha 'local' ou 'email'."
    });
  }

  var fkConfig = Number(origem.fkConfig || req.query.fkConfig);
  var idEmpresa = Number(origem.idEmpresa || req.query.idEmpresa);
  var idUsuario = Number(origem.idUsuario || req.query.idUsuario || req.headers["x-usuario-id"]);
  var horas = Number(origem.horas || req.query.horas);
  var horasValidas = Number.isInteger(horas) && horas > 0 ? horas : 24;
  var destinatario = String(origem.destinatario || req.query.destinatario || "").trim();

  var scriptPath = obterCaminhoScriptRelatorio();
  var args = [scriptPath, "--horas", String(horasValidas), "--modo", modo];

  if (Number.isInteger(fkConfig) && fkConfig > 0) {
    args.push("--fk-config", String(fkConfig));
  }
  if (Number.isInteger(idEmpresa) && idEmpresa > 0) {
    args.push("--empresa-id", String(idEmpresa));
  }
  if (Number.isInteger(idUsuario) && idUsuario > 0) {
    args.push("--usuario-id", String(idUsuario));
  }
  if (modo === "email" && destinatario) {
    args.push("--destinatario", destinatario);
  }

  var pythonBin = process.env.PYTHON_BIN || "python";

  execFile(pythonBin, args, { timeout: 60000 }, function (erro, stdout, stderr) {
    if (erro) {
      var detalheErro = erro.message;
      try {
        var errJson = JSON.parse(String(stderr || "").trim());
        if (errJson && errJson.erro) {
          detalheErro = errJson.erro;
        }
      } catch (e) {
        if (stderr && String(stderr).trim()) {
          detalheErro = String(stderr).trim();
        }
      }

      console.error("[alyController.gerarRelatorio] Erro:", detalheErro);
      return res.status(500).json({
        erro: detalheErro
      });
    }

    var resultado = null;
    try {
      var linhas = String(stdout || "").trim().split(/\r?\n/);
      resultado = JSON.parse(linhas[linhas.length - 1]);
    } catch (e) {
      return res.status(500).json({
        erro: "Resposta inválida do script Python de relatório."
      });
    }

    if (modo === "local") {
      return res.download(resultado.arquivo, resultado.nomeArquivo, function (errDownload) {
        if (errDownload && !res.headersSent) {
          return res.status(500).json({
            erro: "PDF gerado, mas falhou ao enviar para download: " + errDownload.message
          });
        }
      });
    }

    return res.status(200).json({
      mensagem: resultado.detalhe || "Relatório enviado por e-mail com sucesso!",
      nomeArquivo: resultado.nomeArquivo
    });
  });
}

module.exports = {
  buscarDashboard,
  gerarRelatorio
};