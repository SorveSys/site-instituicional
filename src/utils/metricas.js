var METRICAS = {
    cpu: {
        id: 2,
        nome: "Uso da CPU",
        unidade: "%",
        limiteNormal: 70,
        limiteCritico: 85,
        direcaoRisco: "crescente",
        minimo: 0,
        maximo: 100
    },

    temperatura: {
        id: 1,
        nome: "Temperatura da CPU",
        unidade: "°C",
        limiteNormal: 70,
        limiteCritico: 80,
        direcaoRisco: "crescente",
        minimo: null,
        maximo: null
    },

    ram: {
        id: 3,
        nome: "Uso da memória RAM",
        unidade: "%",
        limiteNormal: 75,
        limiteCritico: 90,
        direcaoRisco: "crescente",
        minimo: 0,
        maximo: 100
    },

    discoUso: {
        id: 4,
        nome: "Espaço em uso do disco",
        unidade: "%",
        limiteNormal: 75,
        limiteCritico: 90,
        direcaoRisco: "crescente",
        minimo: 0,
        maximo: 100
    },

    discoDisponivel: {
        id: 5,
        nome: "Espaço disponível do disco",
        unidade: "%",
        limiteNormal: 25,
        limiteCritico: 10,
        direcaoRisco: "decrescente",
        minimo: 0,
        maximo: 100
    },

    latencia: {
        id: 6,
        nome: "Latência entre servidores",
        unidade: "ms",
        limiteNormal: 5,
        limiteCritico: 20,
        direcaoRisco: "crescente",
        minimo: 0,
        maximo: null
    }
};

function buscarMetricaPorId(id) {
    return Object.values(METRICAS).find(function (metrica) {
        return metrica.id === Number(id);
    }) || null;
}

function classificarMetrica(chave, valor) {
    var metrica = METRICAS[chave];

    if (!metrica || valor === null ||
        valor === undefined || valor === "") {
        return null;
    }

    valor = Number(valor);

    if (!Number.isFinite(valor)) {
        return null;
    }

    if (
        (metrica.minimo !== null && valor < metrica.minimo) ||
        (metrica.maximo !== null && valor > metrica.maximo)
    ) {
        return null;
    }

    if (metrica.direcaoRisco === "decrescente") {
        if (valor < metrica.limiteCritico) {
            return "critico";
        }

        if (valor < metrica.limiteNormal) {
            return "moderado";
        }

        return "normal";
    }

    if (valor > metrica.limiteCritico) {
        return "critico";
    }

    if (valor > metrica.limiteNormal) {
        return "moderado";
    }

    return "normal";
}

module.exports = {
    METRICAS,
    buscarMetricaPorId,
    classificarMetrica
};