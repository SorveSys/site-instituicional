function preencherDadosOperador() {
    var nome = sessionStorage.getItem("NOME_USUARIO");
    var perfil = sessionStorage.getItem("PERFIL_USUARIO");
    var empresa = sessionStorage.getItem("EMPRESA_USUARIO");
    var praca = sessionStorage.getItem("NOME_PRACA");

    var elNome = document.getElementById("nomeUsuarioOperador")
        || document.getElementById("nome_operador");
    var elAvatar = document.getElementById("avatarUsuario")
        || document.getElementById("avatar_operador");
    var elDetalhe = document.getElementById("subtituloUsuarioOperador")
        || document.getElementById("perfil_operador");

    if (nome && elNome) elNome.textContent = nome;

    if (nome && elAvatar) {
        var partes = nome.trim().split(/\s+/);
        var iniciais = partes.length >= 2
            ? (partes[0][0] + partes[partes.length - 1][0]).toUpperCase()
            : nome.slice(0, 2).toUpperCase();
        elAvatar.textContent = iniciais;
    }

    var detalhe = praca || empresa || "";
    if (elDetalhe) {
        if (elDetalhe.id === "subtituloUsuarioOperador") {
            elDetalhe.textContent = "Operador NOC · " + (detalhe || perfil || "");
        } else if (perfil || detalhe) {
            elDetalhe.textContent = perfil
                ? (detalhe ? perfil + " • " + detalhe : perfil)
                : detalhe;
        }
    }
}