
var mysql = require("mysql2");
var path = require("path");

// Carrega as variáveis de ambiente caso ainda não tenham sido carregadas
if (!process.env.DB_USER) {
    var ambiente = process.env.AMBIENTE_PROCESSO || "desenvolvimento";
    var arquivoEnv = ambiente === "producao" ? ".env" : ".env.dev";
    require("dotenv").config({ path: path.resolve(__dirname, "..", "..", arquivoEnv) });
}

var pool = null;

function getMySqlConfig() {
    return {
        host: process.env.DB_HOST || "127.0.0.1",
        database: process.env.DB_DATABASE || "sorvesys_db",
        user: process.env.DB_USER || "root",
        password: process.env.DB_PASSWORD,
        port: Number(process.env.DB_PORT) || 3306,
        charset: "utf8mb4",
        allowPublicKeyRetrieval: true,
        connectTimeout: 20000,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
        enableKeepAlive: true,
        keepAliveInitialDelay: 10000
    };
}

function getPool() {
    if (!pool) {
        pool = mysql.createPool(getMySqlConfig());
    }
    return pool;
}

function executar(instrucao, valores) {

    if (
        process.env.AMBIENTE_PROCESSO !== "producao" &&
        process.env.AMBIENTE_PROCESSO !== "desenvolvimento"
    ) {
        console.log(
            "\nO AMBIENTE (producao ou desenvolvimento) NÃO FOI DEFINIDO.\n"
        );

        return Promise.reject(
            new Error("AMBIENTE NÃO CONFIGURADO")
        );
    }

    return new Promise(function (resolve, reject) {
        getPool().query(
            instrucao,
            valores || [],
            function (erro, resultados) {
                if (erro) {
                    console.error("Erro SQL/MySQL:", erro.sqlMessage || erro.message);
                    return reject(erro);
                }

                resolve(resultados);
            }
        );
    });
}

module.exports = {
    executar
};
