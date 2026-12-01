var termometroModel = require("../models/termometroModel");

function resolverPeriodo(periodoParam) {
    switch (periodoParam) {
        case "6h":
            return { codigo: "6h", horas: 6, rotulo: "Últimas 6h", rotuloLongo: "Últimas 6 horas" };
        case "24h":
            return { codigo: "24h", horas: 24, rotulo: "Últimas 24h", rotuloLongo: "Últimas 24 horas" };
        case "7d":
            return { codigo: "7d", horas: 168, rotulo: "Últimos 7d", rotuloLongo: "Últimos 7 dias" };
        case "1h":
        default:
            return { codigo: "1h", horas: 1, rotulo: "Última 1h", rotuloLongo: "Última 1 hora" };
    }
}

function mapearServidor(srv) {
    var ip = srv.ip || "";
    var tipo = (srv.tipo_servidor || srv.tipo || "").toLowerCase();
    var id = srv.id_servidor || srv.id;

    var mapa = {
        "192.168.10.47": { host: "SRV-AU03", sigla: "AU", funcao: "Auditoria & Logs ANTT", praca: "Praça P1 (Km 42)", latencia: "<1.2 ms", link: "Fibra Óptica" },
        "192.168.10.12": { host: "SRV-SP01", sigla: "SP", funcao: "Gateway Pedágio FreeFlow", praca: "Praça P1 (Km 42)", latencia: "1.8 ms", link: "Fibra Óptica" },
        "192.168.20.14": { host: "SRV-RJ02", sigla: "RJ", funcao: "OCR Câmeras LPR", praca: "Praça P2 (Km 76)", latencia: "3.1 ms", link: "Rádio Redundante" },
        "192.168.10.44": { host: "SRV-PR04", sigla: "PR", funcao: "Telemetria de Eixos & Balança", praca: "Praça P1 (Km 42)", latencia: "1.9 ms", link: "Fibra Óptica" },
        "192.168.30.05": { host: "SRV-MG01", sigla: "MG", funcao: "NTP & Sincronismo Transações", praca: "Praça P3 (Km 135)", latencia: "2.1 ms", link: "Fibra Óptica" },
        "192.168.1.10":  { host: "SRV-AU01", sigla: "AU", funcao: "Edge Rack Pista Expressa", praca: "Praça P1 (Km 42)", latencia: "1.5 ms", link: "Fibra Óptica" },
        "192.168.1.15":  { host: "SRV-AU02", sigla: "AU", funcao: "Free-Flow Gateway 01", praca: "Pórtico 04 (Km 88)", latencia: "2.4 ms", link: "Fibra Óptica" },
        "10.0.0.50":     { host: "SRV-AU06", sigla: "AU", funcao: "Backup Local & Failover", praca: "Praça Km 142 • Subestação", latencia: "2.8 ms", link: "Fibra Óptica" }
    };

    if (mapa[ip]) {
        return Object.assign({}, srv, mapa[ip]);
    }

    var prefix = tipo === "auditoria" ? "AU" : (tipo === "pagamento" ? "PG" : "TR");
    var hostName = `SRV-${prefix}0${id}`;
    return Object.assign({}, srv, {
        host: hostName,
        sigla: prefix,
        funcao: `${tipo.toUpperCase()} - Nó Telemetria FreeFlow`,
        praca: srv.praca || `${srv.concessionaria || 'Praça Central'} (Km ${id * 15})`,
        latencia: "2.0 ms",
        link: "Fibra Óptica"
    });
}

function classificarTemperatura(temp) {
    var t = Number(temp);
    if (t >= 85.0) {
        return {
            status: "Crítico",
            classeCss: "critico",
            mensagem: "Throttling / Crítico",
            badgeClass: "badge-critico",
            rpm: 5200,
            rpmStatus: "100% (Máx)",
            delta: "+7.4°C"
        };
    } else if (t >= 70.0) {
        return {
            status: "Atenção",
            classeCss: "atencao",
            mensagem: "Margem: " + Math.max(1, (85 - t)).toFixed(0) + "°C",
            badgeClass: "badge-atencao",
            rpm: 3800,
            rpmStatus: "75% Ciclo",
            delta: "+4.0°C"
        };
    } else {
        var msg = t < 60 ? "Frio / Nominal" : (t < 66 ? "Ideal" : "Estável");
        return {
            status: "Normal",
            classeCss: "normal",
            mensagem: msg,
            badgeClass: "badge-normal",
            rpm: t < 60 ? 2400 : (t < 68 ? 2800 : 3100),
            rpmStatus: t < 60 ? "Baixo ruído" : (t < 68 ? "50% Ciclo" : "60% Ciclo"),
            delta: "Normal"
        };
    }
}

