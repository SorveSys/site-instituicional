
const HORA_MS = 60 * 60 * 1000;

const CONFIGURACAO = {
    minimoRegistros: 30,
    minimoDuracaoMinutos: 60,
    janelaHistoricaHoras: 24,
    maximoAtrasoMinutos: 15,
    horizontesPermitidos: [1, 2, 3, 6, 12],
    intervaloPrevisaoMinutos: 15,
    toleranciaTendencia: 0.01
};


// ========================================
// MÉDIA ARITMÉTICA
// ========================================

function calcularMedia(valores) {
    if (valores.length === 0) {
        return null;
    }

    var soma = valores.reduce(function (total, valor) {
        return total + valor;
    }, 0);

    return soma / valores.length;
}


// ========================================
// DESVIO PADRÃO POPULACIONAL
// ========================================

function calcularDesvioPadrao(valores) {
    if (valores.length === 0) {
        return null;
    }

    var media = calcularMedia(valores);

    var variancia = calcularMedia(
        valores.map(function (valor) {
            return Math.pow(valor - media, 2);
        })
    );

    return Math.sqrt(variancia);
}


// ========================================
// PREPARAÇÃO DO HISTÓRICO
// ========================================

function prepararHistorico(registros, metrica, dataReferencia) {

    var referencia = new Date(dataReferencia).getTime();

    if (!Number.isFinite(referencia)) {
        return [];
    }

    var inicioJanela =
        referencia - CONFIGURACAO.janelaHistoricaHoras * HORA_MS;

    var pontos = [];

    for (var registro of registros) {

        if (
            registro.valor === null ||
            registro.valor === undefined ||
            registro.valor === ""
        ) {
            continue;
        }

        var valor = Number(registro.valor);
        var timestamp = new Date(registro.dt_hora).getTime();

        if (
            !Number.isFinite(valor) ||
            !Number.isFinite(timestamp)
        ) {
            continue;
        }

        if (timestamp < inicioJanela || timestamp > referencia) {
            continue;
        }

        if (
            metrica.minimo !== null &&
            valor < metrica.minimo
        ) {
            continue;
        }

        if (
            metrica.maximo !== null &&
            valor > metrica.maximo
        ) {
            continue;
        }

        pontos.push({
            timestamp: timestamp,
            dataHora: new Date(timestamp).toISOString(),
            x: (timestamp - referencia) / HORA_MS,
            y: valor
        });
    }

    pontos.sort(function (a, b) {
        return a.timestamp - b.timestamp;
    });

    return pontos;
}


// ========================================
// VALIDAÇÃO DO HISTÓRICO
// ========================================

function validarHistorico(pontos, dataReferencia) {

    if (pontos.length === 0) {
        return {
            valido: false,
            motivo: "Nenhum registro disponível no período."
        };
    }

    var primeiro = pontos[0];
    var ultimo = pontos[pontos.length - 1];

    var duracaoMinutos =
        (ultimo.timestamp - primeiro.timestamp) / 60000;

    var atrasoMinutos =
        (new Date(dataReferencia).getTime() - ultimo.timestamp)
        / 60000;

    var timestampsUnicos = new Set(
        pontos.map(function (ponto) {
            return ponto.timestamp;
        })
    ).size;

    var coberturaPercentual =
        (duracaoMinutos / (24 * 60)) * 100;

    var resultado = {
        valido: true,
        quantidade: pontos.length,
        timestampsUnicos: timestampsUnicos,
        duracaoMinutos: duracaoMinutos,
        atrasoMinutos: atrasoMinutos,
        coberturaPercentual: coberturaPercentual,
        historicoIncompleto: duracaoMinutos < 1440,
        primeiraColeta: primeiro.dataHora,
        ultimaColeta: ultimo.dataHora
    };

    if (timestampsUnicos < CONFIGURACAO.minimoRegistros) {
        resultado.valido = false;
        resultado.motivo = "Quantidade insuficiente de coletas.";
    }

    else if (
        duracaoMinutos < CONFIGURACAO.minimoDuracaoMinutos
    ) {
        resultado.valido = false;
        resultado.motivo = "Duração insuficiente do histórico.";
    }

    else if (
        atrasoMinutos > CONFIGURACAO.maximoAtrasoMinutos
    ) {
        resultado.valido = false;
        resultado.motivo = "Os dados estão desatualizados.";
    }

    return resultado;
}


// ========================================
// REGRESSÃO LINEAR
// ========================================

