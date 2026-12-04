import math
import textwrap


NAVY = "142338"
NAVY_LIGHT = "253B56"
ORANGE = "F97316"
RED = "DC2626"
AMBER = "D97706"
GREEN = "059669"
INK = "1F2937"
MUTED = "64748B"
LINE = "DCE3EB"
PALE = "F5F7FA"
WHITE = "FFFFFF"
PAGE_W = 595
PAGE_H = 842


def _rgb(hex_color):
    return tuple(int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4))


def _color(hex_color, stroke=False):
    return " ".join(f"{value:.3f}" for value in _rgb(hex_color)) + (" RG" if stroke else " rg")


def _pdf_text(value):
    data = str(value).encode("cp1252", errors="replace")
    return data.replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")


def _text(commands, x, y, value, size=9, color=INK, bold=False):
    commands.append(
        b"BT /" + (b"F2" if bold else b"F1") + b" " + str(size).encode("ascii") +
        b" Tf " + _color(color).encode("ascii") + b" " +
        f"{x:.2f} {y:.2f}".encode("ascii") + b" Td (" + _pdf_text(value) + b") Tj ET"
    )


def _rect(commands, x, y, width, height, fill=None, border=None, border_width=0.7):
    commands.append(b"q")
    if fill:
        commands.append(_color(fill).encode("ascii"))
    if border:
        commands.append(_color(border, True).encode("ascii"))
        commands.append(f"{border_width:.2f} w".encode("ascii"))
    commands.append(f"{x:.2f} {y:.2f} {width:.2f} {height:.2f} re".encode("ascii"))
    commands.append(b"B" if fill and border else (b"f" if fill else b"S"))
    commands.append(b"Q")


def _line(commands, x1, y1, x2, y2, color=LINE, width=0.7, dash=False):
    commands.append(b"q")
    commands.append(_color(color, True).encode("ascii"))
    commands.append(f"{width:.2f} w".encode("ascii"))
    commands.append(b"[3 3] 0 d" if dash else b"[] 0 d")
    commands.append(f"{x1:.2f} {y1:.2f} m {x2:.2f} {y2:.2f} l S".encode("ascii"))
    commands.append(b"Q")


def _short(value, limit):
    value = " ".join(str(value or "").split())
    if len(value) <= limit:
        return value
    return value[:max(0, limit - 1)] + "…"


def _finite_values(values):
    result = []
    for value in values if isinstance(values, list) else []:
        try:
            number = float(value)
            result.append(number if math.isfinite(number) else None)
        except (TypeError, ValueError):
            result.append(None)
    return result


def _header(commands, page, compact=False):
    height = 66 if compact else 82
    _rect(commands, 0, PAGE_H - height, PAGE_W, height, fill=NAVY)
    _rect(commands, 0, PAGE_H - height, 7, height, fill=ORANGE)
    _text(commands, 34, PAGE_H - 27, "SORVESYS NOC  |  MONITORAMENTO DE SERVIDORES", 8, "D4DFEA", True)
    _text(commands, 34, PAGE_H - 52, "Relatório Estresse térmico", 19 if not compact else 16, WHITE, True)
    if not compact:
        _text(commands, 34, PAGE_H - 68, "Relatório de temperatura, CPU e condição operacional", 8.5, "D4DFEA")
    _text(commands, 524, PAGE_H - 27, f"{page:02d}", 8, "D4DFEA", True)
    return PAGE_H - height


def _metadata(commands, report, top):
    servidor = _short(report.get("servidor") or "Todos os servidores", 23)
    periodo = _short(report.get("periodo") or "—", 20)
    empresa = _short(report.get("empresa") or "SorveSys NOC", 28)
    praca = _short(report.get("praca") or "Todas", 20)
    gerado = _short(report.get("geradoEm") or report.get("atualizado") or "—", 28)
    _text(commands, 36, top - 18, f"ESCOPO  {empresa}  |  PRAÇA  {praca}  |  SERVIDOR  {servidor}", 8, INK, True)
    _text(commands, 36, top - 33, f"PERÍODO  {periodo}  |  GERADO EM  {gerado}", 8, MUTED)
    _line(commands, 36, top - 43, PAGE_W - 36, top - 43)
    return top - 54