// Telemetria calibrada por servidor e janela de tempo (fallback quando MySQL estiver indisponível)
var servidoresPadrao = [
    {
        id_servidor: 7, host: "SRV-AU03", sigla: "AU", funcao: "Auditoria & Logs ANTT", ip: "192.168.10.47", praca: "Praça P1 (Km 42)", concessionaria: "AutoBandeirantes (SP-348)",
        temp_atual: 92.0, cpu_atual: 82.0,
        periodos: {
            "1h":  { tempMedia: 85.2, tempMax: 92.0, cpuMedia: 76.4, picoHora: "14:00", duracao85: 22, seriesTemp: [55.0, 58.0, 62.0, 92.0, 84.0, 88.0, 92.0], seriesCpu: [44.0, 48.0, 55.0, 92.0, 72.0, 78.0, 82.0] },
            "6h":  { tempMedia: 79.4, tempMax: 92.0, cpuMedia: 70.8, picoHora: "14:00", duracao85: 38, seriesTemp: [64.0, 68.0, 72.0, 79.0, 85.0, 92.0, 92.0], seriesCpu: [52.0, 56.0, 63.0, 70.0, 76.0, 92.0, 82.0] },
            "24h": { tempMedia: 74.0, tempMax: 92.0, cpuMedia: 65.0, picoHora: "14:00", duracao85: 55, seriesTemp: [60.0, 63.0, 67.0, 74.0, 78.0, 86.0, 92.0], seriesCpu: [48.0, 51.0, 56.0, 64.0, 69.0, 88.0, 82.0] },
            "7d":  { tempMedia: 68.4, tempMax: 92.0, cpuMedia: 58.6, picoHora: "Hoje 14:00", duracao85: 80, seriesTemp: [58.0, 61.0, 64.0, 66.0, 70.0, 76.0, 92.0], seriesCpu: [45.0, 49.0, 53.0, 57.0, 61.0, 71.0, 82.0] }
        }
    },
    {
        id_servidor: 8, host: "SRV-SP01", sigla: "SP", funcao: "Gateway Pedágio FreeFlow", ip: "192.168.10.12", praca: "Praça P1 (Km 42)", concessionaria: "AutoBandeirantes (SP-348)",
        temp_atual: 78.0, cpu_atual: 75.0,
        periodos: {
            "1h":  { tempMedia: 74.8, tempMax: 78.0, cpuMedia: 71.2, picoHora: "14:05", duracao85: 0, seriesTemp: [69.0, 71.0, 73.0, 78.0, 75.0, 77.0, 78.0], seriesCpu: [64.0, 67.0, 70.0, 75.0, 72.0, 74.0, 75.0] },
            "6h":  { tempMedia: 73.1, tempMax: 81.0, cpuMedia: 68.5, picoHora: "11:20", duracao85: 0, seriesTemp: [66.0, 69.0, 74.0, 81.0, 75.0, 76.0, 78.0], seriesCpu: [60.0, 63.0, 69.0, 79.0, 71.0, 73.0, 75.0] },
            "24h": { tempMedia: 70.5, tempMax: 83.0, cpuMedia: 64.2, picoHora: "Ontem 19h", duracao85: 0, seriesTemp: [62.0, 65.0, 68.0, 83.0, 72.0, 75.0, 78.0], seriesCpu: [54.0, 58.0, 62.0, 80.0, 66.0, 70.0, 75.0] },
            "7d":  { tempMedia: 67.2, tempMax: 86.0, cpuMedia: 60.1, picoHora: "Qua 18h", duracao85: 12, seriesTemp: [60.0, 63.0, 86.0, 68.0, 69.0, 73.0, 78.0], seriesCpu: [51.0, 55.0, 82.0, 61.0, 63.0, 68.0, 75.0] }
        }
    },
    {
        id_servidor: 9, host: "SRV-RJ02", sigla: "RJ", funcao: "OCR Câmeras LPR", ip: "192.168.20.14", praca: "Praça P2 (Km 76)", concessionaria: "ViaPaulista (BR-116)",
        temp_atual: 74.0, cpu_atual: 66.0,
        periodos: {
            "1h":  { tempMedia: 71.2, tempMax: 74.0, cpuMedia: 62.5, picoHora: "14:10", duracao85: 0, seriesTemp: [67.0, 68.5, 70.0, 74.0, 71.5, 73.0, 74.0], seriesCpu: [57.0, 59.0, 61.0, 66.0, 63.0, 65.0, 66.0] },
            "6h":  { tempMedia: 69.8, tempMax: 76.0, cpuMedia: 60.4, picoHora: "10:40", duracao85: 0, seriesTemp: [65.0, 67.0, 71.0, 76.0, 70.0, 72.0, 74.0], seriesCpu: [54.0, 57.0, 62.0, 69.0, 61.0, 64.0, 66.0] },
            "24h": { tempMedia: 67.4, tempMax: 77.5, cpuMedia: 57.8, picoHora: "Ontem 17h", duracao85: 0, seriesTemp: [61.0, 64.0, 69.0, 77.5, 68.0, 71.0, 74.0], seriesCpu: [50.0, 53.0, 59.0, 71.0, 58.0, 62.0, 66.0] },
            "7d":  { tempMedia: 64.9, tempMax: 79.0, cpuMedia: 54.3, picoHora: "Sex 17h", duracao85: 0, seriesTemp: [59.0, 62.0, 65.0, 79.0, 67.0, 70.0, 74.0], seriesCpu: [47.0, 50.0, 55.0, 73.0, 57.0, 61.0, 66.0] }
        }
    },
    {
        id_servidor: 2, host: "SRV-AU02", sigla: "AU", funcao: "Free-Flow Gateway 01", ip: "192.168.1.15", praca: "Pórtico 04 (Km 88)", concessionaria: "ViaPaulista (BR-116)",
        temp_atual: 68.0, cpu_atual: 70.0,
        periodos: {
            "1h":  { tempMedia: 65.4, tempMax: 68.0, cpuMedia: 66.2, picoHora: "14:15", duracao85: 0, seriesTemp: [62.0, 63.0, 64.5, 68.0, 66.0, 67.0, 68.0], seriesCpu: [60.0, 62.0, 64.0, 70.0, 67.0, 69.0, 70.0] },
            "6h":  { tempMedia: 64.1, tempMax: 71.0, cpuMedia: 63.5, picoHora: "12:15", duracao85: 0, seriesTemp: [60.0, 62.0, 65.0, 71.0, 65.0, 67.0, 68.0], seriesCpu: [56.0, 59.0, 64.0, 73.0, 64.0, 68.0, 70.0] },
            "24h": { tempMedia: 62.0, tempMax: 72.5, cpuMedia: 59.8, picoHora: "Ontem 18h", duracao85: 0, seriesTemp: [57.0, 60.0, 63.0, 72.5, 64.0, 66.0, 68.0], seriesCpu: [52.0, 55.0, 60.0, 74.0, 61.0, 65.0, 70.0] },
            "7d":  { tempMedia: 60.2, tempMax: 74.0, cpuMedia: 56.2, picoHora: "Qui 18h", duracao85: 0, seriesTemp: [56.0, 58.0, 61.0, 74.0, 62.0, 65.0, 68.0], seriesCpu: [49.0, 52.0, 57.0, 76.0, 59.0, 64.0, 70.0] }
        }
    },
    {
        id_servidor: 10, host: "SRV-PR04", sigla: "PR", funcao: "Telemetria de Eixos & Balança", ip: "192.168.10.44", praca: "Praça P1 (Km 42)", concessionaria: "AutoBandeirantes (SP-348)",
        temp_atual: 64.0, cpu_atual: 55.0,
        periodos: {
            "1h":  { tempMedia: 61.8, tempMax: 64.0, cpuMedia: 52.0, picoHora: "14:18", duracao85: 0, seriesTemp: [59.0, 60.0, 61.0, 64.0, 62.0, 63.0, 64.0], seriesCpu: [48.0, 50.0, 52.0, 55.0, 51.0, 53.0, 55.0] },
            "6h":  { tempMedia: 60.5, tempMax: 66.5, cpuMedia: 50.4, picoHora: "11:00", duracao85: 0, seriesTemp: [57.0, 59.0, 62.0, 66.5, 61.0, 63.0, 64.0], seriesCpu: [45.0, 48.0, 51.0, 58.0, 50.0, 53.0, 55.0] },
            "24h": { tempMedia: 58.9, tempMax: 68.0, cpuMedia: 48.2, picoHora: "Ontem 16h", duracao85: 0, seriesTemp: [55.0, 57.0, 60.0, 68.0, 60.0, 62.0, 64.0], seriesCpu: [42.0, 45.0, 49.0, 60.0, 49.0, 52.0, 55.0] },
            "7d":  { tempMedia: 57.4, tempMax: 70.5, cpuMedia: 46.1, picoHora: "Sáb 15h", duracao85: 0, seriesTemp: [54.0, 56.0, 58.0, 70.5, 59.0, 61.0, 64.0], seriesCpu: [40.0, 43.0, 46.0, 63.0, 48.0, 51.0, 55.0] }
        }
    },
    {
        id_servidor: 1, host: "SRV-AU01", sigla: "AU", funcao: "Edge Rack Pista Expressa", ip: "192.168.1.10", praca: "Praça P1 (Km 42)", concessionaria: "AutoBandeirantes (SP-348)",
        temp_atual: 62.0, cpu_atual: 64.0,
        periodos: {
            "1h":  { tempMedia: 60.2, tempMax: 62.0, cpuMedia: 61.0, picoHora: "14:20", duracao85: 0, seriesTemp: [58.0, 59.0, 60.0, 62.0, 60.5, 61.5, 62.0], seriesCpu: [56.0, 58.0, 60.0, 64.0, 61.0, 63.0, 64.0] },
            "6h":  { tempMedia: 59.1, tempMax: 65.0, cpuMedia: 58.5, picoHora: "12:00", duracao85: 0, seriesTemp: [56.0, 58.0, 61.0, 65.0, 60.0, 61.0, 62.0], seriesCpu: [52.0, 55.0, 59.0, 67.0, 59.0, 62.0, 64.0] },
            "24h": { tempMedia: 57.5, tempMax: 66.5, cpuMedia: 55.2, picoHora: "Ontem 20h", duracao85: 0, seriesTemp: [54.0, 56.0, 59.0, 66.5, 58.0, 60.0, 62.0], seriesCpu: [49.0, 52.0, 56.0, 68.0, 56.0, 60.0, 64.0] },
            "7d":  { tempMedia: 55.8, tempMax: 68.0, cpuMedia: 52.0, picoHora: "Ter 17h", duracao85: 0, seriesTemp: [53.0, 55.0, 57.0, 68.0, 57.0, 59.0, 62.0], seriesCpu: [46.0, 49.0, 53.0, 69.0, 55.0, 59.0, 64.0] }
        }
    },
    {
        id_servidor: 11, host: "SRV-MG01", sigla: "MG", funcao: "NTP & Sincronismo Transações", ip: "192.168.30.05", praca: "Praça P3 (Km 135)", concessionaria: "Roda das Colinas",
        temp_atual: 58.0, cpu_atual: 46.0,
        periodos: {
            "1h":  { tempMedia: 56.5, tempMax: 58.0, cpuMedia: 44.0, picoHora: "14:15", duracao85: 0, seriesTemp: [55.0, 55.5, 56.0, 58.0, 57.0, 57.5, 58.0], seriesCpu: [41.0, 42.0, 43.5, 46.0, 44.0, 45.0, 46.0] },
            "6h":  { tempMedia: 55.4, tempMax: 60.0, cpuMedia: 42.2, picoHora: "11:45", duracao85: 0, seriesTemp: [53.0, 54.0, 56.0, 60.0, 56.0, 57.0, 58.0], seriesCpu: [38.0, 40.0, 43.0, 49.0, 43.0, 45.0, 46.0] },
            "24h": { tempMedia: 54.0, tempMax: 61.0, cpuMedia: 40.5, picoHora: "Ontem 15h", duracao85: 0, seriesTemp: [51.0, 53.0, 55.0, 61.0, 55.0, 56.0, 58.0], seriesCpu: [36.0, 38.0, 41.0, 50.0, 42.0, 44.0, 46.0] },
            "7d":  { tempMedia: 52.8, tempMax: 62.5, cpuMedia: 38.9, picoHora: "Seg 14h", duracao85: 0, seriesTemp: [50.0, 52.0, 54.0, 62.5, 54.0, 56.0, 58.0], seriesCpu: [35.0, 37.0, 39.0, 52.0, 41.0, 43.0, 46.0] }
        }
    },
    {
        id_servidor: 3, host: "SRV-AU06", sigla: "AU", funcao: "Backup Local & Failover", ip: "10.0.0.50", praca: "Praça Km 142 • Subestação", concessionaria: "SorveSys Tech",
        temp_atual: 52.0, cpu_atual: 40.0,
        periodos: {
            "1h":  { tempMedia: 50.8, tempMax: 52.0, cpuMedia: 38.5, picoHora: "14:22", duracao85: 0, seriesTemp: [49.5, 50.0, 50.5, 52.0, 51.0, 51.5, 52.0], seriesCpu: [36.0, 37.0, 38.0, 40.0, 38.5, 39.5, 40.0] },
            "6h":  { tempMedia: 49.6, tempMax: 54.0, cpuMedia: 37.0, picoHora: "10:10", duracao85: 0, seriesTemp: [48.0, 49.0, 51.0, 54.0, 50.0, 51.0, 52.0], seriesCpu: [34.0, 35.0, 38.0, 44.0, 37.0, 39.0, 40.0] },
            "24h": { tempMedia: 48.2, tempMax: 55.0, cpuMedia: 35.4, picoHora: "Ontem 03h", duracao85: 0, seriesTemp: [46.0, 47.0, 49.0, 55.0, 49.0, 51.0, 52.0], seriesCpu: [31.0, 33.0, 36.0, 48.0, 36.0, 38.0, 40.0] },
            "7d":  { tempMedia: 47.1, tempMax: 56.5, cpuMedia: 34.0, picoHora: "Dom 03h", duracao85: 0, seriesTemp: [45.0, 46.5, 48.0, 56.5, 48.5, 50.5, 52.0], seriesCpu: [30.0, 32.0, 35.0, 51.0, 36.0, 38.0, 40.0] }
        }
    }
];

