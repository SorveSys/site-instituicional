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

function obterDestinatarioGrupo() {
    return (
        process.env.EMAIL_DESTINATARIO_GRUPO ||
        process.env.EMAIL_DESTINATARIO ||
        ""
    ).trim();
}

function criarTransporterSmtp(cfg) {
    return nodemailer.createTransport({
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
}

function formatarPctEmail(valor) {
    var num = Number(valor);
    if (valor === null || valor === undefined || isNaN(num)) {
        return "--";
    }
    return num.toFixed(1).replace(".", ",") + "%";
}

function enviarRelatorioExecutivo(opcoes) {
    var cfg = obterConfiguracaoSmtp();
    validarConfiguracaoSmtp(cfg);

    var destinatario = String(opcoes.destinatario || obterDestinatarioGrupo() || "").trim();
    if (!destinatario) {
        var erroDestino = new Error(
            "E-mail de destino do grupo não configurado. Defina a variável de ambiente EMAIL_DESTINATARIO_GRUPO."
        );
        erroDestino.statusCode = 500;
        throw erroDestino;
    }

    var formato = String(opcoes.formato || "PDF").toUpperCase();
    var nomeArquivo = opcoes.nomeArquivo;
    var conteudoBuffer = opcoes.conteudoBuffer;
    var contentType = opcoes.contentType || (formato === "CSV" ? "text/csv; charset=utf-8" : "application/pdf");
    var gestor = opcoes.gestor || {};
    var resumo = opcoes.resumo || {};

    var nomeGestor = gestor.nome || "Gestor";
    var emailGestor = gestor.email || "Não informado";
    var nomeEmpresa = gestor.empresa || "Não informada";
    var dataEnvio = new Date().toLocaleString("pt-BR");

    var totalPracas = Number(resumo.totalPracas) || 0;
    var pracasCriticas = Number(resumo.pracasCriticas) || 0;
    var alertasAtivos = Number(resumo.alertasAtivosTotal) || 0;
    var alertasCriticos = Number(resumo.alertasCriticos) || 0;
    var alertasModerados = Number(resumo.alertasModerados) || 0;
    var hardwareAfetado = Number(resumo.hardwareAfetadoUnico) || 0;
    var disponibilidadeFmt = formatarPctEmail(resumo.disponibilidadePct);
    var metaSlaFmt = formatarPctEmail(resumo.metaSlaPct != null ? resumo.metaSlaPct : 99.5);

    var transporter = criarTransporterSmtp(cfg);

    var assunto = "[SorveSys Executivo] Relatório Consolidado (" + formato + ") - " + nomeEmpresa;

    var textoPlano = [
        "SorveSys · Dashboard Executiva Consolidada",
        "Cópia Automática de Relatório Executivo (" + formato + ")",
        "",
        "Um relatório executivo foi baixado na plataforma e enviado automaticamente em cópia para o grupo:",
        "- Empresa: " + nomeEmpresa,
        "- Gerado por: " + nomeGestor + " (" + emailGestor + ")",
        "- Formato / Arquivo: " + formato + " (" + nomeArquivo + ")",
        "- Emitido em: " + dataEnvio,
        "",
        "Resumo dos Indicadores no momento da emissão:",
        "- Praças Críticas: " + pracasCriticas + " / " + totalPracas,
        "- Alertas Ativos: " + alertasAtivos + " (" + alertasCriticos + " críticos · " + alertasModerados + " alertas)",
        "- Hardware Afetado: " + hardwareAfetado + " componente(s) único(s)",
        "- Disponibilidade SLA: " + disponibilidadeFmt + " (Meta: " + metaSlaFmt + ")",
        "",
        "Este e-mail foi enviado automaticamente pela plataforma SorveSys."
    ].join("\n");

    var htmlCorpo =
        '<div style="font-family: Arial, Helvetica, sans-serif; color: #0f172a; max-width: 620px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;">' +
            '<div style="background: #fff7ed; border-left: 4px solid #ea580c; padding: 20px 24px;">' +
                '<div style="color: #ea580c; font-weight: 700; font-size: 16px;">SorveSys · Visão Executiva</div>' +
                '<div style="color: #0f172a; font-weight: 700; font-size: 14px; margin-top: 4px;">Relatório Executivo Consolidado (' + escaparHtml(formato) + ')</div>' +
            '</div>' +
            '<div style="padding: 20px 24px; font-size: 14px; line-height: 1.6; color: #334155;">' +
                '<p style="margin-top: 0;">Segue em anexo a cópia automática do relatório baixado na <strong>Dashboard Executiva</strong>:</p>' +
                '<table style="width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px;">' +
                    '<tr><td style="padding: 5px 0; color: #64748b; width: 160px;"><strong>Empresa:</strong></td><td style="padding: 5px 0; color: #0f172a; font-weight: 700;">' + escaparHtml(nomeEmpresa) + '</td></tr>' +
                    '<tr><td style="padding: 5px 0; color: #64748b;"><strong>Gerado por:</strong></td><td style="padding: 5px 0;">' + escaparHtml(nomeGestor) + ' (' + escaparHtml(emailGestor) + ')</td></tr>' +
                    '<tr><td style="padding: 5px 0; color: #64748b;"><strong>Arquivo anexo:</strong></td><td style="padding: 5px 0; color: #ea580c; font-weight: 700;">' + escaparHtml(nomeArquivo) + '</td></tr>' +
                    '<tr><td style="padding: 5px 0; color: #64748b;"><strong>Emitido em:</strong></td><td style="padding: 5px 0;">' + escaparHtml(dataEnvio) + '</td></tr>' +
                '</table>' +
                '<div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; margin: 16px 0;">' +
                    '<div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #475569; margin-bottom: 8px;">Resumo dos Indicadores</div>' +
                    '<table style="width: 100%; border-collapse: collapse; font-size: 13px;">' +
                        '<tr><td style="padding: 4px 0; color: #64748b;">Praças Críticas:</td><td style="padding: 4px 0; font-weight: 700; color: #dc2626;">' + pracasCriticas + ' / ' + totalPracas + '</td></tr>' +
                        '<tr><td style="padding: 4px 0; color: #64748b;">Alertas Ativos:</td><td style="padding: 4px 0; font-weight: 700; color: #d97706;">' + alertasAtivos + ' (' + alertasCriticos + ' críticos · ' + alertasModerados + ' alertas)</td></tr>' +
                        '<tr><td style="padding: 4px 0; color: #64748b;">Hardware Afetado:</td><td style="padding: 4px 0; font-weight: 700; color: #0f172a;">' + hardwareAfetado + ' componente(s) único(s)</td></tr>' +
                        '<tr><td style="padding: 4px 0; color: #64748b;">Disponibilidade SLA:</td><td style="padding: 4px 0; font-weight: 700; color: #059669;">' + escaparHtml(disponibilidadeFmt) + ' <span style="color: #64748b; font-weight: 400;">(Meta: ' + escaparHtml(metaSlaFmt) + ')</span></td></tr>' +
                    '</table>' +
                '</div>' +
                '<p style="font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 12px; margin-bottom: 0;">' +
                    'SorveSys · Envio automático de relatório executivo consolidado.' +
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
                content: conteudoBuffer,
                contentType: contentType
            }
        ]
    });
}