def _kpi_cards(commands, report, y):
    indicadores = report.get("indicadores", [])
    indicadores = indicadores if isinstance(indicadores, list) else []
    defaults = [
        {"titulo": "TEMPERATURA MÉDIA", "valor": "—", "unidade": ""},
        {"titulo": "TEMPERATURA MÁXIMA", "valor": "—", "unidade": ""},
        {"titulo": "USO MÉDIO DA CPU", "valor": "—", "unidade": ""},
        {"titulo": "SERVIDORES EM ALERTA", "valor": "—", "unidade": ""},
    ]
    cards = (indicadores + defaults)[:4]
    gap = 8
    width = (PAGE_W - 72 - gap * 3) / 4
    height = 62
    for index, item in enumerate(cards):
        if not isinstance(item, dict):
            item = defaults[index]
        x = 36 + index * (width + gap)
        _rect(commands, x, y - height, width, height, fill=PALE, border=LINE)
        accent = RED if index == 1 and "--" not in str(item.get("valor", "")) else (ORANGE if index == 3 else NAVY_LIGHT)
        _rect(commands, x, y - 3, width, 3, fill=accent)
        _text(commands, x + 9, y - 20, _short(item.get("titulo", "Indicador"), 22).upper(), 6.5, MUTED, True)
        valor = _short(item.get("valor", "—"), 12)
        unidade = _short(item.get("unidade", ""), 8)
        _text(commands, x + 9, y - 45, f"{valor}{unidade}", 16, INK, True)
    return y - height - 18


def _section_title(commands, x, y, title, note=None):
    _text(commands, x, y, title, 11, NAVY, True)
    if note:
        _text(commands, x, y - 13, note, 7.5, MUTED)


def _server_table(commands, servers, x, top, width, rows=8):
    cols = [0.31, 0.16, 0.17, 0.15, 0.21]
    labels = ["SERVIDOR", "TEMP. ATUAL", "PICO PERÍODO", "CPU MÉDIA", "STATUS"]
    header_h, row_h = 20, 18
    _rect(commands, x, top - header_h, width, header_h, fill=NAVY_LIGHT)
    current_x = x
    for fraction, label in zip(cols, labels):
        _text(commands, current_x + 6, top - 13.5, label, 6.4, WHITE, True)
        current_x += width * fraction
    shown = servers[:rows]
    if not shown:
        shown = [{"host": "Sem dados", "tempAtual": "—", "tempMaxPeriodo": "—", "cpu": "—", "statusTermico": "—"}]
    for index, server in enumerate(shown):
        y = top - header_h - row_h * (index + 1)
        _rect(commands, x, y, width, row_h, fill=WHITE if index % 2 == 0 else PALE)
        temp = server.get("tempAtual", server.get("temperatura", "—"))
        peak = server.get("tempMaxPeriodo", server.get("temperaturaMaxima", temp))
        cpu = server.get("cpu", "—")
        status = server.get("statusTermico", server.get("status", "—"))
        status_text = str(status)
        status_color = RED if "cr" in status_text.lower() else (AMBER if "aten" in status_text.lower() else GREEN)
        values = [
            _short(server.get("host", "—"), 25),
            f"{_short(temp, 8)} °C" if str(temp) not in ("—", "None", "") else "—",
            f"{_short(peak, 8)} °C" if str(peak) not in ("—", "None", "") else "—",
            f"{_short(cpu, 8)}%" if str(cpu) not in ("—", "None", "") else "—",
            _short(status, 18),
        ]
        current_x = x
        for col, (fraction, value) in enumerate(zip(cols, values)):
            _text(commands, current_x + 6, y + 5.5, value, 7.2, status_color if col == 4 else INK, col in (0, 4))
            current_x += width * fraction
        _line(commands, x, y, x + width, y, LINE, 0.35)
    return top - header_h - row_h * len(shown)