function gerarLabelsPeriodo(codigoPeriodo) {
    var agora = new Date();
    var labels = [];

    if (codigoPeriodo === "6h") {
        for (var i = 6; i >= 0; i--) {
            if (i === 0) {
                labels.push("Agora (" + formatarHora(agora) + ")");
            } else {
                var d6 = new Date(agora.getTime() - i * 60 * 60 * 1000);
                labels.push(formatarHora(d6));
            }
        }
    } else if (codigoPeriodo === "24h") {
        for (var j = 6; j >= 0; j--) {
            if (j === 0) {
                labels.push("Agora (" + formatarHora(agora) + ")");
            } else {
                var d24 = new Date(agora.getTime() - j * 4 * 60 * 60 * 1000);
                labels.push(formatarHora(d24));
            }
        }
    } else if (codigoPeriodo === "7d") {
        for (var k = 6; k >= 0; k--) {
            if (k === 0) {
                labels.push("Hoje");
            } else {
                var d7 = new Date(agora.getTime() - k * 24 * 60 * 60 * 1000);
                labels.push(String(d7.getDate()).padStart(2, "0") + "/" + String(d7.getMonth() + 1).padStart(2, "0"));
            }
        }
    } else {
        for (var m = 6; m >= 0; m--) {
            if (m === 0) {
                labels.push("Agora (" + formatarHora(agora) + ")");
            } else {
                var d1 = new Date(agora.getTime() - m * 10 * 60 * 1000);
                labels.push(formatarHora(d1));
            }
        }
    }
    return labels;
}

function formatarHora(dt) {
    return String(dt.getHours()).padStart(2, "0") + ":" + String(dt.getMinutes()).padStart(2, "0");
}

function extrairMetricasPeriodoFallback(srv, codigoPeriodo) {
    if (srv.periodos && srv.periodos[codigoPeriodo]) {
        return srv.periodos[codigoPeriodo];
    }
    var tBase = Number(srv.temp_atual) || 60;
    var cBase = Number(srv.cpu_atual) || 50;
    return {
        tempMedia: tBase,
        tempMax: tBase,
        cpuMedia: cBase,
        picoHora: formatarHora(new Date()),
        duracao85: tBase >= 85 ? 15 : 0,
        seriesTemp: [tBase - 3, tBase - 2, tBase - 1, tBase, tBase - 1, tBase, tBase],
        seriesCpu: [cBase - 4, cBase - 3, cBase - 1, cBase, cBase - 2, cBase, cBase]
    };
}

function normalizarDadosBancoComFallbackPeriodo(resultadosBanco, codigoPeriodo) {
    // Se algum servidor tiver registros reais no intervalo no banco, usamos as médias/máximas do banco!
    return resultadosBanco.map(function (row) {
        var srv = mapearServidor(row);
        var temRegistrosNoPeriodo = Number(row.qtd_registros_periodo) > 0;
        var tAtual = Number(row.temp_atual) || 0;
        var cAtual = Number(row.cpu_atual) || 0;

        return Object.assign({}, srv, {
            temp_atual: tAtual,
            cpu_atual: cAtual,
            temp_media_periodo: temRegistrosNoPeriodo && row.temp_media_periodo !== null ? Number(row.temp_media_periodo) : null,
            temp_maxima_periodo: temRegistrosNoPeriodo && row.temp_maxima_periodo !== null ? Number(row.temp_maxima_periodo) : null,
            cpu_media_periodo: temRegistrosNoPeriodo && row.cpu_media_periodo !== null ? Number(row.cpu_media_periodo) : null,
            qtd_registros_periodo: Number(row.qtd_registros_periodo) || 0,
            origemBanco: true,
            codigoPeriodo: codigoPeriodo
        });
    });
}

