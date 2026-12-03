var diagnosticoModel = require("../models/diagnosticoModel");
var emailService = require("../services/emailService");

var REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
var TAMANHO_MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

var DESCRICAO_TIPO = {
    transito: "Captura de informações",
    pagamento: "Processamento de pagamentos",
    auditoria: "Armazenamento para auditoria"
};

function normalizarTextoUtf8(valor) {
    if (typeof valor !== "string" || !valor) {
        return valor;
    }
    if (/[ÃÂ]/.test(valor)) {
        try {
            var corrigido = Buffer.from(valor, "latin1").toString("utf8");
            if (corrigido && !corrigido.includes("\uFFFD")) {
                return corrigido;
            }
        } catch (e) {
            return valor;
        }
    }
    return valor;
}

function gerarCodigoServidor(id, tipo) {
    var prefixos = {
        transito: "SRV-TR",
        pagamento: "SRV-PG",
        auditoria: "SRV-AU"
    };
    var chave = String(tipo || "").toLowerCase();
    var prefixo = prefixos[chave] || "SRV-ID";
    var num = Number(id);
    var sufixo = !isNaN(num) && num < 10 ? "0" + num : String(id);
    return prefixo + sufixo;
}

function sanitizarNomeArquivo(nome, codigoFallback) {
    var base = String(nome || "").trim();
    if (!base) {
        base = "relatorio_diagnostico_" + codigoFallback + ".pdf";
    }
    base = base.replace(/[^A-Za-z0-9._-]/g, "_");
    if (!base.toLowerCase().endsWith(".pdf")) {
        base += ".pdf";
    }
    return base;
}

function validarPdfBase64(pdfBase64) {
    if (typeof pdfBase64 !== "string" || !pdfBase64.trim()) {
        return { valido: false, mensagem: "O relatório PDF não pôde ser gerado para envio." };
    }

    var limpo = pdfBase64.trim().replace(/^data:application\/pdf[^,]*,/, "");
    var buffer = Buffer.from(limpo, "base64");

    if (!buffer || buffer.length < 100) {
        return { valido: false, mensagem: "O arquivo PDF gerado está vazio ou corrompido." };
    }

    if (buffer.length > TAMANHO_MAX_PDF_BYTES) {
        return { valido: false, mensagem: "O arquivo PDF excede o limite máximo permitido (10 MB)." };
    }

    // Verifica assinatura mágica padrão de arquivos PDF ("%PDF-")
    if (buffer.slice(0, 5).toString("ascii") !== "%PDF-") {
        return { valido: false, mensagem: "O conteúdo enviado não corresponde a um arquivo PDF válido." };
    }

    return { valido: true, buffer: buffer };
}

function enviarRelatorioPorEmail(req, res) {
    var body = req.body || {};
    var email = String(body.email || "").trim();
    var identificadorServidor = body.idServidor || body.servidor;
    var pdfBase64 = body.pdfBase64;
    var nomeArquivoInformado = body.nomeArquivo;

    // 1. Validação do destinatário
    if (!email || email.length > 254 || !REGEX_EMAIL.test(email)) {
        return res.status(400).json({
            sucesso: false,
            mensagem: "Informe um endereço de e-mail válido para o destinatário."
        });
    }

    // 2. Validação da identificação do servidor
    if (!identificadorServidor) {
        return res.status(400).json({
            sucesso: false,
            mensagem: "Servidor do relatório não informado."
        });
    }

    // 3. Validação do PDF gerado a partir dos dados reais
    var validacaoPdf = validarPdfBase64(pdfBase64);
    if (!validacaoPdf.valido) {
        return res.status(400).json({
            sucesso: false,
            mensagem: validacaoPdf.mensagem
        });
    }

    // 4. Verifica no banco se o servidor existe e obtém metadados reais antes do envio
    diagnosticoModel.buscarIdPorCodigoOuIp(identificadorServidor)
        .then(function (resBusca) {
            if (!resBusca || resBusca.length === 0 || !resBusca[0].id) {
                return res.status(404).json({
                    sucesso: false,
                    mensagem: "Servidor \"" + identificadorServidor + "\" não encontrado na base de dados."
                });
            }

            var idServidor = resBusca[0].id;
            return diagnosticoModel.buscarServidorPorId(idServidor)
                .then(function (linhasServidor) {
                    if (!linhasServidor || linhasServidor.length === 0) {
                        return res.status(404).json({
                            sucesso: false,
                            mensagem: "Servidor \"" + identificadorServidor + "\" não encontrado na base de dados."
                        });
                    }

                    var srv = linhasServidor[0];
                    var codigo = gerarCodigoServidor(srv.id_servidor, srv.tipo_servidor);
                    var nomePraca = normalizarTextoUtf8(srv.nome_praca) || "Não informado";
                    var rodovia = normalizarTextoUtf8(srv.rodovia) || "";
                    var localizacao = nomePraca +
                        (rodovia ? " · " + rodovia : "") +
                        (srv.km != null ? " Km " + Number(srv.km).toFixed(1) : "");

                    var dadosServidor = {
                        id: srv.id_servidor,
                        nome: codigo,
                        funcao: DESCRICAO_TIPO[srv.tipo_servidor] || "Não informado",
                        ip: srv.ip_servidor || "Não informado",
                        localizacao: localizacao
                    };

                    var nomeArquivo = sanitizarNomeArquivo(nomeArquivoInformado, codigo);

                    return emailService.enviarRelatorioDiagnostico({
                        destinatario: email,
                        servidor: dadosServidor,
                        pdfBuffer: validacaoPdf.buffer,
                        nomeArquivo: nomeArquivo
                    }).then(function (infoEnvio) {
                        return res.status(200).json({
                            sucesso: true,
                            mensagem: "Relatório enviado com sucesso para " + email + ".",
                            arquivo: nomeArquivo,
                            messageId: infoEnvio && infoEnvio.messageId ? infoEnvio.messageId : null
                        });
                    });
                });
        })
        .catch(function (erro) {
            console.error("Erro ao enviar relatório por e-mail:", erro);
            var status = erro && erro.statusCode ? erro.statusCode : 500;
            return res.status(status).json({
                sucesso: false,
                mensagem: erro && erro.message ? erro.message : "Não foi possível enviar o relatório por e-mail."
            });
        });
}

module.exports = {
    enviarRelatorioPorEmail
};