function calcularRegressaoLinear(pontos) {

    if (pontos.length < 2) {
        return null;
    }

    var valoresX = pontos.map(function (ponto) {
        return ponto.x;
    });

    var valoresY = pontos.map(function (ponto) {
        return ponto.y;
    });

    var mediaX = calcularMedia(valoresX);
    var mediaY = calcularMedia(valoresY);

    var numerador = 0;
    var denominador = 0;

    for (var ponto of pontos) {

        numerador +=
            (ponto.x - mediaX) *
            (ponto.y - mediaY);

        denominador += Math.pow(
            ponto.x - mediaX, 2
        );
    }

    if (denominador === 0) {
        return null;
    }

    var a = numerador / denominador;
    var b = mediaY - a * mediaX;

    var somaTotal = 0;
    var somaResidual = 0;

    for (var ponto of pontos) {

        var previsto = a * ponto.x + b;

        somaTotal += Math.pow(
            ponto.y - mediaY, 2
        );

        somaResidual += Math.pow(
            ponto.y - previsto, 2
        );
    }

    var r2 = somaTotal === 0
        ? null
        : 1 - somaResidual / somaTotal;

    return {
        a: a,
        b: b,
        r2: r2,
        media: mediaY,
        derivada: a,
        desvioPadrao: calcularDesvioPadrao(valoresY)
    };
}


// ========================================
// IDENTIFICAÇÃO DA TENDÊNCIA
// ========================================

function identificarTendencia(derivada) {

    if (derivada > CONFIGURACAO.toleranciaTendencia) {
        return "crescente";
    }

    if (derivada < -CONFIGURACAO.toleranciaTendencia) {
        return "decrescente";
    }

    return "estavel";
}


// ========================================
// PREVISÃO DE VALOR
// ========================================

function preverValor(modelo, tempo) {
    return modelo.a * tempo + modelo.b;
}


// ========================================
// VALIDAÇÃO DOS LIMITES FÍSICOS
// ========================================

function limitarValor(valor, metrica) {

    if (metrica.minimo !== null) {
        valor = Math.max(metrica.minimo, valor);
    }

    if (metrica.maximo !== null) {
        valor = Math.min(metrica.maximo, valor);
    }

    return valor;
}


// ========================================
// GERAÇÃO DOS PONTOS FUTUROS
// ========================================

function gerarPrevisao(
    modelo,
    metrica,
    horizonteHoras,
    dataReferencia
) {

    if (
        !CONFIGURACAO.horizontesPermitidos.includes(
            horizonteHoras
        )
    ) {
        throw new Error("Horizonte de previsão inválido.");
    }

    var previsoes = [];

    var referencia = new Date(dataReferencia).getTime();

    var totalMinutos = horizonteHoras * 60;

    for (
        var minutos = 0;
        minutos <= totalMinutos;
        minutos += CONFIGURACAO.intervaloPrevisaoMinutos
    ) {

        var tempo = minutos / 60;

        var valorBruto = preverValor(modelo, tempo);

        var valorLimitado = limitarValor(
            valorBruto,
            metrica
        );

        previsoes.push({
            dataHora: new Date(
                referencia + minutos * 60000
            ).toISOString(),

            tempoHoras: tempo,
            valor: valorLimitado,
            valorBruto: valorBruto,
            extrapolacao: valorBruto !== valorLimitado
        });
    }

    return previsoes;
}


// ========================================
// TEMPO ATÉ O LIMITE CRÍTICO
// ========================================

function calcularTempoAteLimite(
    modelo,
    metrica,
    horizonteHoras
) {

    var valorInicial = modelo.b;
    var limite = metrica.limiteCritico;

    var riscoCrescente =
        metrica.direcaoRisco === "crescente";

    var jaCritico = riscoCrescente
        ? valorInicial > limite
        : valorInicial < limite;

    if (jaCritico) {
        return {
            horas: 0,
            situacao: "modelo_inicia_em_regiao_critica"
        };
    }

    var aproximandoDoLimite = riscoCrescente
        ? modelo.a > 0
        : modelo.a < 0;

    if (!aproximandoDoLimite) {
        return {
            horas: null,
            situacao: "sem_tendencia_de_cruzamento"
        };
    }

    var tempo = (limite - modelo.b) / modelo.a;

    if (!Number.isFinite(tempo) || tempo < 0) {
        return {
            horas: null,
            situacao: "sem_previsao"
        };
    }

    if (tempo > horizonteHoras) {
        return {
            horas: null,
            situacao: "fora_do_horizonte"
        };
    }

    return {
        horas: tempo,
        situacao: "limite_previsto"
    };
}


// ========================================
// EXPORTAÇÕES
// ========================================

module.exports = {
    CONFIGURACAO,
    calcularMedia,
    calcularDesvioPadrao,
    prepararHistorico,
    validarHistorico,
    calcularRegressaoLinear,
    identificarTendencia,
    preverValor,
    limitarValor,
    gerarPrevisao,
    calcularTempoAteLimite
};