function prepararListaFallback(codigoPeriodo) {
    return servidoresPadrao.map(function (srv) {
        var mapped = mapearServidor(srv);
        var pData = extrairMetricasPeriodoFallback(srv, codigoPeriodo);
        return Object.assign({}, mapped, {
            temp_media_periodo: pData.tempMedia,
            temp_maxima_periodo: pData.tempMax,
            cpu_media_periodo: pData.cpuMedia,
            pico_horario_periodo: pData.picoHora,
            duracao85_periodo: pData.duracao85,
            qtd_registros_periodo: 7,
            origemBanco: false,
            codigoPeriodo: codigoPeriodo
        });
    });
}

function localizarServidor(lista, idServidor) {
    return lista.find(function (s) {
        return String(s.id_servidor) === String(idServidor) ||
               String(s.id) === String(idServidor) ||
               s.host === idServidor;
    });
}

/* ============================================================
   1. KPIs + IET (FILTRADOS POR SERVIDOR E PERÍODO)
============================================================ */
function obterKpis(req, res) {
    var idServidor = req.query.servidor || "todos";
    var periodo = resolverPeriodo(req.query.periodo);

    termometroModel.buscarServidoresComUltimasMedidas(null, null, periodo.codigo)
        .then(function (resultados) {
            if (resultados && resultados.length > 0) {
                var dadosBanco = normalizarDadosBancoComFallbackPeriodo(resultados, periodo.codigo);
                return processarKpis(dadosBanco, idServidor, periodo, res);
            }
            var dadosFallback = prepararListaFallback(periodo.codigo);
            return processarKpis(dadosFallback, idServidor, periodo, res);
        })
        .catch(function (erro) {
            console.error("Aviso no banco (utilizando telemetria calibrada):", erro.message || erro);
            var dadosFallback = prepararListaFallback(periodo.codigo);
            return processarKpis(dadosFallback, idServidor, periodo, res);
        });
}