function enviarRelatorioHistoricoSazonal(opcoes) {
    var cfg = obterConfiguracaoSmtp();
    validarConfiguracaoSmtp(cfg);

    var destinatario = String(opcoes.destinatario || obterDestinatarioGrupo() || "").trim();
    if (!destinatario) {
        var erroDestino = new Error(
            "E-mail de destino do grupo não configurado. Defina a variável de ambiente EMAIL_DESTINATARIO_GRUPO."
        );
        erroDestino.statusCode = 500;
        throw erroDestino;
    }

    var formato = String(opcoes.formato || "PDF").toUpperCase();
    var nomeArquivo = opcoes.nomeArquivo;
    var conteudoBuffer = opcoes.conteudoBuffer;
    var contentType = opcoes.contentType || (formato === "CSV" ? "text/csv; charset=utf-8" : "application/pdf");
    var gestor = opcoes.gestor || {};
    var contexto = opcoes.contexto || {};

    var nomeGestor = gestor.nome || "Gestor";
    var emailGestor = gestor.email || "Não informado";
    var nomeEmpresa = gestor.empresa || "Não informada";
    var dataEnvio = new Date().toLocaleString("pt-BR");

    var nomePraca = contexto.nomePraca || "Praça de Pedágio";
    var rodovia = contexto.rodovia || "";
    var km = contexto.km !== null && contexto.km !== undefined && contexto.km !== "" && !isNaN(Number(contexto.km))
        ? "Km " + Number(contexto.km).toFixed(1).replace(".", ",").replace(",0", "")
        : "";
    var localizacaoPraca = [nomePraca, rodovia, km].filter(Boolean).join(" · ");
    var periodoMeses = Number(contexto.periodoMeses) || 12;

    var totalAlertas = Number(contexto.totalAlertas) || 0;
    var moderados = Number(contexto.moderados) || 0;
    var criticos = Number(contexto.criticos) || 0;
    var slaFmt = formatarPctEmail(contexto.slaPct);
    var saturacaoHoras = Number(contexto.saturacaoHoras) || 0;
    var mesMaisCritico = contexto.mesMaisCritico || "Nenhum";
    var servidorCritico = contexto.servidorCritico || "Nenhum";

    var transporter = criarTransporterSmtp(cfg);

    var assunto = "[SorveSys Sazonal] Histórico Sazonal (" + formato + ") - " + nomePraca + " (" + periodoMeses + "M)";

    var textoPlano = [
        "SorveSys · Histórico Sazonal de Alertas e Saturação",
        "Cópia Automática de Relatório Sazonal (" + formato + ")",
        "",
        "Um relatório de Histórico Sazonal foi baixado na plataforma e enviado automaticamente em cópia para o grupo:",
        "- Empresa: " + nomeEmpresa,
        "- Praça / Localização: " + localizacaoPraca,
        "- Período analisado: Últimos " + periodoMeses + " meses",
        "- Gerado por: " + nomeGestor + " (" + emailGestor + ")",
        "- Formato / Arquivo: " + formato + " (" + nomeArquivo + ")",
        "- Emitido em: " + dataEnvio,
        "",
        "Resumo dos Indicadores Sazonais:",
        "- Total de Alertas: " + totalAlertas + " (" + criticos + " críticos · " + moderados + " moderados)",
        "- SLA no Período: " + slaFmt,
        "- Saturação Acumulada: " + saturacaoHoras + " horas",
        "- Mês Mais Crítico: " + mesMaisCritico,
        "- Servidor Crítico: " + servidorCritico,
        "",
        "Este e-mail foi enviado automaticamente pela plataforma SorveSys."
    ].join("\n");

    var htmlCorpo =
        '<div style="font-family: Arial, Helvetica, sans-serif; color: #0f172a; max-width: 620px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;">' +
            '<div style="background: #fff7ed; border-left: 4px solid #ea580c; padding: 20px 24px;">' +
                '<div style="color: #ea580c; font-weight: 700; font-size: 16px;">SorveSys · Histórico Sazonal</div>' +
                '<div style="color: #0f172a; font-weight: 700; font-size: 14px; margin-top: 4px;">Relatório Sazonal de Alertas e Saturação (' + escaparHtml(formato) + ')</div>' +
            '</div>' +
            '<div style="padding: 20px 24px; font-size: 14px; line-height: 1.6; color: #334155;">' +
                '<p style="margin-top: 0;">Segue em anexo a cópia automática do relatório baixado na tela de <strong>Histórico Sazonal</strong>:</p>' +
                '<table style="width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px;">' +
                    '<tr><td style="padding: 5px 0; color: #64748b; width: 160px;"><strong>Empresa:</strong></td><td style="padding: 5px 0; color: #0f172a; font-weight: 700;">' + escaparHtml(nomeEmpresa) + '</td></tr>' +
                    '<tr><td style="padding: 5px 0; color: #64748b;"><strong>Praça:</strong></td><td style="padding: 5px 0; font-weight: 600;">' + escaparHtml(localizacaoPraca) + '</td></tr>' +
                    '<tr><td style="padding: 5px 0; color: #64748b;"><strong>Período:</strong></td><td style="padding: 5px 0;">Últimos ' + periodoMeses + ' meses</td></tr>' +
                    '<tr><td style="padding: 5px 0; color: #64748b;"><strong>Gerado por:</strong></td><td style="padding: 5px 0;">' + escaparHtml(nomeGestor) + ' (' + escaparHtml(emailGestor) + ')</td></tr>' +
                    '<tr><td style="padding: 5px 0; color: #64748b;"><strong>Arquivo anexo:</strong></td><td style="padding: 5px 0; color: #ea580c; font-weight: 700;">' + escaparHtml(nomeArquivo) + '</td></tr>' +
                    '<tr><td style="padding: 5px 0; color: #64748b;"><strong>Emitido em:</strong></td><td style="padding: 5px 0;">' + escaparHtml(dataEnvio) + '</td></tr>' +
                '</table>' +
                '<div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; margin: 16px 0;">' +
                    '<div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #475569; margin-bottom: 8px;">Resumo dos Indicadores Sazonais</div>' +
                    '<table style="width: 100%; border-collapse: collapse; font-size: 13px;">' +
                        '<tr><td style="padding: 4px 0; color: #64748b;">Total de Alertas:</td><td style="padding: 4px 0; font-weight: 700; color: #0f172a;">' + totalAlertas + ' (' + criticos + ' críticos · ' + moderados + ' moderados)</td></tr>' +
                        '<tr><td style="padding: 4px 0; color: #64748b;">SLA no Período:</td><td style="padding: 4px 0; font-weight: 700; color: #059669;">' + escaparHtml(slaFmt) + '</td></tr>' +
                        '<tr><td style="padding: 4px 0; color: #64748b;">Saturação Acumulada:</td><td style="padding: 4px 0; font-weight: 700; color: #d97706;">' + saturacaoHoras + ' horas</td></tr>' +
                        '<tr><td style="padding: 4px 0; color: #64748b;">Mês Mais Crítico:</td><td style="padding: 4px 0; font-weight: 700; color: #dc2626;">' + escaparHtml(mesMaisCritico) + '</td></tr>' +
                        '<tr><td style="padding: 4px 0; color: #64748b;">Servidor Crítico:</td><td style="padding: 4px 0; font-weight: 700; color: #dc2626;">' + escaparHtml(servidorCritico) + '</td></tr>' +
                    '</table>' +
                '</div>' +
                '<p style="font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 12px; margin-bottom: 0;">' +
                    'SorveSys · Envio automático de relatório de histórico sazonal.' +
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
                content: conteudoBuffer,
                contentType: contentType
            }
        ]
    });
}

module.exports = {
    obterDestinatarioGrupo,
    enviarRelatorioDiagnostico,
    enviarRelatorioExecutivo,
    enviarRelatorioHistoricoSazonal
};
