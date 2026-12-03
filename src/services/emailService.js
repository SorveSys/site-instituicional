var nodemailer = require("nodemailer");

function obterConfiguracaoSmtp() {
    var host = (process.env.SMTP_HOST || "").trim();
    var port = Number(process.env.SMTP_PORT) || 587;
    var secureEnv = String(process.env.SMTP_SECURE || "").trim().toLowerCase();
    var secure = secureEnv === "true" || port === 465;
    var user = (process.env.SMTP_USER || "").trim();
    var pass = process.env.SMTP_PASS || "";
    var from = (process.env.SMTP_FROM || "").trim() || (user ? ("SorveSys NOC <" + user + ">") : "");

    return {
        host: host,
        port: port,
        secure: secure,
        user: user,
        pass: pass,
        from: from
    };
}

function validarConfiguracaoSmtp(cfg) {
    var faltantes = [];
    if (!cfg.host) faltantes.push("SMTP_HOST");
    if (!cfg.user) faltantes.push("SMTP_USER");
    if (!cfg.pass) faltantes.push("SMTP_PASS");

    if (faltantes.length > 0) {
        var erro = new Error(
            "Serviço SMTP não configurado. Defina as variáveis de ambiente: " + faltantes.join(", ") + "."
        );
        erro.statusCode = 500;
        throw erro;
    }
}

function escaparHtml(texto) {
    return String(texto || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function enviarRelatorioDiagnostico(opcoes) {
    var cfg = obterConfiguracaoSmtp();
    validarConfiguracaoSmtp(cfg);

    var destinatario = opcoes.destinatario;
    var servidor = opcoes.servidor || {};
    var pdfBuffer = opcoes.pdfBuffer;
    var nomeArquivo = opcoes.nomeArquivo;

    var codigoSrv = servidor.nome || "Servidor";
    var funcaoSrv = servidor.funcao || "Não informado";
    var localizacaoSrv = servidor.localizacao || "Não informado";
    var ipSrv = servidor.ip || "Não informado";
    var dataEnvio = new Date().toLocaleString("pt-BR");

    var transporter = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        auth: {
            user: cfg.user,
            pass: cfg.pass
        },
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 20000
    });

    var assunto = "[SorveSys NOC] Relatório de Diagnóstico - " + codigoSrv;

    var textoPlano = [
        "SorveSys · Telemetria Rodoviária",
        "Relatório Técnico de Diagnóstico e Correlação Estatística",
        "",
        "Segue em anexo o relatório em PDF gerado a partir dos dados reais de diagnóstico do servidor:",
        "- Servidor: " + codigoSrv,
        "- Função: " + funcaoSrv,
        "- IP: " + ipSrv,
        "- Localização: " + localizacaoSrv,
        "- Enviado em: " + dataEnvio,
        "",
        "Este e-mail foi enviado automaticamente pela plataforma SorveSys."
    ].join("\n");

    var htmlCorpo =
        '<div style="font-family: Arial, Helvetica, sans-serif; color: #0f172a; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;">' +
            '<div style="background: #fff7ed; border-left: 4px solid #ea580c; padding: 20px 24px;">' +
                '<div style="color: #ea580c; font-weight: 700; font-size: 16px;">SorveSys · Telemetria Rodoviária</div>' +
                '<div style="color: #0f172a; font-weight: 700; font-size: 14px; margin-top: 4px;">Relatório Técnico de Diagnóstico de Servidor</div>' +
            '</div>' +
            '<div style="padding: 20px 24px; font-size: 14px; line-height: 1.6; color: #334155;">' +
                '<p style="margin-top: 0;">Segue em anexo o relatório em PDF gerado com os dados reais do diagnóstico do servidor selecionado:</p>' +
                '<table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 13px;">' +
                    '<tr><td style="padding: 6px 0; color: #64748b; width: 130px;"><strong>Servidor:</strong></td><td style="padding: 6px 0; color: #ea580c; font-weight: 700;">' + escaparHtml(codigoSrv) + '</td></tr>' +
                    '<tr><td style="padding: 6px 0; color: #64748b;"><strong>Função:</strong></td><td style="padding: 6px 0;">' + escaparHtml(funcaoSrv) + '</td></tr>' +
                    '<tr><td style="padding: 6px 0; color: #64748b;"><strong>Endereço IP:</strong></td><td style="padding: 6px 0;">' + escaparHtml(ipSrv) + '</td></tr>' +
                    '<tr><td style="padding: 6px 0; color: #64748b;"><strong>Localização:</strong></td><td style="padding: 6px 0;">' + escaparHtml(localizacaoSrv) + '</td></tr>' +
                    '<tr><td style="padding: 6px 0; color: #64748b;"><strong>Enviado em:</strong></td><td style="padding: 6px 0;">' + escaparHtml(dataEnvio) + '</td></tr>' +
                '</table>' +
                '<p style="font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 12px; margin-bottom: 0;">' +
                    'SorveSys NOC · Documento gerado automaticamente a partir da telemetria real.' +
                '</p>' +
            '</div>' +
        '</div>';

    return transporter.sendMail({
        from: cfg.from,
        to: destinatario,
        subject: assunto,
        text: textoPlano,
        html: htmlCorpo,
        attachments: [
            {
                filename: nomeArquivo,
                content: pdfBuffer,
                contentType: "application/pdf"
            }
        ]
    });
}

module.exports = {
    enviarRelatorioDiagnostico
};