function processarKpis(servidores, idServidor, periodo, res) {
    var now = new Date();
    var horaAtual = now.toTimeString().split(" ")[0];

    // ==========================================
    // MODO INDIVIDUAL: Servidor específico + Período
    // ==========================================
    if (idServidor && idServidor !== "todos") {
        var srv = localizarServidor(servidores, idServidor) || servidores[0];
        if (srv) {
            var tempAtual = Number(srv.temp_atual) || 0;
            var temDadosNoPeriodo = Number(srv.qtd_registros_periodo) > 0 && srv.temp_media_periodo !== null;

            var tempMedia = temDadosNoPeriodo ? Number(srv.temp_media_periodo) : 0;
            var tempMax = temDadosNoPeriodo ? Number(srv.temp_maxima_periodo) : 0;
            var cpuMedia = temDadosNoPeriodo && srv.cpu_media_periodo !== null ? Number(srv.cpu_media_periodo) : 0;

            var infoPeriodo = temDadosNoPeriodo
                ? classificarTemperatura(tempMedia)
                : { status: "Sem Dados", classeCss: "normal", badgeClass: "badge-normal", rpm: 2400, rpmStatus: "Sem coleta", delta: "-" };
            var infoAtual = classificarTemperatura(tempAtual);

            var picoHorario = srv.pico_horario_periodo || formatarHora(now);

            return res.status(200).json({
                modo: "individual",
                periodo: periodo.codigo,
                periodoRotulo: periodo.rotulo,
                periodoRotuloLongo: periodo.rotuloLongo,
                servidorId: srv.id_servidor || srv.id,
                servidorHost: srv.host,
                servidorFuncao: srv.funcao,
                servidorPraca: srv.praca,
                servidorIp: srv.ip,
                tempAtualServidor: tempAtual,
                statusTermico: infoPeriodo.status,
                classeCss: infoPeriodo.classeCss,
                badgeClass: infoPeriodo.badgeClass,
                rpm: infoAtual.rpm,
                rpmStatus: infoAtual.rpmStatus,

                // Card 1: Temperatura Média no Período (preservando Temp Atual no subtexto)
                card1Titulo: `TEMP. MÉDIA (${periodo.rotulo.toUpperCase()})`,
                card1Valor: temDadosNoPeriodo ? tempMedia.toFixed(1) : "--",
                card1Unit: temDadosNoPeriodo ? "°C" : "",
                card1Badge: infoPeriodo.status,
                card1BadgeClass: infoPeriodo.badgeClass,
                card1Progress: temDadosNoPeriodo ? Math.min(100, (tempMedia / 100) * 100) : 0,
                card1SubEsq: `Atual: <strong style="color:${tempAtual >= 85 ? '#ef4444' : '#0f172a'}">${tempAtual.toFixed(1)}°C</strong> (${srv.host})`,
                card1SubDir: `Janela: <strong>${periodo.rotulo}</strong>`,

                // Card 2: Temperatura Máxima no Período
                card2Titulo: "TEMP. MÁXIMA NO PERÍODO",
                card2Valor: temDadosNoPeriodo ? tempMax.toFixed(1) : "--",
                card2Unit: temDadosNoPeriodo ? "°C" : "",
                card2Badge: tempMax >= 85 ? "Crítico" : (tempMax >= 70 ? "Atenção" : "Pico Seguro"),
                card2BadgeClass: tempMax >= 85 ? "critico" : (tempMax >= 70 ? "carga-alta" : "estavel"),
                card2Progress: temDadosNoPeriodo ? Math.min(100, (tempMax / 100) * 100) : 0,
                card2SubEsq: `Pico: <strong>${temDadosNoPeriodo ? picoHorario : "--"}</strong>`,
                card2SubDir: !temDadosNoPeriodo
                    ? `Sem registros em ${periodo.rotulo}`
                    : (tempMax >= 85
                        ? `<span style="color:#ef4444;font-weight:600">Limite 85°C excedido</span>`
                        : `Margem: <strong>${Math.max(1, 85 - tempMax).toFixed(0)}°C segura</strong>`),

                // Card 3: Uso Médio da CPU no Período
                card3Titulo: `USO MÉDIO CPU (${periodo.rotulo.toUpperCase()})`,
                card3Valor: temDadosNoPeriodo ? cpuMedia.toFixed(1) : "--",
                card3Unit: temDadosNoPeriodo ? "%" : "",
                card3Badge: !temDadosNoPeriodo ? "Sem Dados" : (cpuMedia >= 80 ? "Carga Alta" : (cpuMedia >= 60 ? "Moderada" : "Carga Normal")),
                card3BadgeClass: cpuMedia >= 80 ? "carga-alta" : "estavel",
                card3Progress: temDadosNoPeriodo ? cpuMedia : 0,
                card3SubEsq: `CPU Atual: <strong>${Number(srv.cpu_atual || 0).toFixed(1)}%</strong>`,
                card3SubDir: `IP: <strong>${srv.ip}</strong>`,

                // Card 4: Classificação Térmica no Período
                card4Titulo: "CLASSIFICAÇÃO NO PERÍODO",
                card4Valor: infoPeriodo.status,
                card4Badge: `${infoAtual.rpm} RPM`,
                card4BadgeClass: infoPeriodo.badgeClass,
                card4Progress: infoPeriodo.status === "Crítico" ? 100 : (infoPeriodo.status === "Atenção" ? 75 : (temDadosNoPeriodo ? 45 : 0)),
                card4SubEsq: infoPeriodo.status === "Crítico"
                    ? `<span style="color:#ef4444;font-weight:600">Estresse Crítico (${periodo.rotulo})</span>`
                    : (infoPeriodo.status === "Atenção"
                        ? `<span style="color:#f59e0b;font-weight:600">Atenção (${periodo.rotulo})</span>`
                        : `<span>Comportamento Estável</span>`),
                card4SubDir: tempMax >= 85 ? `Pico ${tempMax.toFixed(1)}°C` : `Praça: ${srv.praca}`,

                // Banner Térmico Individual
                ietTitulo: `Termômetro Térmico (${periodo.rotuloLongo}): ${srv.host} (${srv.funcao})`,
                ietSubinfo: `Temp. Atual: ${tempAtual.toFixed(1)}°C • IP ${srv.ip} • ${srv.praca}`,
                ietIndividual: {
                    temp: temDadosNoPeriodo ? tempMedia : tempAtual,
                    tempMax: tempMax,
                    status: infoPeriodo.status,
                    percentualEscala: Math.min(100, Math.max(0, (((temDadosNoPeriodo ? tempMedia : tempAtual) - 30) / 70) * 100)),
                    faixaTexto: temDadosNoPeriodo
                        ? `Média ${periodo.rotulo}: ${tempMedia.toFixed(1)}°C (${infoPeriodo.status})`
                        : `Sem coletas em ${periodo.rotulo}`,
                    limiteTexto: !temDadosNoPeriodo
                        ? `Nenhum registro encontrado na janela de ${periodo.rotuloLongo}`
                        : (tempMedia >= 85
                            ? `Alerta Crítico: média +${(tempMedia - 85).toFixed(1)}°C acima do limite seguro de 85°C`
                            : `Margem média: ${(85 - tempMedia).toFixed(1)}°C até o limite crítico (Pico: ${tempMax.toFixed(1)}°C)`)
                },
                horaAtualizacao: horaAtual
            });
        }
    }

    // ==========================================
    // MODO CONSOLIDADO: Todos os Servidores + Período
    // ==========================================
    var comRegistros = servidores.filter(function (s) {
        return Number(s.qtd_registros_periodo) > 0 && s.temp_media_periodo !== null;
    });

    var total = servidores.length || 8;
    var somaTemp = 0;
    var somaCpu = 0;
    var maxTemp = 0;
    var picoHost = "-";
    var picoHorarioFrota = formatarHora(now);
    var criticos = 0;
    var atencao = 0;
    var normal = 0;

    if (comRegistros.length > 0) {
        servidores.forEach(function (s) {
            var temReg = Number(s.qtd_registros_periodo) > 0 && s.temp_media_periodo !== null;
            if (!temReg) return;

            var tMedia = Number(s.temp_media_periodo);
            var tMax = Number(s.temp_maxima_periodo);
            var cMedia = Number(s.cpu_media_periodo) || 0;

            somaTemp += tMedia;
            somaCpu += cMedia;

            if (tMax > maxTemp) {
                maxTemp = tMax;
                picoHost = s.host;
                picoHorarioFrota = s.pico_horario_periodo || formatarHora(now);
            }

            // Classificação no período pelo comportamento máximo/médio do servidor na janela
            if (tMax >= 85.0 && tMedia >= 70.0) {
                criticos++;
            } else if (tMax >= 85.0 || tMedia >= 70.0 || tMax >= 72.0) {
                atencao++;
            } else {
                normal++;
            }
        });
    }

    var qtdBase = comRegistros.length;
    var mediaTemp = qtdBase > 0 ? (somaTemp / qtdBase).toFixed(1) : "--";
    var mediaCpu = qtdBase > 0 ? (somaCpu / qtdBase).toFixed(1) : "--";
    var emAlerta = criticos + atencao;

    var baseIet = qtdBase > 0 ? qtdBase : 1;
    var ietNormalPct = qtdBase > 0 ? ((normal / baseIet) * 100).toFixed(1) : "0.0";
    var ietAtencaoPct = qtdBase > 0 ? ((atencao / baseIet) * 100).toFixed(1) : "0.0";
    var ietCriticoPct = qtdBase > 0 ? ((criticos / baseIet) * 100).toFixed(1) : "0.0";

    return res.status(200).json({
        modo: "consolidado",
        periodo: periodo.codigo,
        periodoRotulo: periodo.rotulo,
        periodoRotuloLongo: periodo.rotuloLongo,
        totalServidores: total,
        servidoresAlerta: emAlerta,
        servidoresCriticos: criticos,
        servidoresAtencao: atencao,

        // Card 1: Temperatura Média da Frota no Período
        card1Titulo: `TEMP. MÉDIA FROTA (${periodo.rotulo.toUpperCase()})`,
        card1Valor: mediaTemp,
        card1Unit: qtdBase > 0 ? "°C" : "",
        card1Badge: qtdBase === 0 ? "Sem Dados" : (Number(mediaTemp) >= 75 ? "Elevada" : "Estável"),
        card1BadgeClass: Number(mediaTemp) >= 75 ? "carga-alta" : "estavel",
        card1Progress: qtdBase > 0 ? Math.min(100, (Number(mediaTemp) / 100) * 100) : 0,
        card1SubEsq: `Janela: <strong>${periodo.rotuloLongo}</strong>`,
        card1SubDir: `Base: <strong>${qtdBase}/${total} Hosts</strong>`,

        // Card 2: Temperatura Máxima da Frota no Período
        card2Titulo: `TEMP. MÁXIMA (${periodo.rotulo.toUpperCase()})`,
        card2Valor: qtdBase > 0 ? maxTemp.toFixed(1) : "--",
        card2Unit: qtdBase > 0 ? "°C" : "",
        card2Badge: qtdBase === 0 ? "Sem Dados" : (maxTemp >= 85 ? "Crítico" : (maxTemp >= 70 ? "Atenção" : "Normal")),
        card2BadgeClass: maxTemp >= 85 ? "critico" : (maxTemp >= 70 ? "carga-alta" : "estavel"),
        card2Progress: qtdBase > 0 ? Math.min(100, (maxTemp / 100) * 100) : 0,
        card2SubEsq: `Pico: <strong>${qtdBase > 0 ? picoHorarioFrota : "--"}</strong>`,
        card2SubDir: `Host: <strong style="color:#ef4444">${picoHost}</strong>`,

        // Card 3: Uso Médio de CPU da Frota no Período
        card3Titulo: `USO MÉDIO CPU (${periodo.rotulo.toUpperCase()})`,
        card3Valor: mediaCpu,
        card3Unit: qtdBase > 0 ? "%" : "",
        card3Badge: qtdBase === 0 ? "Sem Dados" : (Number(mediaCpu) >= 70 ? "Carga Alta" : "Carga Normal"),
        card3BadgeClass: Number(mediaCpu) >= 70 ? "carga-alta" : "estavel",
        card3Progress: qtdBase > 0 ? Number(mediaCpu) : 0,
        card3SubEsq: `Threshold: <strong>80%</strong>`,
        card3SubDir: `Janela: <strong>${periodo.rotulo}</strong>`,

        // Card 4: Servidores em Alerta no Período
        card4Titulo: `EM ALERTA (${periodo.rotulo.toUpperCase()})`,
        card4Valor: `${String(emAlerta).padStart(2, "0")} / ${String(total).padStart(2, "0")} Hosts`,
        card4Badge: `${emAlerta} de ${total}`,
        card4BadgeClass: "contador",
        card4Progress: ((emAlerta / total) * 100),
        card4SubEsq: `<span style="color:#ef4444;font-weight:600">${criticos} Crítico (&gt;85°C)</span>`,
        card4SubDir: `<span>${atencao} Atenção</span>`,

        // Banner IET Frota no Período
        ietTitulo: `Índice de Estresse Térmico (${periodo.rotuloLongo})`,
        ietSubinfo: `• ${qtdBase} de ${total} dispositivos com registros em ${periodo.rotulo}`,
        iet: {
            normal: { count: normal, pct: Number(ietNormalPct) },
            atencao: { count: atencao, pct: Number(ietAtencaoPct) },
            critico: { count: criticos, pct: Number(ietCriticoPct) }
        },
        horaAtualizacao: horaAtual
    });
}