def _draw_chart(commands, x, y, width, height, title, labels, data, limit, unit, color):
    _rect(commands, x, y, width, height, fill=WHITE, border=LINE)
    _text(commands, x + 10, y + height - 17, title, 8, NAVY, True)
    plot_x, plot_y = x + 31, y + 31
    plot_w, plot_h = width - 43, height - 59
    values = _finite_values(data)
    maximum_data = max([value for value in values if value is not None] or [0])
    maximum = max(100.0, math.ceil((maximum_data * 1.15) / 10) * 10)
    ticks = [0, maximum / 2, maximum]
    for tick in ticks:
        yy = plot_y + plot_h * tick / maximum
        _line(commands, plot_x, yy, plot_x + plot_w, yy, LINE, 0.45)
        _text(commands, x + 3, yy - 2.5, f"{tick:.0f}", 5.5, MUTED)
    _text(commands, x + width - 22, plot_y + plot_h + 4, unit, 5.5, MUTED)

    if limit is not None and float(limit) <= maximum:
        limit_y = plot_y + plot_h * float(limit) / maximum
        _line(commands, plot_x, limit_y, plot_x + plot_w, limit_y, RED, 1.0, dash=True)

    points = []
    total = len(values)
    for index, value in enumerate(values):
        if value is None:
            if len(points) > 1:
                commands.append(b"q " + _color(color, True).encode("ascii") + b" 1.7 w " +
                                f"{points[0][0]:.2f} {points[0][1]:.2f} m ".encode("ascii") +
                                b" ".join(f"{px:.2f} {py:.2f} l".encode("ascii") for px, py in points[1:]) + b" S Q")
            points = []
            continue
        px = plot_x + (plot_w * index / max(1, total - 1))
        py = plot_y + (plot_h * max(0, min(maximum, value)) / maximum)
        points.append((px, py))
    if len(points) > 1:
        commands.append(b"q " + _color(color, True).encode("ascii") + b" 1.7 w " +
                        f"{points[0][0]:.2f} {points[0][1]:.2f} m ".encode("ascii") +
                        b" ".join(f"{px:.2f} {py:.2f} l".encode("ascii") for px, py in points[1:]) + b" S Q")
    if labels:
        _text(commands, plot_x, y + 8, _short(labels[0], 12), 5.2, MUTED)
        if len(labels) > 1:
            _text(commands, plot_x + plot_w - 34, y + 8, _short(labels[-1], 12), 5.2, MUTED)
    _line(commands, x + 10, y + 6, x + 21, y + 6, color, 1.7)
    _text(commands, x + 24, y + 3.5, "Leitura", 5.6, MUTED)
    if limit is not None:
        _line(commands, x + width - 83, y + 6, x + width - 70, y + 6, RED, 1, dash=True)
        _text(commands, x + width - 67, y + 3.5, f"Limite {limit:g}", 5.6, MUTED)


def _events(report):
    events = []
    servers = report.get("servidores", [])
    for server in servers if isinstance(servers, list) else []:
        if not isinstance(server, dict):
            continue
        temp = server.get("tempAtual", server.get("temperatura"))
        cpu = server.get("cpu", server.get("cpuAtual"))
        status = str(server.get("statusTermico", server.get("status", "")))
        try:
            temp_num = float(temp)
        except (TypeError, ValueError):
            temp_num = 0
        try:
            cpu_num = float(cpu)
        except (TypeError, ValueError):
            cpu_num = 0
        if temp_num >= 85 or cpu_num >= 80 or "cr" in status.lower() or "aten" in status.lower():
            reason = "Temperatura acima do limite" if temp_num >= 85 else ("CPU acima do limite" if cpu_num >= 80 else "Condição térmica requer atenção")
            events.append((_short(report.get("atualizado") or "Agora", 24), _short(server.get("host", "Servidor"), 22), reason,
                           f"{temp_num:.1f} °C / {cpu_num:.1f}%", _short(status or "Atenção", 14)))

    history = report.get("historico", {})
    if isinstance(history, dict):
        labels = history.get("labels", [])
        for key, title, threshold, unit in (("temperatura", "Temperatura", 85, "°C"), ("cpu", "Uso de CPU", 80, "%")):
            values = _finite_values(history.get(key, []))
            for index, value in enumerate(values):
                if value is not None and value >= threshold:
                    label = labels[index] if isinstance(labels, list) and index < len(labels) else "No período"
                    events.append((_short(label, 18), "Série histórica", f"{title} acima de {threshold}{unit}", f"{value:.1f}{unit}", "Limite excedido"))
    return events[:24]


def _event_table(commands, events, x, top, width):
    widths = [0.16, 0.20, 0.34, 0.16, 0.14]
    labels = ["HORÁRIO", "ORIGEM", "DESTAQUE", "LEITURA", "STATUS"]
    header_h, row_h = 22, 19
    _rect(commands, x, top - header_h, width, header_h, fill=NAVY_LIGHT)
    px = x
    for fraction, title in zip(widths, labels):
        _text(commands, px + 5, top - 14, title, 6.2, WHITE, True)
        px += width * fraction
    rows = events or [("—", "Dashboard", "Nenhum limite crítico excedido no período", "—", "Estável")]
    for i, row in enumerate(rows):
        yy = top - header_h - row_h * (i + 1)
        _rect(commands, x, yy, width, row_h, fill=WHITE if i % 2 == 0 else PALE)
        px = x
        for col, (fraction, value) in enumerate(zip(widths, row)):
            color = RED if col == 4 and "exced" in str(value).lower() else INK
            _text(commands, px + 5, yy + 6, _short(value, 34 if col == 2 else 18), 6.8, color, col == 1)
            px += width * fraction
        _line(commands, x, yy, x + width, yy, LINE, 0.35)
    return top - header_h - row_h * len(rows)


