function preencherDadosOperador(dados) {
    var operador = dados && dados.operador ? dados.operador : {};
    var nome = operador.nomeUsuario || sessionStorage.getItem("NOME_USUARIO");
    var nomeLimpo = String(nome || "").replace(/#/g, "").trim();
    var perfil = sessionStorage.getItem("PERFIL_USUARIO");
    var empresa = operador.empresa || operador.razaoSocial || sessionStorage.getItem("EMPRESA_USUARIO");
    var praca = sessionStorage.getItem("NOME_PRACA");

    var elNome = document.getElementById("nomeUsuarioOperador")
        || document.getElementById("nome_operador");
    var elAvatar = document.getElementById("avatarUsuario")
        || document.getElementById("avatar_operador");
    var elDetalhe = document.getElementById("subtituloUsuarioOperador")
        || document.getElementById("perfil_operador");

    if (elNome) elNome.textContent = nomeLimpo || "-";

    if (elAvatar) {
        var partes = nomeLimpo ? nomeLimpo.split(/\s+/) : [];
        var iniciais = !partes.length
            ? "--"
            : partes.length >= 2
            ? (partes[0][0] + partes[partes.length - 1][0]).toUpperCase()
            : nomeLimpo.slice(0, 2).toUpperCase();
        elAvatar.textContent = iniciais;
    }

    var detalhe = empresa || praca || "";
    if (elDetalhe) {
        if (elDetalhe.id === "subtituloUsuarioOperador") {
            elDetalhe.textContent = "Operador NOC · " + (detalhe || perfil || "-");
        } else if (perfil || detalhe) {
            elDetalhe.textContent = perfil
                ? (detalhe ? perfil + " • " + detalhe : perfil)
                : detalhe;
        }
    }
}