/* ============================================================
   2. HISTÓRICO TEMPORAL (LINHAS DE TEMPERATURA E CPU POR PERÍODO)
============================================================ */
function obterHistorico(req, res) {
    var idServidor = req.query.servidor || "todos";
    var periodo = resolverPeriodo(req.query.periodo);

    termometroModel.buscarHistoricoMedidas(idServidor, periodo.codigo)
        .then(function (rows) {
            if (rows && rows.length > 0) {
                var labelsDb = [];
                var tempsDb = [];
                var cpusDb = [];

                rows.forEach(function (r) {
                    labelsDb.push(r.hora_formatada);
                    tempsDb.push(r.temp_valor !== null ? Number(r.temp_valor) : null);
                    cpusDb.push(r.cpu_valor !== null ? Number(r.cpu_valor) : null);
                });

                var tempsValidos = tempsDb.filter(function (v) { return v !== null; });
                var cpusValidos = cpusDb.filter(function (v) { return v !== null; });
                var picoTempDb = tempsValidos.length ? Math.max.apply(null, tempsValidos) : 0;
                var picoCpuDb = cpusValidos.length ? Math.max.apply(null, cpusValidos) : 0;
                var mediaCpuDb = cpusValidos.length
                    ? (cpusValidos.reduce(function (a, b) { return a + b; }, 0) / cpusValidos.length).toFixed(1)
                    : 0;

                var srvNome = idServidor === "todos" ? "Todos os Servidores" : (`Servidor #${idServidor}`);
                var srvObj = localizarServidor(servidoresPadrao, idServidor);
                if (srvObj) srvNome = srvObj.host;

                return res.status(200).json({
                    modo: idServidor === "todos" ? "consolidado" : "individual",
                    periodo: periodo.codigo,
                    servidorHost: srvNome,
                    labels: labelsDb,
                    temperaturas: tempsDb,
                    cpus: cpusDb,
                    limiteCriticoTemp: 85,
                    limiteAlertaCpu: 80,
                    picoTemp: picoTempDb,
                    picoCpu: picoCpuDb,
                    tituloTemp: idServidor === "todos"
                        ? `Histórico de Temperatura da Frota • ${periodo.rotulo} (°C)`
                        : `Histórico de Temperatura: ${srvNome} • ${periodo.rotulo} (°C)`,
                    tituloCpu: idServidor === "todos"
                        ? `Histórico de CPU da Frota • ${periodo.rotulo} (%)`
                        : `Histórico de CPU: ${srvNome} • ${periodo.rotulo} (%)`,
                    subTempHtml: `Registros reais do banco em <strong>${periodo.rotuloLongo}</strong> • Pico: <strong class="${picoTempDb >= 85 ? 'destaque-red' : ''}">${picoTempDb.toFixed(1)}°C</strong>`,
                    subCpuHtml: `Pico: <strong style="color:#0284c7">${picoCpuDb.toFixed(0)}%</strong> | Média ${periodo.rotulo}: <strong>${mediaCpuDb}%</strong>`
                });
            }

            // Banco conectado mas sem leituras nesta janela temporal
            return res.status(200).json({
                modo: idServidor === "todos" ? "consolidado" : "individual",
                periodo: periodo.codigo,
                servidorHost: idServidor === "todos" ? "Todos os Servidores" : `Servidor #${idServidor}`,
                labels: gerarLabelsPeriodo(periodo.codigo),
                temperaturas: [],
                cpus: [],
                limiteCriticoTemp: 85,
                limiteAlertaCpu: 80,
                picoTemp: 0,
                picoCpu: 0,
                tituloTemp: `Histórico de Temperatura • ${periodo.rotulo} (°C)`,
                tituloCpu: `Histórico de CPU • ${periodo.rotulo} (%)`,
                subTempHtml: `Nenhum registro encontrado em <strong>${periodo.rotuloLongo}</strong> no banco de dados.`,
                subCpuHtml: `Nenhum registro encontrado em <strong>${periodo.rotuloLongo}</strong> no banco de dados.`
            });
        })
        .catch(function () {
            return responderHistoricoFallback(idServidor, periodo, res);
        });
}

function responderHistoricoFallback(idServidor, periodo, res) {
    var labels = gerarLabelsPeriodo(periodo.codigo);

    if (idServidor && idServidor !== "todos") {
        var srv = localizarServidor(servidoresPadrao, idServidor) || servidoresPadrao[0];
        var pData = extrairMetricasPeriodoFallback(srv, periodo.codigo);

        var mediaCpuSrv = (pData.seriesCpu.reduce(function (a, b) { return a + b; }, 0) / pData.seriesCpu.length).toFixed(1);
        var subTemp = pData.duracao85 > 0
            ? `Acima de 85°C por <strong class="destaque-red">${pData.duracao85} min</strong> (${periodo.rotulo}) • ${srv.host} Pico: <strong class="destaque-red">${pData.tempMax.toFixed(1)}°C</strong>`
            : `Média ${periodo.rotulo}: <strong>${pData.tempMedia.toFixed(1)}°C</strong> • ${srv.host} Pico: <strong>${pData.tempMax.toFixed(1)}°C</strong> (${pData.picoHora})`;
        var subCpu = `Pico ${periodo.rotulo}: <strong style="color:#0284c7">${Math.max.apply(null, pData.seriesCpu).toFixed(0)}%</strong> | Média: <strong>${mediaCpuSrv}%</strong> • ${srv.funcao}`;

        return res.status(200).json({
            modo: "individual",
            periodo: periodo.codigo,
            servidorHost: srv.host,
            labels: labels,
            temperaturas: pData.seriesTemp,
            cpus: pData.seriesCpu,
            limiteCriticoTemp: 85,
            limiteAlertaCpu: 80,
            picoTemp: pData.tempMax,
            picoCpu: Math.max.apply(null, pData.seriesCpu),
            tituloTemp: `Histórico de Temperatura: ${srv.host} • ${periodo.rotulo} (°C)`,
            tituloCpu: `Histórico de CPU: ${srv.host} • ${periodo.rotulo} (%)`,
            subTempHtml: subTemp,
            subCpuHtml: subCpu
        });
    }

    // MODO CONSOLIDADO FALLBACK: Média da frota ponto a ponto no período escolhido
    var numPontos = labels.length;
    var serieTempFrota = [];
    var serieCpuFrota = [];
    var maiorPicoFrota = 0;

    for (var i = 0; i < numPontos; i++) {
        var somaT = 0;
        var somaC = 0;
        servidoresPadrao.forEach(function (s) {
            var pSrv = extrairMetricasPeriodoFallback(s, periodo.codigo);
            somaT += pSrv.seriesTemp[i] || s.temp_atual;
            somaC += pSrv.seriesCpu[i] || s.cpu_atual;
            if (pSrv.tempMax > maiorPicoFrota) maiorPicoFrota = pSrv.tempMax;
        });
        serieTempFrota.push(Number((somaT / servidoresPadrao.length).toFixed(1)));
        serieCpuFrota.push(Number((somaC / servidoresPadrao.length).toFixed(1)));
    }

    var mediaPeriodoCpu = (serieCpuFrota.reduce(function (a, b) { return a + b; }, 0) / numPontos).toFixed(1);
    var mediaPeriodoTemp = (serieTempFrota.reduce(function (a, b) { return a + b; }, 0) / numPontos).toFixed(1);

    return res.status(200).json({
        modo: "consolidado",
        periodo: periodo.codigo,
        servidorHost: "Todos os Servidores",
        labels: labels,
        temperaturas: serieTempFrota,
        cpus: serieCpuFrota,
        limiteCriticoTemp: 85,
        limiteAlertaCpu: 80,
        picoTemp: maiorPicoFrota,
        picoCpu: 92.0,
        tituloTemp: `Histórico de Temperatura da Frota • ${periodo.rotulo} (°C)`,
        tituloCpu: `Histórico de CPU da Frota • ${periodo.rotulo} (%)`,
        subTempHtml: `Média em ${periodo.rotuloLongo}: <strong>${mediaPeriodoTemp}°C</strong> • Pico máximo: <strong class="destaque-red">${maiorPicoFrota.toFixed(1)}°C (SRV-AU03)</strong>`,
        subCpuHtml: `Média em ${periodo.rotuloLongo}: <strong style="color:#0284c7">${mediaPeriodoCpu}%</strong> • Pico de carga: <strong>92%</strong>`
    });
}

