var ambiente_processo = 'producao';
// var ambiente_processo = 'desenvolvimento';
var caminho_env = ambiente_processo === 'producao' ? '.env' : '.env.dev';

var path = require("path");

require("dotenv").config({
    path: path.resolve(__dirname, caminho_env)
});

var express = require("express");
var cors = require("cors");

var PORTA_APP = process.env.APP_PORT;
var HOST_APP = process.env.APP_HOST;

var app = express();

// ======================================================
// IMPORTAÇÃO DOS ROUTERS
// ======================================================

var indexRouter = require("./src/routes/index");
var usuarioRouter = require("./src/routes/usuarios");
var empresasRouter = require("./src/routes/empresas");
var concessionariaRouter = require("./src/routes/concessionaria");
var servidoresRouter = require("./src/routes/servidores");
var termometroRouter = require("./src/routes/termometro");
var alyRouter = require("./src/routes/alyRoute");
var chamadosRouter = require("./src/routes/chamados");
var monitoramentoRouter = require("./src/routes/monitoramento");
var diagnosticoRouter = require("./src/routes/diagnosticos");
var relatorioRouter = require("./src/routes/relatorios");
var termometroRouter = require("./src/routes/termometro");
var preditivaRouter = require("./src/routes/preditiva");

// ======================================================
// MIDDLEWARES
// ======================================================

app.use(express.json({ limit: "12mb" }));
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, "public")));

app.use(cors());

// ======================================================
// PÁGINAS
// ======================================================

var paginas = {
    "/": "index.html",
    "/login": "login.html",
    "/cadastro": "cadastro-empresa.html",
    "/cadastro-concessionaria": "cadastro-concessionaria.html",
    "/cadastro-servidor": "cadastro-servidor.html",
    "/cadastro-empresa": "cadastro-empresa.html",
    "/cadastro-usuario": "cadastro-usuario.html",
    "/overview": "overview.html",
    "/overview-gestor": "dashboard-executiva.html",
    "/dashboard-executiva": "dashboard-executiva.html",
    "/historico-sazonal": "historico-sazonal.html",
    "/dashboard": "dashboard.html",
    "/dashboardMelissa": "dashboardMelissa.html",
    "/diagnostico": "diagnostico.html",
    "/dashboard-termometro": "dashboard-termometro.html",
    "/monitoramento-danilo": "dashboard-termometro.html",
    "/analise-preditiva": "analise-preditiva.html",
};

Object.keys(paginas).forEach(function (rota) {
    app.get(rota, function (req, res) {
        res.sendFile(path.join(__dirname, "public", paginas[rota]));
    });
});

// ======================================================
// ROTAS DA API
// ======================================================

app.use("/", indexRouter);
app.use("/", indexRouter);
app.use("/api/aly", alyRouter);app.use("/", indexRouter);
app.use("/api/aly", alyRouter);
app.use("/usuarios", usuarioRouter);
app.use("/usuarios", usuarioRouter);app.use("/api/aly", alyRouter);
app.use("/usuarios", usuarioRouter);
app.use("/empresas", empresasRouter);
app.use("/concessionarias", concessionariaRouter);
app.use("/servidores", servidoresRouter);
app.use("/chamados", chamadosRouter);
app.use("/monitoramento", monitoramentoRouter);
app.use("/diagnosticos", diagnosticoRouter);
app.use("/relatorios", relatorioRouter);
app.use("/termometro", termometroRouter);
app.use("/preditiva", preditivaRouter);

// ======================================================
// INICIALIZAÇÃO DO SERVIDOR
// ======================================================

app.listen(PORTA_APP, "0.0.0.0", function () {
    console.log(`
    ##   ##  ######   #####             ####       ##     ######     ##              ##  ##    ####    ######  
    ##   ##  ##       ##  ##            ## ##     ####      ##      ####             ##  ##     ##         ##  
    ##   ##  ##       ##  ##            ##  ##   ##  ##     ##     ##  ##            ##  ##     ##        ##   
    ## # ##  ####     #####    ######   ##  ##   ######     ##     ######   ######   ##  ##     ##       ##    
    #######  ##       ##  ##            ##  ##   ##  ##     ##     ##  ##            ##  ##     ##      ##     
    ### ###  ##       ##  ##            ## ##    ##  ##     ##     ##  ##             ####      ##     ##      
    ##   ##  ######   #####             ####     ##  ##     ##     ##  ##              ##      ####    ######  

    Servidor do seu site já está rodando!
    Acesse: http://${HOST_APP}:${PORTA_APP}

    Ambiente: ${process.env.AMBIENTE_PROCESSO}

    Se desenvolvimento, você está se conectando ao banco local.
    Se producao, você está se conectando ao banco remoto.

    Para alterar o ambiente, configure a variável AMBIENTE_PROCESSO.
    `);
});