def _pdf_bytes(pages):
    objects = [None, b"<< /Type /Catalog /Pages 2 0 R >>", None,
               b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
               b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"]
    page_ids = []
    for index, commands in enumerate(pages):
        page_id, stream_id = 5 + index * 2, 6 + index * 2
        page_ids.append(page_id)
        content = b"\n".join(commands)
        while len(objects) <= stream_id:
            objects.append(None)
        objects[stream_id] = b"<< /Length " + str(len(content)).encode("ascii") + b" >>\nstream\n" + content + b"\nendstream"
        objects[page_id] = (
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            b"/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " +
            str(stream_id).encode("ascii") + b" 0 R >>"
        )
    objects[2] = b"<< /Type /Pages /Kids [" + b" ".join(str(i).encode("ascii") + b" 0 R" for i in page_ids) + b"] /Count " + str(len(page_ids)).encode("ascii") + b" >>"
    output = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for number, obj in enumerate(objects[1:], 1):
        offsets.append(len(output))
        output.extend(f"{number} 0 obj\n".encode("ascii") + obj + b"\nendobj\n")
    xref = len(output)
    output.extend(f"xref\n0 {len(objects)}\n0000000000 65535 f \n".encode("ascii"))
    output.extend(b"".join(f"{offset:010d} 00000 n \n".encode("ascii") for offset in offsets[1:]))
    output.extend(f"trailer\n<< /Size {len(objects)} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode("ascii"))
    return bytes(output)


def gerar_relatorio_pdf(report):
    servers = report.get("servidores", [])
    servers = [server for server in servers if isinstance(server, dict)] if isinstance(servers, list) else []
    history = report.get("historico", {}) if isinstance(report.get("historico"), dict) else {}
    labels = history.get("labels", []) if isinstance(history.get("labels", []), list) else []

    page1 = []
    top = _header(page1, 1)
    y = _metadata(page1, report, top)
    y = _kpi_cards(page1, report, y)
    _section_title(page1, 36, y, "Saúde térmica por servidor", "Temperatura e processamento no período selecionado")
    table_top = y - 21
    table_bottom = _server_table(page1, servers, 36, table_top, PAGE_W - 72, rows=8)

    chart_y = table_bottom - 12 - 164
    chart_width = (PAGE_W - 82) / 2
    _draw_chart(page1, 36, chart_y, chart_width, 164, "Histórico de temperatura (°C)", labels,
                history.get("temperatura", []), history.get("limiteTemperatura", 85), "°C", ORANGE)
    _draw_chart(page1, 46 + chart_width, chart_y, chart_width, 164, "Histórico de CPU (%)", labels,
                history.get("cpu", []), history.get("limiteCpu", 80), "%", NAVY_LIGHT)
    _line(page1, 36, 33, PAGE_W - 36, 33, LINE, 0.5)
    _text(page1, 36, 20, "Relatório gerado com os dados disponíveis na dashboard.", 6.5, MUTED)
    _text(page1, 505, 20, "SORVESYS NOC", 6.5, MUTED, True)

    page2 = []
    top2 = _header(page2, 2, compact=True)
    y2 = top2 - 28
    _section_title(page2, 36, y2, "Registro de leituras e alertas", "Ocorrências atuais e pontos históricos que ultrapassaram os limites configurados")
    event_top = y2 - 27
    event_bottom = _event_table(page2, _events(report), 36, event_top, PAGE_W - 72)

    remaining = servers[8:]
    if remaining:
        section_y = event_bottom - 32
        _section_title(page2, 36, section_y, "Continuação — servidores monitorados")
        _server_table(page2, remaining[:20], 36, section_y - 15, PAGE_W - 72, rows=20)
    else:
        _text(page2, 36, event_bottom - 26, "Limites de referência: temperatura 85 °C e CPU 80%.", 7, MUTED)
    _line(page2, 36, 33, PAGE_W - 36, 33, LINE, 0.5)
    _text(page2, 36, 20, "Use os filtros da dashboard para gerar outro recorte do relatório.", 6.5, MUTED)
    _text(page2, 505, 20, "SORVESYS NOC", 6.5, MUTED, True)
    return _pdf_bytes([page1, page2])