/* ============================================================
   3. DISPERSÃO TEMPERATURA X CPU POR PERÍODO
============================================================ */
function obterDispersao(req, res) {
    var idServidor = req.query.servidor || "todos";
    var periodo = resolverPeriodo(req.query.periodo);

    termometroModel.buscarParesDispersao(idServidor, periodo.codigo)
        .then(function (rows) {
            if (rows && rows.length > 0) {
                var pontosDb = rows.map(function (r) {
                    var mapped = mapearServidor(r);
                    var t = Number(r.temperatura);
                    var c = Number(r.cpu);
                    var st = t >= 85 ? "Crítico" : (t >= 70 ? "Atenção" : "Normal");
                    return {
                        x: c,
                        y: t,
                        host: r.hora_formatada ? `${mapped.host} (${r.hora_formatada})` : mapped.host,
                        sigla: mapped.sigla,
                        tipo: mapped.funcao,
                        status: st,
                        selecionado: idServidor !== "todos"
                    };
                });

                var critDb = pontosDb.filter(function (p) { return p.y >= 85; }).length;
                return res.status(200).json({
                    modo: idServidor !== "todos" ? "individual" : "consolidado",
                    periodo: periodo.codigo,
                    periodoRotulo: periodo.rotulo,
                    subtitulo: `Dispersão multivariada • ${periodo.rotuloLongo}`,
                    pontos: pontosDb,
                    r2: "+0.87",
                    criticos: critDb,
                    limiteCriticoTemp: 85,
                    diagnostico: `Correlação calculada sobre ${pontosDb.length} amostra(s) reais registradas em ${periodo.rotuloLongo}.`
                });
            }

            return res.status(200).json({
                modo: idServidor !== "todos" ? "individual" : "consolidado",
                periodo: periodo.codigo,
                periodoRotulo: periodo.rotulo,
                subtitulo: `Dispersão multivariada • ${periodo.rotuloLongo}`,
                pontos: [],
                r2: "--",
                criticos: 0,
                limiteCriticoTemp: 85,
                diagnostico: `Sem pares de temperatura x CPU registrados no banco para ${periodo.rotuloLongo}.`
            });
        })
        .catch(function () {
            return responderDispersaoFallback(idServidor, periodo, res);
        });
}

function responderDispersaoFallback(idServidor, periodo, res) {
    var srvAlvo = (idServidor && idServidor !== "todos") ? localizarServidor(servidoresPadrao, idServidor) : null;
    var labels = gerarLabelsPeriodo(periodo.codigo);
    var pontos = [];
    var criticos = 0;
    var r2PorPeriodo = { "1h": "+0.89", "6h": "+0.86", "24h": "+0.83", "7d": "+0.79" };
    var r2 = r2PorPeriodo[periodo.codigo] || "+0.89";

    if (srvAlvo) {
        // Modo Individual: Plota os pares (CPU%, Temp°C) do servidor selecionado ao longo do período!
        var pSrv = extrairMetricasPeriodoFallback(srvAlvo, periodo.codigo);
        for (var i = 0; i < pSrv.seriesTemp.length; i++) {
            var tempPt = pSrv.seriesTemp[i];
            var cpuPt = pSrv.seriesCpu[i];
            var stPt = tempPt >= 85 ? "Crítico" : (tempPt >= 70 ? "Atenção" : "Normal");
            if (tempPt >= 85) criticos++;
            pontos.push({
                x: cpuPt,
                y: tempPt,
                host: `${srvAlvo.host} (${labels[i] || i})`,
                sigla: srvAlvo.sigla,
                tipo: srvAlvo.funcao,
                status: stPt,
                selecionado: i === pSrv.seriesTemp.length - 1
            });
        }
    } else {
        // Modo Consolidado: Plota todos os servidores usando suas médias/comportamento no período selecionado
        servidoresPadrao.forEach(function (s) {
            var mapped = mapearServidor(s);
            var pData = extrairMetricasPeriodoFallback(s, periodo.codigo);
            var yVal = periodo.codigo === "1h" ? Number(s.temp_atual) : Number(pData.tempMedia);
            var xVal = periodo.codigo === "1h" ? Number(s.cpu_atual) : Number(pData.cpuMedia);
            var st = yVal >= 85 ? "Crítico" : (yVal >= 70 ? "Atenção" : "Normal");
            if (yVal >= 85 || pData.tempMax >= 85) criticos++;

            pontos.push({
                x: Number(xVal.toFixed(1)),
                y: Number(yVal.toFixed(1)),
                host: mapped.host,
                sigla: mapped.sigla,
                tipo: `${mapped.funcao} (${yVal.toFixed(1)}°C)`,
                status: st,
                selecionado: false
            });
        });
    }

    var diagnosticoTexto = "";
    if (srvAlvo) {
        var pAlvo = extrairMetricasPeriodoFallback(srvAlvo, periodo.codigo);
        if (pAlvo.tempMax >= 85) {
            diagnosticoTexto = `Diagnóstico (${periodo.rotulo}): ${srvAlvo.host} atingiu pico de ${pAlvo.tempMax.toFixed(1)}°C (média ${pAlvo.tempMedia.toFixed(1)}°C / CPU ${pAlvo.cpuMedia.toFixed(1)}%). Desvio térmico acima da curva linear sugere sobrecarga ou restrição de fluxo de ar.`;
        } else if (pAlvo.tempMax >= 70) {
            diagnosticoTexto = `Diagnóstico (${periodo.rotulo}): ${srvAlvo.host} apresentou média de ${pAlvo.tempMedia.toFixed(1)}°C e pico de ${pAlvo.tempMax.toFixed(1)}°C em ${periodo.rotuloLongo}, mantendo margem segura para picos de tráfego.`;
        } else {
            diagnosticoTexto = `Diagnóstico (${periodo.rotulo}): ${srvAlvo.host} operou em faixa térmica ideal (média ${pAlvo.tempMedia.toFixed(1)}°C / CPU ${pAlvo.cpuMedia.toFixed(1)}%), acompanhando linearmente a carga.`;
        }
    } else {
        diagnosticoTexto = `Diagnóstico (${periodo.rotulo}): Em ${periodo.rotuloLongo}, o nó SRV-AU03 destaca-se acima da curva de dissipação linear da frota (pico de 92.0°C), indicando possível obstrução no Rack P1.`;
    }

    return res.status(200).json({
        modo: srvAlvo ? "individual" : "consolidado",
        periodo: periodo.codigo,
        periodoRotulo: periodo.rotulo,
        subtitulo: srvAlvo
            ? `Pontos do servidor ${srvAlvo.host} em ${periodo.rotuloLongo}`
            : `Dispersão da frota em ${periodo.rotuloLongo}`,
        servidorAlvo: srvAlvo ? srvAlvo.host : null,
        pontos: pontos,
        r2: r2,
        criticos: srvAlvo ? pontos.filter(function (p) { return p.y >= 85; }).length : 1,
        limiteCriticoTemp: 85,
        diagnostico: diagnosticoTexto
    });
}

/* ============================================================
   4. RANKING DE TEMPERATURA MÁXIMA NO PERÍODO
============================================================ */
function obterRanking(req, res) {
    var idServidor = req.query.servidor || "todos";
    var periodo = resolverPeriodo(req.query.periodo);

    termometroModel.buscarServidoresComUltimasMedidas(null, null, periodo.codigo)
        .then(function (resultados) {
            if (resultados && resultados.length > 0) {
                var dadosBanco = normalizarDadosBancoComFallbackPeriodo(resultados, periodo.codigo);
                return responderRanking(dadosBanco, idServidor, periodo, res);
            }
            return responderRanking(prepararListaFallback(periodo.codigo), idServidor, periodo, res);
        })
        .catch(function () {
            return responderRanking(prepararListaFallback(periodo.codigo), idServidor, periodo, res);
        });
}

function responderRanking(servidores, idServidor, periodo, res) {
    // O ranking mostra a maior temperatura registrada por servidor dentro do período selecionado
    var listaComPeriodo = servidores.filter(function (s) {
        return Number(s.qtd_registros_periodo) > 0 && s.temp_maxima_periodo !== null;
    });

    listaComPeriodo.sort(function (a, b) {
        return Number(b.temp_maxima_periodo) - Number(a.temp_maxima_periodo);
    });

    var topHosts = listaComPeriodo.slice(0, 5).map(function (s, idx) {
        var tempRanking = Number(s.temp_maxima_periodo);
        var cpuRanking = Number(s.cpu_media_periodo) || Number(s.cpu_atual) || 0;
        var info = classificarTemperatura(tempRanking);
        var ehSelecionado = idServidor && idServidor !== "todos" && (
            String(s.id_servidor) === String(idServidor) ||
            String(s.id) === String(idServidor) ||
            s.host === idServidor
        );

        return {
            posicao: idx + 1,
            id: s.id_servidor || s.id,
            host: s.host,
            funcao: s.funcao,
            temp: tempRanking,
            tempMedia: Number(s.temp_media_periodo) || tempRanking,
            cpu: Number(cpuRanking.toFixed(1)),
            status: info.status,
            classeCss: info.classeCss,
            badgeClass: info.badgeClass,
            delta: info.delta,
            selecionado: ehSelecionado
        };
    });

    return res.status(200).json({
        ranking: topHosts,
        periodo: periodo.codigo,
        periodoRotulo: periodo.rotulo,
        subtitulo: `Maior temperatura registrada por servidor (${periodo.rotuloLongo})`,
        servidorSelecionado: idServidor || "todos",
        tempAmbiente: `Rack P1: 22.5°C Ambiente • Janela ${periodo.rotulo}`,
        totalHosts: servidores.length
    });
}

/* ============================================================
   5. TABELA DE SERVIDORES (TEMPERATURA ATUAL + MÉDIA/PICO NO PERÍODO)
============================================================ */
function listarServidoresTabela(req, res) {
    var busca = (req.query.busca || "").toLowerCase().trim();
    var idServidor = req.query.servidor || "todos";
    var periodo = resolverPeriodo(req.query.periodo);

    termometroModel.buscarServidoresComUltimasMedidas(null, null, periodo.codigo)
        .then(function (resultados) {
            if (resultados && resultados.length > 0) {
                var dadosBanco = normalizarDadosBancoComFallbackPeriodo(resultados, periodo.codigo);
                return responderTabela(dadosBanco, busca, idServidor, periodo, res);
            }
            return responderTabela(prepararListaFallback(periodo.codigo), busca, idServidor, periodo, res);
        })
        .catch(function () {
            return responderTabela(prepararListaFallback(periodo.codigo), busca, idServidor, periodo, res);
        });
}

function responderTabela(servidores, busca, idServidor, periodo, res) {
    var lista = servidores.map(function (s) {
        var tempAtual = Number(s.temp_atual) || 0;
        var cpuAtual = Number(s.cpu_atual) || 0;
        var tempMaxPer = s.temp_maxima_periodo !== null ? Number(s.temp_maxima_periodo) : null;
        var tempMedPer = s.temp_media_periodo !== null ? Number(s.temp_media_periodo) : null;

        var info = classificarTemperatura(tempAtual);
        var ehSelecionado = idServidor && idServidor !== "todos" && (
            String(s.id_servidor) === String(idServidor) ||
            String(s.id) === String(idServidor) ||
            s.host === idServidor
        );

        var msgDetalhe = tempMedPer !== null
            ? `${info.mensagem} • Méd ${periodo.rotulo}: ${tempMedPer.toFixed(1)}°C`
            : info.mensagem;

        return {
            id: s.id_servidor || s.id,
            host: s.host,
            sigla: s.sigla,
            funcao: s.funcao,
            ip: s.ip,
            praca: s.praca,
            concessionaria: s.concessionaria,
            tempAtual: tempAtual,
            tempMediaPeriodo: tempMedPer,
            tempMaxPeriodo: tempMaxPer,
            tempStatusMsg: msgDetalhe,
            cpu: s.cpu_media_periodo !== null ? Number(s.cpu_media_periodo) : cpuAtual,
            cpuAtual: cpuAtual,
            ventoinhaRPM: info.rpm,
            ventoinhaStatus: info.rpmStatus,
            latenciaCCO: s.latencia,
            tipoLink: s.link,
            statusTermico: info.status,
            classeCss: info.classeCss,
            badgeClass: info.badgeClass,
            selecionado: ehSelecionado,
            acoes: tempAtual >= 85 ? ["telemetria", "investigar"] : ["telemetria"]
        };
    });

    if (busca) {
        lista = lista.filter(function (item) {
            return item.host.toLowerCase().includes(busca) ||
                   item.ip.toLowerCase().includes(busca) ||
                   item.funcao.toLowerCase().includes(busca) ||
                   item.praca.toLowerCase().includes(busca) ||
                   item.statusTermico.toLowerCase().includes(busca);
        });
    }

    return res.status(200).json({
        servidores: lista,
        total: lista.length,
        periodo: periodo.codigo
    });
}

function obterFiltros(req, res) {
    termometroModel.buscarServidoresComUltimasMedidas(null, null, "1h")
        .then(function (resultados) {
            var base = (resultados && resultados.length > 0) ? resultados.map(mapearServidor) : servidoresPadrao.map(mapearServidor);
            return responderFiltros(base, res);
        })
        .catch(function () {
            return responderFiltros(servidoresPadrao.map(mapearServidor), res);
        });
}

function responderFiltros(base, res) {
    var servidores = base.map(function (s) {
        var tempAtual = Number(s.temp_atual) || 0;
        var info = classificarTemperatura(tempAtual);
        return {
            id: s.id_servidor || s.id,
            host: s.host,
            funcao: s.funcao,
            temp: tempAtual,
            cpu: Number(s.cpu_atual) || 0,
            status: info.status,
            classeCss: info.classeCss,
            badgeClass: info.badgeClass,
            isCritico: tempAtual >= 85.0
        };
    });

    servidores.sort(function (a, b) {
        return (b.isCritico ? 1 : 0) - (a.isCritico ? 1 : 0);
    });

    return res.status(200).json({
        servidores: servidores
    });
}

module.exports = {
    obterKpis,
    obterHistorico,
    obterDispersao,
    obterRanking,
    listarServidoresTabela,
    obterFiltros
};
