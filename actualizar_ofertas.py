#!/usr/bin/env python3
# OfertaCerca - Actualiza las ofertas desde las webs oficiales.
#
#   py actualizar_ofertas.py
#
# Crea datos/ofertas_auto.js (beneficios de tarjetas) y datos/rebajas.js (precios
# rebajados de supermercados y farmacias). Las ofertas cargadas a mano siguen en datos/ofertas.js.
# Si una fuente falla o devuelve muy poco, se conserva lo último que se leyó bien.

import gzip, hashlib, html, json, re, sys, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from difflib import get_close_matches
from pathlib import Path
from xml.etree import ElementTree

from asignar_departamentos import DEPARTMENTS, Index, load_boundaries, norm
from lector_pdf import paginas as paginas_pdf

DATOS = Path("datos")
SALIDA = DATOS / "ofertas_auto.js"
REBAJAS = DATOS / "rebajas.js"
CACHE = DATOS / "cache_ofertas.json"
AGENTE = {"User-Agent": "OfertaCerca/1.0 (directorio de comercios de Uruguay)", "Accept-Encoding": "gzip"}
HOY = date.today()
DIAS_CACHE = 7        # cada cuánto se vuelve a leer la ficha de un beneficio
DIAS_CONSERVA = 7      # si una fuente falla, hasta cuándo se sigue mostrando lo último leído
DIAS_ANTICIPO = 60    # beneficios futuros que se guardan desde ahora
MESES = {m: i for i, m in enumerate(
    "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(), 1)}
MESES["setiembre"] = 9
SEMANA = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"]


# ---------- utilidades ----------

def bajar(url, intentos=2, codigo="utf-8"):
    for intento in range(intentos):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENTE), timeout=30) as r:
                datos = r.read()
                if r.headers.get("Content-Encoding") == "gzip":
                    datos = gzip.decompress(datos)
                return datos.decode(codigo, "replace") if codigo else datos  # codigo=None: archivo sin convertir
        except Exception as error:
            # 403, 404 y 429 son una respuesta del sitio: no se insiste
            if intento == intentos - 1 or getattr(error, "code", None) in (403, 404, 429):
                raise
            time.sleep(2)


def texto(codigo, separador=" "):
    codigo = re.sub(r"(?s)<(script|style|svg)\b[^>]*>.*?</\1>", " ", codigo)
    codigo = html.unescape(re.sub(r"<[^>]+>", "\0", codigo))
    return separador.join(p for p in (re.sub(r"\s+", " ", x).strip() for x in codigo.split("\0")) if p)


def recortar(t, largo=170):
    t = re.sub(r"\s+", " ", t).strip()
    return t if len(t) <= largo else t[:largo].rsplit(" ", 1)[0].rstrip(",.;:") + "…"


def beneficio(t):
    """Devuelve ('Hasta 25%', 25) o ('2x1', 50), o None si no hay un descuento concreto."""
    numeros = [int(n) for n in re.findall(r"(\d{1,2})\s*%", t) if 0 < int(n) <= 90]
    if numeros:
        mayor = max(numeros)
        return (f"Hasta {mayor}%" if len(set(numeros)) > 1 else f"{mayor}%"), mayor
    if re.search(r"\b2\s*x\s*1\b", t, re.I):
        return "2x1", 50
    return None


def leer_dias(t):
    """(dias, texto): dias=None es todos; si no se entiende, dias=[] y se muestra el texto."""
    n = norm(t)
    if not n or "todos los dias" in n:
        return None, None
    if re.search(r"\d", n):
        return [], recortar(t, 60)
    hallados = [SEMANA.index(d) for d in SEMANA if re.search(rf"\b{d}s?\b", n)]
    rango = re.search(r"\b(?:de )?(\w+?)s? a (\w+?)s?\b(?: |$)", n)
    if rango:
        a = next((i for i, d in enumerate(SEMANA) if d.startswith(rango[1]) and len(rango[1]) > 3), None)
        b = next((i for i, d in enumerate(SEMANA) if d.startswith(rango[2]) and len(rango[2]) > 3), None)
        if a is not None and b is not None:
            hallados += [(a + k) % 7 for k in range((b - a) % 7 + 1)]
    return (sorted(set(hallados)), None) if hallados else ([], recortar(t, 60))


def foto(url, base=""):
    """Dirección de la foto en la web de la tienda, sin 'https://' para que el archivo pese menos."""
    url = html.unescape(url or "").strip()
    if url.startswith("/") and not url.startswith("//"):
        url = base + url
    return re.sub(r"^(https?:)?//", "", url) if re.match(r"(https?:)?//\S+$", url) else ""


def foto_en(bloque, parte="", base=""):
    """La primera foto de un bloque de página cuya dirección contiene esa parte (así se saltean los sellos y logos)."""
    direcciones = re.findall(r"""<img\b[^>]*?\s(?:data-)?src=["']([^"']+)["']""", bloque)
    return next((foto(u, base) for u in direcciones if parte in u and not re.search(r"\.svg|^data:", u)), "")


def oferta(ident, banco, categoria, titulo, ben, detalle, fuente, **extra):
    if re.match(r"(ferreteria|pintureria|barraca)\b", norm(titulo)):
        categoria = "ferreteria"  # algunos bancos las ponen en Hogar o en cualquier rubro
    elif re.match(r"farmacia\b", norm(titulo)):
        categoria = "farmacia"
    datos = {
        "id": ident, "banco": banco, "categoria": categoria, "titulo": titulo.strip(),
        "beneficio": ben[0], "descuento": ben[1], "detalle": detalle, "dias": None,
        "hasta": None, "departamentos": None, "pago": f"Tarjetas {banco}", "tope": "",
        "condiciones": "", "fuente": fuente,
    }
    datos.update({k: v for k, v in extra.items() if v})
    return datos


TIPOS_COMIDA = {"Restaurante", "Comida rápida", "Bar", "Cafetería", "Heladería", "Panadería", "Gastronomía",
                "Rotisería y delicatessen", "Fábrica de pastas", "Catering"}


def nombre_local(nombre):
    """El nombre sin el rubro: «Pizzería Dominico» y «Dominico» son el mismo local."""
    return re.sub(r"\b(restaurante?|resto|restobar|bar|pub|cafe|cafeteria|pizzeria|pizza|heladeria|helados?|panaderia|"
                  r"confiteria|rotiseria|parrill\w*|chiviteria)\b", " ", norm(nombre)).replace(" ", "")


def completar_fotos(ofertas):
    """Si otro banco publica la imagen del mismo comercio (mismo nombre y rubro), se usa también en los que no la traen."""
    clave = lambda o: (o["categoria"], norm(o["titulo"]))
    fotos = {}
    for o in ofertas:
        if o.get("foto") and len(clave(o)[1]) >= 6:
            fotos.setdefault(clave(o), o["foto"])
    for o in ofertas:
        if not o.get("foto") and clave(o) in fotos:
            o["foto"] = fotos[clave(o)]
    # Si no, la del comercio que se llama igual y está en el mismo departamento
    locales = {}
    for c in leer_js(DATOS / "comercios_ampliado.js").get("comercios", []):
        imagen = c.get("foto") or (f'graph.facebook.com/{c["fb"]}/picture?type=large' if c.get("fb") and not c.get("sf") else "")
        if imagen and c["tipo"] in TIPOS_COMIDA:
            locales.setdefault((c["departamento"], nombre_local(c["nombre"])), imagen)
    for o in ofertas:
        if not o.get("foto") and o["categoria"] == "restaurante" and not o.get("comercios") and len(nombre_local(o["titulo"])) >= 5:
            for d in o.get("departamentos") or []:
                if imagen := locales.get((d, nombre_local(o["titulo"]))):
                    o["foto"] = imagen
                    break


def categoria_por_texto(t, defecto="servicios"):
    n = norm(t)
    for categoria, palabras in (
        ("supermercado", "super|almacen|carniceria|mercado"),
        ("farmacia", "farmacia|farma"),
        ("restaurante", "restau|gastro|gourmet|helad|cafe|pizz|parrill|bar|cocina|panader|confiter|sushi|burger|resto"),
        ("ropa", "moda|vestim|calzado|ropa|indument|zapat|jean|shopping|boutique"),
        ("tecnologia", "tecno|electro|celular|comput"),
        ("ferreteria", "ferret|pintur|barraca"),
        ("servicios", "infantil|libreria|fitness|otros|mascota|optica"),
        ("hogar", "hogar|deco|mueble|colch"),
        ("automotor", "auto|combust|neumat|taller|estacion|telepeaje|parking"),
        ("turismo", "viaj|turis|hotel|cine|teatro|espect|entreten|experien|deport"),
    ):
        if re.search(rf"\b(?:{palabras})", n):
            return categoria
    return defecto


# ---------- Scotiabank ----------

SCOTIA = "https://www.scotiabank.com.uy/Personas/Tarjetas/Beneficios/default"


def campo(bloque, nombre):
    m = re.search(rf"(?m)\b{nombre}\s*:\s*(['\"`])((?:\\.|(?!\1).)*)\1", bloque, re.S)
    return html.unescape(re.sub(r"\\(.)", r"\1", m[2])).strip() if m else ""


def logo_scotia(bloque):
    """El logo, y no la foto: las fotos de comida pueden ser genéricas. El servidor lo achica si se le pide."""
    logo = foto(campo(bloque, "logo"), "https://www.scotiabank.com.uy")
    return logo + "?w=240" if logo.startswith("cdn.aglty.io") and re.search(r"\.(png|jpe?g|webp)$", logo, re.I) else logo


def leer_scotia(ctx):
    pagina = re.sub(r"(?s)<!--.*?-->", "", bajar(SCOTIA))
    ofertas = []
    for i, bloque in enumerate(re.split(r"pushBenefit\(\s*\{", pagina)[1:]):
        # Los que el banco dejó comentados no son vigentes
        bloque = re.sub(r"(?m)^\s*//.*$", "", bloque)
        titulo = texto(campo(bloque, "titulo"))
        desde, hasta = campo(bloque, "desde"), campo(bloque, "hasta")
        m = re.search(r"(?s)descuentos\s*:\s*\[(.*?)\n\s*\]", bloque)
        if not titulo or not m or not re.fullmatch(r"\d{4}-\d\d-\d\d", hasta or ""):
            continue
        lineas = [f"{campo(x, 'pct')} {texto(campo(x, 'texto'))}".strip()
                  for x in re.findall(r"(?s)\{(.*?)\}", m[1])]
        ben = beneficio(" ".join(campo(x, "pct") for x in re.findall(r"(?s)\{(.*?)\}", m[1]))) \
            or beneficio(" ".join(lineas))
        if not ben:
            continue
        deptos = [DEPARTMENTS[norm(d)] for d in campo(bloque, "departamento").split(",") if norm(d) in DEPARTMENTS]
        dias, dias_texto = leer_dias(campo(bloque, "dias").removeprefix("custom:"))
        legal = texto(campo(bloque, "legal"))
        tope = re.search(r"(?i)tope de (?:devoluci[oó]n|descuento|reintegro|ahorro)[^.$]{0,60}\$\s?([\d.]+)", legal)
        if dias is None:
            # A veces el título dice "todos los días" y la letra chica lo limita
            limite = re.search(r"(?i)v[aá]lid[oa]s? (?:de|los) ([a-záéíóú, ]+?)(?:\.|$)", legal)
            if limite and any(d in norm(limite[1]) for d in SEMANA):
                dias, dias_texto = leer_dias("de " + limite[1])
            elif any(re.search(rf"\b{d}s?\b", norm(" ".join(lineas))) for d in SEMANA):
                dias, dias_texto = [], "Según el día"
        cats = campo(bloque, "categoria")
        enlace = campo(bloque, "link")
        ofertas.append(oferta(
            f"scotia-{norm(titulo).replace(' ', '-')}-{hasta}-{i}", "Scotiabank",
            categoria_por_texto(cats, "") or categoria_por_texto(titulo), titulo, ben,
            recortar(" · ".join(lineas)), enlace if enlace.startswith("http") else SCOTIA,
            dias=dias, diasTexto=dias_texto, desde=desde,
            hasta=None if hasta > "2100" else hasta, departamentos=deptos,
            localidad=campo(bloque, "localidad"), tope=f"${tope[1].rstrip('.')}" if tope else "",
            condiciones=recortar(legal), foto=logo_scotia(bloque)))
        if dias == []:
            ofertas[-1]["dias"] = []
    return ofertas


# ---------- Santander ----------

SANTANDER = "https://www.santander.com.uy"


def ficha_santander(url):
    pagina = bajar(url)
    principal = pagina[pagina.find("<main"):pagina.find("</main>")]
    puntos = sorted({(round(float(b), 5), round(float(a), 5))
                     for a, b in re.findall(r"POINT \((-?[\d.]+) (-?[\d.]+)\)", pagina)})
    cuerpo = texto(principal)
    m = re.search(r"Detalles Locales (.*?)(?:Visitar Página|Ir a la dirección|$)", cuerpo)
    vence = re.search(r"(?i)(?:hasta el|vigencia[^.]{0,60}? al?)\s+(\d{1,2})(?:/(\d{1,2})/(\d{4})| de (\w+) (?:de |del )?(\d{4}))", cuerpo)
    hasta = None
    if vence:
        mes = int(vence[2]) if vence[2] else MESES.get(norm(vence[4]))
        if mes:
            hasta = f"{int(vence[3] or vence[5]):04d}-{mes:02d}-{int(vence[1]):02d}"
    return {"puntos": puntos, "condiciones": recortar(m[1]) if m else "", "hasta": hasta}


def leer_santander(ctx):
    lista = bajar(f"{SANTANDER}/beneficios")
    categorias = sorted(set(re.findall(r'\?categoria=(\d+)"[^>]*data-bef-value="\d+">([^<]+)</a>', lista)))
    tarjetas = {}

    def extraer(pagina):
        res = {}
        for parte in re.split(r"(?=<article data-history-node-id)", pagina)[1:]:
            if "node--type-beneficios" not in parte[:400]:
                continue
            enlace = re.search(r'href="(/beneficios/[^"?#]+)"', parte)
            nombre = re.search(r'(?s)field--name-title[^>]*>(.*?)</span>', parte)
            cuerpo = re.search(r'(?s)field--name-body[^>]*>(.*?)</div>', parte)
            if enlace and nombre and cuerpo:
                res[enlace[1]] = (texto(nombre[1]), texto(cuerpo[1]), foto_en(parte, "square_thumb", SANTANDER))
        return res

    tarjetas = extraer(lista)
    por_url = {}

    def leer_categoria(c):
        try:
            return c[1], extraer(bajar(f"{SANTANDER}/beneficios?categoria={c[0]}"))
        except Exception:
            return c[1], {}

    with ThreadPoolExecutor(4) as grupo:
        for nombre, encontradas in grupo.map(leer_categoria, categorias):
            # Si el filtro no filtra (devuelve todo), no sirve para clasificar
            if len(encontradas) < len(tarjetas) * 0.9:
                for u in encontradas:
                    por_url.setdefault(u, nombre)

    fichas = ctx.fichas({SANTANDER + u: ficha_santander for u in tarjetas})
    ofertas = []
    for u, (nombre, cuerpo, imagen) in tarjetas.items():
        ben, ficha = beneficio(cuerpo), fichas.get(SANTANDER + u)
        if not ben or not ficha:
            continue
        varia = any(re.search(rf"\b{d}s?\b", norm(cuerpo)) for d in SEMANA)
        puntos = [p for p in ficha["puntos"] if -35.2 < p[0] < -30 and -58.6 < p[1] < -53]
        ofertas.append(oferta(
            "santander-" + u.rsplit("/", 1)[1], "Santander",
            categoria_por_texto(por_url.get(u, ""), "") or categoria_por_texto(nombre + " " + cuerpo),
            nombre, ben, recortar(cuerpo), SANTANDER + u, puntos=puntos, hasta=ficha["hasta"],
            departamentos=sorted({d for d in (ctx.departamento(*p) for p in puntos) if d}),
            condiciones=ficha["condiciones"], foto=imagen))
        if varia:
            ofertas[-1].update(dias=[], diasTexto="Según el día")
    return ofertas


# ---------- BBVA ----------

BBVA = "https://www.bbva.com.uy"
BBVA_LISTA = "/personas/productos/tarjetas/descuentos"


# BBVA suele nombrar el barrio o la ciudad en vez del departamento
LUGARES = {
    "Montevideo": "pocitos|punta carretas|tres cruces|carrasco|cordon|ciudad vieja|parque rodo|buceo|malvin|prado|"
                  "punta gorda|palermo|aguada|la union|parque batlle|villa biarritz|la blanqueada|portones|"
                  "nuevo ?centro|centro de montevideo|jacinto vera|barrio sur|zonamerica",
    "Maldonado": "punta del este|piriapolis|san carlos|jose ignacio|la barra|manantiales|punta ballena|punta shopping|"
                 "solanas|portezuelo|pan de azucar|garzon",
    "Canelones": "ciudad de la costa|costa urbana|atlantida|las piedras|pando|solymar|lagomar|shangrila|parque miramar|"
                 "barros blancos|la floresta|el pinar",
    "Rocha": "la paloma|la pedrera|punta del diablo|chuy|laguna garzon|cabo polonio",
    "Colonia": "carmelo|nueva helvecia|rosario|juan lacaze|nueva palmira", "Soriano": "mercedes|dolores",
    "Cerro Largo": "melo", "Lavalleja": "minas", "Río Negro": "fray bentos|young",
}


def deptos_en(t):
    t = norm(t).replace("montevideo shopping", "pocitos").replace("laguna garzon", "chuy")
    return sorted({d for n, d in DEPARTMENTS.items() if n != "florida" and re.search(rf"\b{n}\b", t)}
                  | {d for d, patron in LUGARES.items() if re.search(rf"\b(?:{patron})\b", t)})


def punto_mapa(enlace):
    """Coordenadas del local a partir del enlace corto de Google Maps. Solo se lee a dónde lleva, no la página."""
    class SinSeguir(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *_):
            return None
    try:
        urllib.request.build_opener(SinSeguir).open(urllib.request.Request(enlace, headers={"User-Agent": "Mozilla/5.0"}), timeout=10)
        return None
    except urllib.error.HTTPError as error:
        destino = error.headers.get("Location") or ""
    except Exception:
        return None
    m = re.search(r"!3d(-3\d\.\d+)!4d(-5\d\.\d+)", destino) or re.search(r"[@/=](-3\d\.\d+),(?:\+|%20)?(-5\d\.\d+)", destino)
    return [round(float(m[1]), 5), round(float(m[2]), 5)] if m else None


def ficha_bbva(url):
    pagina = bajar(url)
    cuerpo = texto(pagina, " | ")
    sucursales = []  # [dirección, coordenadas]
    for trozo in re.finditer(r'(?s)([^<>]{6,200})(?:<[^>]*>\s*)*?<a [^>]*?(https://(?:maps\.app\.)?goo\.gl/[\w/]+)', pagina[pagina.find("Vigencia"):]):
        punto = punto_mapa(trozo[2])
        if punto:
            sucursales.append([texto(trozo[1]).strip(" (,.-:"), punto])
    inicio = cuerpo.find("Vigencia")
    antes = cuerpo[:inicio].rstrip(" |").split(" | ")
    vence = re.search(r"Vigencia:?[ |]*(\d{1,2}) de (\w+) (?:de |del )?(\d{4})", cuerpo)
    m = re.search(r"Descuentos:?[ |]*(.*?)(?:Local|Web:|Redes|El beneficio|Consigue|$)", cuerpo[inicio:])
    aviso = re.search(r"El beneficio aplica.*?(?= \| Consigue|$)", cuerpo[inicio:])
    locales = re.search(r"(?s)Locale?s?\b.*?(?=Web:|Redes|El beneficio|Consigue|$)", cuerpo[inicio:])
    return {
        "sucursales": sucursales,
        "locales": recortar(locales[0].replace(" | ", " "), 1500) if locales else "",
        "titulo": antes[-2] if len(antes) > 1 else "", "lugar": antes[-1],
        "hasta": f"{vence[3]}-{MESES[norm(vence[2])]:02d}-{int(vence[1]):02d}"
                 if vence and norm(vence[2]) in MESES else None,
        "descuentos": m[1].replace(" | ", " ") if m else "",
        "condiciones": recortar(aviso[0].replace(" | ", " ")) if aviso else "",
    }


def leer_bbva(ctx):
    primera = bajar(f"{BBVA}{BBVA_LISTA}.html")
    paginas = sorted(set(re.findall(rf"{BBVA_LISTA}\.pag-\d+\.html", primera)))
    with ThreadPoolExecutor(4) as grupo:
        todas = [primera, *grupo.map(lambda p: bajar(BBVA + p), paginas)]
    urls = sorted({BBVA + u for p in todas for u in re.findall(rf'href="({BBVA_LISTA}/[\w-]+/[\w-]+\.html)"', p)})
    fotos = {BBVA + u: foto(i, BBVA) for p in todas for u, i in
             re.findall(r'(?s)<a [^>]*class="card__image[^>]*href="([^"]+)"[^>]*>.*?<img[^>]*\ssrc="([^"]+)"', p)}
    fichas = ctx.fichas({u: ficha_bbva for u in urls})
    ofertas = []
    for u, f in fichas.items():
        if f["titulo"] == "Hacete cliente":  # la ficha no tiene subtítulo: se leyó el menú
            f = {**f, "titulo": f["lugar"], "lugar": ""}
        ben = beneficio(f["descuentos"])
        if not ben or not f["hasta"] or not f["titulo"]:
            continue
        # Primero lo que dice el título; si no nombra lugar, las direcciones de los locales
        puntos = [p for _, p in f.get("sucursales", [])]
        deptos = deptos_en(f["lugar"]) or deptos_en(f["locales"]) or sorted({d for d in (ctx.departamento(*p) for p in puntos) if d})
        rubro = u.split("/descuentos/")[1].split("/")[0]
        ofertas.append(oferta(
            "bbva-" + u.rsplit("/", 1)[1][:-5].lower(), "BBVA",
            {"cuidado-personal": "servicios", "opticas": "servicios", "mascotas": "servicios",
             "vida-activa": "servicios"}.get(rubro) or categoria_por_texto(rubro + " " + f["lugar"]),
            f["titulo"], ben, recortar(f"{f['lugar']}. {f['descuentos']}".lstrip(". ")), u, hasta=f["hasta"],
            departamentos=deptos, condiciones=f["condiciones"], foto=fotos.get(u), puntos=puntos))
    return ofertas


# ---------- PassCard: un rubro por día en todo el país ----------

PASSCARD = "https://www.passcard.com.uy/tarjeta/promociones"


def leer_passcard(ctx):
    cuerpo = texto(bajar(PASSCARD), " | ")
    ofertas = []
    for nombre, dia, categoria, rubros in (
        ("librerías", "LUNES", "servicios", ["Librería", "Papelería"]),
        ("peluquerías", "MARTES", "servicios", ["Peluquería"]),
        ("heladerías", "SÁBADOS", "restaurante", ["Heladería"]),
    ):
        # Solo se publica si la página todavía dice el día y el rubro
        m = re.search(rf"Los {dia} [^|]*TODAS las {nombre}\.?(.{{0,260}})", cuerpo)
        ben = m and beneficio(m[0].split(" | Los ")[0])
        if ben:
            ofertas.append(oferta(
                f"passcard-{norm(nombre)}", "PassCard", categoria, f"{nombre.capitalize()} de todo el país", ben,
                "El porcentaje cambia según tu tarjeta PassCard" if "Hasta" in ben[0] else "Con todas las tarjetas PassCard", PASSCARD,
                dias=[SEMANA.index(norm(dia).rstrip("s") if dia == "SÁBADOS" else norm(dia))],
                condiciones="PassCard aclara que vale en sucursales adheridas y que hay topes. Se ve en el estado de cuenta.",
                tope="$400 por cierre", comercios={"tipos": rubros}))
    # Pasajes y telepeaje valen en todo el país, sin un local para ubicar
    for ident, titulo, dia, patron, categoria in (
        ("pasajes", "Pasajes de ómnibus", 4, r"Los JUEVES viajás con descuento en TODAS las empresas de transporte\.(.{0,200}?)\| Entretenimiento", "turismo"),
        ("telepeaje", "Telepeaje", 0, r"Los DOMINGOS viajás con (50%) OFF en el telepeaje", "automotor"),
    ):
        m = re.search(patron, cuerpo)
        ben = m and beneficio(m[1])
        if ben:
            ofertas.append(oferta(f"passcard-{ident}", "PassCard", categoria, titulo, ben,
                                  "El porcentaje cambia según tu tarjeta PassCard" if "Hasta" in ben[0] else "Con todas las tarjetas PassCard",
                                  PASSCARD, dias=[dia], condiciones="Tiene tope: miralo en la página de PassCard. Se ve en el estado de cuenta."))
    # Gastronomía: el día figura en la portada y el porcentaje en la página de promociones
    m = re.search(r"\| Restaurantes \|(.{0,260}?)\| Pasajes", cuerpo)
    ben = m and beneficio(m[1])
    if ben and re.search(r"Miércoles \| Restaurantes", texto(bajar("https://www.passcard.com.uy"), " | ")):
        ofertas.append(oferta(
            "passcard-restaurantes", "PassCard", "restaurante", "Restaurantes de todo el país", ben,
            "25% con Clásica y Like; 30% con Experta y Black", PASSCARD, dias=[3], tope="$400 por cierre",
            condiciones="Las bases dicen \"gastronomía\". Preguntá antes si el local acepta PassCard. Se ve en el estado de cuenta.",
            comercios={"tipos": ["Restaurante", "Comida rápida"]}))
    return ofertas


SANROQUE = "https://www.sanroque.com.uy"


# ---------- Itaú: campaña de verano, moda y beneficios generales ----------

ITAU = "https://www.itau.com.uy/inst/"
ITAU_PB = "Personal Bank, Infinite y Black"
ITAU_SOLO = "Itaú, solo Personal Bank, Infinite o Black"
ITAU_LUGARES = {"montevideo": ("Montevideo", ""), "rocha": ("Rocha", ""), "colonia": ("Colonia", ""),
                "paysandu": ("Paysandú", ""), "salto": ("Salto", ""), "mercedes": ("Soriano", "Mercedes"),
                "la-paloma": ("Rocha", "La Paloma"), "la-pedrera": ("Rocha", "La Pedrera"),
                "cabo-polonio": ("Rocha", "Cabo Polonio"), "punta-del-diablo": ("Rocha", "Punta del Diablo"),
                "punta-del-este": ("Maldonado", "Punta del Este"), "la-barra": ("Maldonado", "La Barra"),
                "manantiales": ("Maldonado", "Manantiales"), "jose-ignacio": ("Maldonado", "José Ignacio"),
                "punta-ballena": ("Maldonado", "Punta Ballena"), "piriapolis": ("Maldonado", "Piriápolis")}


def simple(t):
    """Igual que en la página: solo letras y números, sin tildes."""
    return re.sub(r"[^a-z0-9]+", " ", norm(t)).strip()


def vence_itau(t):
    """La última fecha de «al 31/12/26», «hasta el 31 de diciembre 2026» o «al 28 de febrero de 2027»."""
    fechas = []
    for m in re.finditer(r"(?i)(?:\b|(?<=\d))(?:al|hasta el)\s+(\d{1,2})(?:\s*/\s*0*(\d{1,2})(?:\s*/\s*(\d{4}|\d{2}))?|\s+de\s+([a-z]+)(?:\s+(?:de |del )?(\d{4}))?)", t):
        mes, anio = int(m[2]) if m[2] else MESES.get(norm(m[4])), m[3] or m[5]
        try:
            fecha = date(int(anio) + (2000 if len(anio) == 2 else 0) if anio else HOY.year, mes or 0, int(m[1]))
        except ValueError:
            continue
        if not anio and fecha > HOY + timedelta(days=180):  # sin año: en enero, "al 29/12" ya pasó
            fecha = fecha.replace(year=fecha.year - 1)
        fechas.append(fecha.isoformat())
    return max(fechas, default=None)


def itau_verano(ctx, pagina, u25):
    """Los locales vienen dentro de la página como datos, con dirección y ubicación."""
    fuente = f"{ITAU}verano/{pagina}.html"
    codigo = bajar(fuente)
    if '"type":"partner"' not in codigo:
        codigo = codigo.replace('\\"', '"').replace("\\\\", "\\")
    visible = texto(codigo)
    # Si el banco cambia los porcentajes o no dice hasta cuándo vale, no se publica nada
    zona = {"maldonado": "Maldonado", "rocha": "Rocha"}.get(pagina, "Montevideo y otros departamentos")
    vigencia = re.search(rf"Vigencia de la campaña en {zona}:[^\"]*", codigo)
    hasta = vigencia and vence_itau(vigencia[0])
    if not hasta or not all(f"{p}% menos" in visible for p in (25, 20, 15)):
        return []
    volar = "con débito Volar y todas las de crédito" if "tarjetas de débito Volar y todas las tarjetas de crédito Itaú" in visible \
        else "con todas las de crédito"
    ofertas, leidos = [], set()
    for m in re.finditer(r'\{"id":"([\w-]+)","uid":[^,]*,"url":[^,]*,"type":"partner"', codigo):
        if m[1] in leidos:
            continue
        leidos.add(m[1])
        d = json.JSONDecoder().raw_decode(codigo, m.start())[0]["data"]
        nombre = re.sub(r"(?i) (mvd|librer[ií]a)$", "", d["name"].strip())
        rubro = (d.get("category") or {}).get("uid") or ""
        lugares = [ITAU_LUGARES[x] for l in d["locations"] if (x := l["location"].get("uid")) in ITAU_LUGARES]
        deptos = sorted({l[0] for l in lugares})
        if pagina in ("maldonado", "montevideo"):
            deptos = [pagina.capitalize()]
        localidades = [l[1] for l in lugares if l[1] and l[0] in deptos]
        aviso = d.get("disclaimer") or ""
        if "exclusivos" in rubro or "personal-bank" in rubro or d.get("only_personal_bank"):
            ben, detalle = ("25%", 25), f"Solo con tarjetas {ITAU_PB}"
            if d.get("only_personal_bank") and "exclusivos" not in rubro:
                detalle = "Solo con tarjeta de crédito Personal Bank"
        elif rubro == "heladerias":
            if "2x1" not in visible:
                continue
            ben, detalle = ("2x1", 50), "En helados, con débito Volar y tarjetas de crédito"
        elif "nicamente" in aviso and "15%" in aviso:
            ben, detalle, aviso = ("15%", 15), "Con cualquier tarjeta de crédito", ""
        else:
            ben, detalle = ("Hasta 25%", 25), f"15% {volar}; 20% con Platinum; 25% con {ITAU_PB}"
        if pagina == "montevideo" and get_close_matches(simple(nombre), u25, 1, 0.75) and "Volar" not in detalle:
            detalle += "; 15% con débito Volar"
        puntos = []
        for b in d.get("branches") or []:
            c = b.get("coord") or {}
            if c.get("latitude") and c.get("longitude"):
                p = [round(c["latitude"], 5), round(c["longitude"], 5)]
                if ctx.departamento(*p) in deptos:  # alguna ubicación viene mal cargada
                    puntos.append(p)
        categoria = "servicios" if rubro == "librerias" else "restaurante"
        ofertas.append(oferta(
            f"itau-verano-{pagina}-{m[1]}", "Itaú", categoria, nombre, ben, detalle, fuente, hasta=hasta,
            pago="Itaú, solo crédito Personal Bank" if "crédito Personal" in detalle else ITAU_SOLO if detalle.startswith("Solo") else "",
            departamentos=deptos, localidad=", ".join(dict.fromkeys(localidades)), puntos=puntos,
            condiciones=" ".join(filter(None, [aviso, "Todos los días. El descuento se hace al pagar."])),
            foto=foto((d.get("image") or {}).get("url"), "https://www.itau.com.uy")))
    return ofertas


def itau_moda(directorio):
    """25% los martes (Personal Bank) y 15% todos los días. Se toma solo lo que el banco muestra."""
    pagina, general = bajar(ITAU + "modapersonalbank.html"), bajar(ITAU + "moda.html")
    guion = re.search(r'src="(/inst/includes/moda-15-cdn/js\.\w+\.js)"', general)
    hasta = vence_itau(texto(pagina))
    if not guion or not hasta or "Todos los martes" not in texto(pagina) or "15% menos" not in texto(pagina):
        return []
    marcas = {}  # nombre simple -> [nombre, logo, porcentajes, puntos]
    for bloque in re.split(r'(?=<[^>]*\bid="(?:25|15)-)', pagina)[1:]:
        m = re.match(r'<[^>]*\bid="(25|15)-[^"]*" title="([^"]*)"', bloque)
        if m:
            nombre = html.unescape(m[2]).strip()
            marca = marcas.setdefault(simple(nombre).replace(" ", ""), [nombre, foto_en(bloque), set(), []])
            marca[2].add(int(m[1]))
    # La lista general trae locales viejos que la página no muestra: solo valen los de "debito" de Montevideo
    credito = set()
    for fila in re.split(r"(?=\{id:\d+,titulo:)", bajar("https://www.itau.com.uy" + guion[1]))[1:]:
        m = re.match(r'\{id:\d+,titulo:"([^"]*)"', fila)
        if m and re.search(r'departamento:"Montevideo",categoria:"Moda"', fila) and re.search(r"descuento:\{credito:\w+,debito:15\}", fila):
            clave = simple(m[1]).replace(" ", "")
            credito.add(clave)
            c = re.search(r"coordenadas:\[(-3[\d.]+),(-5[\d.]+)\]", fila)
            # Dos ópticas figuran en el mismo punto: el de Óptica Florida está copiado de la otra
            if c and clave in marcas and clave != "opticaflorida":
                marcas[clave][3].append([round(float(c[1]), 5), round(float(c[2]), 5)])
    tipos = {"Vestimenta", "Calzado", "Deportes", "Óptica"}
    ofertas = []
    for clave, (nombre, logo, pcts, puntos) in marcas.items():
        partes = []
        if 15 in pcts:
            partes.append("15% todos los días " + ("con todas las tarjetas de crédito" if clave in credito else "con Personal Bank"))
        if 25 in pcts:
            partes.append(f"25% los martes con {ITAU_PB}")
        ben = (f"{min(pcts)}%", min(pcts))  # si tiene los dos, se anuncia el que vale todos los días
        # Si la marca está en el directorio, el descuento se une a esos locales
        buscado = simple(nombre) + " "
        propios = {c["tipo"] for c in directorio if c["tipo"] in tipos and (simple(c["nombre"]) + " ").startswith(buscado)}
        regla = {"tipos": sorted(propios), "nombres": [buscado]} if propios and clave != "magnolia" else None
        ofertas.append(oferta(
            f"itau-moda-{clave}", "Itaú", "servicios" if "optica" in clave else "ropa", nombre, ben, "; ".join(partes),
            ITAU + ("moda.html" if clave in credito else "modapersonalbank.html"), hasta=hasta, foto=logo,
            pago="Tarjetas de crédito Itaú" if clave in credito else ITAU_SOLO,
            comercios=regla, puntos=None if regla else puntos,
            condiciones="Vale en locales adheridos: confirmá antes de pagar.",
            departamentos=["Montevideo"] if puntos and not regla else None))
        if 15 not in pcts:
            ofertas[-1]["dias"] = [2]
    return ofertas


def itau_farmacias(textos):
    """San Roque y El Túnel: el banco los repite por tarjeta. Quedan dos: el de todos los días y el de los días fuertes."""
    ofertas = []
    for nombre, buscado, dias, dias_texto in (("San Roque", "san roque", [2, 4], "martes y jueves"),
                                              ("El Túnel", "el tunel", [1, 3], "lunes y miércoles")):
        propios = [t for t in textos if buscado in simple(t) and "protectores" not in t]
        todo = " ".join(propios)
        hasta = vence_itau(todo)
        if not hasta or not re.search(r"15% (?:menos|de descuento) todos los días", todo):
            continue
        regla = {"tipos": ["Farmacia"], "nombres": [buscado + " "]}
        comun = {"hasta": hasta, "comercios": regla, "condiciones": "En los locales de la cadena y en su web: si la farmacia solo se llama igual, no vale. Se suma a sus otras ofertas."}
        ident = "itau-" + buscado.replace(" ", "-")
        ofertas.append(oferta(ident, "Itaú", "farmacia", nombre, ("15%", 15),
                              "Todos los días con tarjetas de crédito Itaú", ITAU + "beneficios.html", **comun))
        if simple(dias_texto) in simple(todo) and "25%" in todo and "20%" in todo:
            ofertas.append(oferta(ident + "-dias", "Itaú", "farmacia", nombre, ("Hasta 25%", 25),
                                  f"Los {dias_texto}: 25% con {ITAU_PB}; 20% con Platinum",
                                  ITAU + "beneficios.html", dias=dias, pago="Itaú Platinum, Personal Bank, Infinite o Black", **comun))
    return ofertas


def leer_itau(ctx):
    directorio = leer_js(DATOS / "comercios_ampliado.js").get("comercios", [])
    dato = lambda e, k: texto(e.findtext(k) or "") if e is not None else ""
    items = {}
    for i in ElementTree.fromstring(bajar(ITAU + "aci/inst_camp.xml", codigo=None)).iter("item"):
        f = i.find("final_item")
        items.setdefault(i.get("id"), (dato(i, "titulo"), dato(i, "descripcion"), dato(f, "bases"), i, f))

    # "Beneficios U25": 15% con débito Volar en una lista de locales
    grupo = next((b for t, _, b, *_ in items.values() if "U25" in t), "")
    m = re.search(r"Personal Bank en: (.*?) El descuento", grupo)
    u25 = {simple(n): n.strip() for n in m[1].split(",")} if m else {}
    vence_u25 = vence_itau(grupo)

    ofertas = []
    for pagina in ("maldonado", "montevideo", "rocha", "otros-departamentos"):
        try:
            ofertas += itau_verano(ctx, pagina, u25)
        except urllib.error.HTTPError as error:
            if error.code != 404:  # 404: terminó la temporada y sacaron la página
                raise
    con_verano = {simple(o["titulo"]) for o in ofertas}
    if vence_u25:
        ofertas += [oferta(f"itau-u25-{n.replace(' ', '-')}", "Itaú", "restaurante", nombre, ("15%", 15),
                           "Con tarjeta de débito Volar", ITAU + "beneficios.html", hasta=vence_u25, pago="Débito Itaú Volar", departamentos=["Montevideo"])
                    for n, nombre in u25.items() if not get_close_matches(n, con_verano, 1, 0.75)]
    ofertas += itau_moda(directorio)
    ofertas += itau_farmacias([f"{d}. {b}" for _, d, b, *_ in items.values()])

    cadenas = {"magma": ["Vestimenta"], "mosca": ["Papelería", "Librería"], "espacio aroma": ["Muebles y hogar"], "cantegrill joyas": ["Joyería"]}
    for ident, (titulo, descripcion, bases, item, final) in items.items():
        nombre = re.search(r"(?: en | menos )(?!productos)([A-ZÁÉÍÓÚ].*)$", titulo)
        ben = beneficio(titulo)
        # Los de abajo ya se leyeron de otra página, o no son un descuento en un comercio
        if not nombre or not ben or re.search(r"(?i)san roque|t[uú]nel|iphone|moda|go to work|protectores", titulo):
            continue
        nombre = re.sub(r"(?i)^helader[ií]a |^con mastercard |\s+(?:con personal bank|en productos seleccionados|- salto)$", "", nombre[1]).strip()
        if any(simple(nombre).split()[-1] in v.split() for v in con_verano) and ben[0] == "2x1":
            continue
        puntos = [[round(float(x.findtext("latitud")), 5), round(float(x.findtext("longitud")), 5)]
                  for x in item.iter("mapa_comercio") if re.match(r"-3\d\.", x.findtext("latitud") or "")
                  and re.match(r"-5\d\.", x.findtext("longitud") or "")]
        logo = (final.findtext("img_logo") if final is not None else "") or item.findtext("img_camp") or ""
        tipos = cadenas.get(simple(nombre))
        enlace = item.findtext("url") or ""
        ofertas.append(oferta(
            f"itau-{ident}", "Itaú",
            {"Movie": "turismo", "Cabify": "automotor", "Bridgestone": "automotor", "Magma": "ropa", "PuntoColor": "ferreteria",
             "Espacio Aroma": "hogar", "Grill Store": "hogar", "Dobarro & Pichel": "tecnologia"}.get(nombre, "servicios"),
            nombre, ben, recortar(descripcion or titulo), enlace if enlace.startswith("https") else ITAU + "beneficios.html",
            pago="Débito Itaú Volar" if nombre == "Movie" else "Débito Itaú Personal Bank" if "débito Personal Bank" in descripcion and "crédito" not in descripcion
            else "" if re.search(r"(?i)todas las tarjetas|tarjetas de crédito(?: y tarjetas de débito Personal Bank)?(?: Itaú)?\.", descripcion) or "Personal" not in descripcion
            else "Itaú Platinum, Personal Bank, Infinite o Black" if "Platinum" in descripcion else ITAU_SOLO,
            hasta=vence_itau(f"{descripcion} {bases}"), condiciones=recortar(bases), puntos=puntos,
            comercios={"tipos": tipos, "nombres": [simple(nombre) + " "]} if tipos else None,
            departamentos=sorted({d for d in (ctx.departamento(*p) for p in puntos) if d}),
            foto=foto(f"/inst/aci/images/{urllib.parse.quote(logo)}", "https://www.itau.com.uy") if logo else ""))
    return ofertas


# ---------- BROU: portal de beneficios y listas de comercios adheridos ----------

BROU = "https://beneficios.brou.com.uy/"
# Ya están cargados a mano en datos/ofertas.js, o no son descuentos en comercios
BROU_OMITIR = ("supermercados?$|tata|dorado|macro|red-expres|tienda-inglesa|farmacias$|combustible|gastronomia-verano|heladerias$|"
               "beneficios-?para-?vos|acuamania|guapa|pappolino|paprika|camomila|ladolfina|casa-jardin|cifer|ser-animal|"
               "cosmeshop|hotel-del-lago|carrera|lorenza|sacrist|sodre|pymes|google|meta-ads|ciberseg|multipagos|medios-de-pago")
BROU_LUGAR = {"farmacia-ibiza": ["Maldonado"], "jaureguiberry": ["Canelones"], "cuchilla-alta": ["Canelones"],
              "mercedes": ["Soriano"], "uama": ["Colonia"], "tiendas-montevideo": [], "cabify$": ["Maldonado", "Montevideo"]}
BROU_RUBRO = {"cine|festival|liga-|fubb|auf$|country": "turismo", "farmacia|laespa": "farmacia", "club": "servicios",
              "entretenimiento|iplace|binario|districomp": "tecnologia", "scanntech|puntos-dobles": "supermercado", "mascota": "servicios", "cabify": "automotor",
              "skechers|toto|cuatroases|dixie|dolfina": "ropa", "congelados": "supermercado"}
# (página, palabra del archivo, rubro, porcentaje, días, tope, pago)
BROU_LISTAS = [
    ("ensenanza/gastronomia-verano-2026-2027", "GASTRONOMIA", "restaurante", 30, None, "$3.000 o $2.000 por mes, según la tarjeta", "30% con Platinum, Infinite y Black; 20% con Internacional y Oro. Débito: 10% de viernes a domingo", "Tarjetas BROU"),
    ("ensenanza/heladerias", "HELADERIAS", "restaurante", 50, None, "$1.000 por mes", "Pagando en el local con el POS", "Crédito BROU"),
]
for _pagina, _zona, _pct, _tope, _pago in (
    ("ensenanza/beneficios-para-vos-con-brou-a-mano-comercios", "ZONA_1", (15, 15, 15), ("$3.000",) * 3, "Crédito BROU Recompensa Mastercard, por BROU A MANO"),
    ("hogar/beneficiosparavos", "FRONTERA", (30, 30, 10), ("$3.000", "$3.000", "$2.000"), "Crédito BROU Recompensa Mastercard"),
    ("hogar/beneficiosparavos", "LITORAL", (15, 15, 15), ("",) * 3, "Crédito BROU Recompensa Mastercard, por BROU A MANO"),
):
    for _i, (_archivo, _rubro, _dias) in enumerate((("SUPERMERCADO|CARNICERIA", "supermercado", [1, 3]),
                                                    ("FARMACIA", "farmacia", [2, 4]), ("VESTIMENTA", "ropa", [5]))):
        BROU_LISTAS.append((_pagina, rf"{_zona}.*(?:{_archivo})", _rubro, _pct[_i], _dias,
                            _tope[_i] and _tope[_i] + " por mes", "", _pago))


def nombre_propio(t):
    """'RESTAURANT LO DEL NEGRO' -> 'Lo del Negro'"""
    t = re.sub(r"\s+", " ", re.sub(r"\(\d+\)", " ", t)).strip(" .-*")
    t = re.sub(r"(?i)^restaurante? (?=\S+ ?\S+)", "", t)
    chicas = {"de", "del", "la", "las", "los", "el", "y", "e", "en", "a", "con"}
    t = re.sub(r"\.(?=[^\W\d_]{3})", ". ", t)
    return " ".join(p.lower() if i and p.lower() in chicas else p[:1].upper() + p[1:].lower() for i, p in enumerate(t.split()))


def filas_brou(datos):
    """Listas del banco: nombre a la izquierda, dirección al medio, ciudad a la derecha y el departamento como título."""
    filas, depto = [], None
    for pagina in paginas_pdf(datos):
        chicos = [p for p in pagina if 8 < p[2] < 10.7 and p[3].strip()]
        ciudades = [p for p in chicos if p[0] > 400]
        titulos = [(p[1], DEPARTMENTS[norm(p[3])]) for p in pagina if 11 < p[2] < 14.3 and norm(p[3]) in DEPARTMENTS]
        for c in sorted(ciudades, key=lambda p: -p[1]):
            propios = sorted((p for p in chicos if p[0] <= 400 and abs(p[1] - c[1]) < 16 and
                              min(ciudades, key=lambda k: abs(k[1] - p[1])) is c), key=lambda p: (-round(p[1]), p[0]))
            arriba = [t for t in titulos if t[0] > c[1]]
            depto = min(arriba)[1] if arriba else depto
            nombre = " ".join(p[3].strip() for p in propios if p[0] < 150)
            direccion = " ".join(p[3].strip() for p in propios if p[0] >= 150)
            if nombre and depto:
                filas.append((nombre_propio(nombre), nombre_propio(direccion), nombre_propio(c[3]), depto))
    return filas


def leer_brou(ctx):
    mapa = [u.split(".uy/", 1)[1] for u in re.findall(r"<loc>([^<]+)</loc>", bajar(BROU + "sitemap.xml"))]
    rutas = [r for r in mapa if "/" in r]
    listas = {l[0] for l in BROU_LISTAS}
    paginas, errores = {}, []

    def leer(ruta):
        try:
            return ruta, bajar(BROU + urllib.parse.quote(ruta))
        except Exception as error:
            errores.append(error)
            return ruta, None

    with ThreadPoolExecutor(5) as grupo:
        paginas = {r: h for r, h in grupo.map(leer, sorted({r for r in rutas if not re.search(BROU_OMITIR, r, re.I)} | listas)) if h}
    if len(errores) > 10:
        raise errores[0]

    ofertas, fechas = [], {}
    for ruta, pagina in paginas.items():
        partes = texto(pagina, " | ").split("Contactanos")[0].split("También te puede interesar")[0]
        partes = partes[partes.rfind("| Inicio |"):].strip("| ").split(" | ")
        corte, fin = next(((i, m) for i, p in enumerate(partes)
                           if (m := re.match(r"Vigencia:\s*(\d\d)/(\d\d)/(\d{4})", p))), (0, None))
        if corte < 4:
            continue  # sin fecha publicada no se sabe si sigue vigente
        hasta, desde = f"{fin[3]}-{fin[2]}-{fin[1]}", ""
        titulo, cabeza, cuerpo = partes[2], " ".join(partes[3:corte]), " ".join(partes[corte + 1:])
        # A veces el texto aclara un período más corto que la vigencia de la página
        periodos = re.findall(r"[Dd]el (\d{1,2})(?: de (\w+))?(?: de (\d{4}))? al (\d{1,2}) de (\w+) del? (\d{4})", cuerpo.split("Condiciones")[0])
        if periodos:
            d1, m1, a1, d2, m2, a2 = periodos[-1]
            if norm(m2) in MESES and norm(m1 or m2) in MESES:
                desde = f"{a1 or a2}-{MESES[norm(m1 or m2)]:02d}-{int(d1):02d}"
                hasta = min(hasta, f"{a2}-{MESES[norm(m2)]:02d}-{int(d2):02d}")
        fechas[ruta] = (hasta, cuerpo + " " + cabeza)
        ben = beneficio(re.sub(r"100\s*%", "", cabeza)) or beneficio(re.sub(r"100\s*%", "", cuerpo[:400]) if "2x1" in cuerpo[:400] else "")
        if ruta in listas or not ben:
            continue
        slug = ruta.split("/")[1]
        lugar = next((d for patron, d in BROU_LUGAR.items() if re.search(patron, slug, re.I)), None)
        rubro = next((r for patron, r in BROU_RUBRO.items() if re.search(patron, slug, re.I)), None)
        semana = r"(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados?|domingos?)"
        dias = re.search(rf"(?i)\blos ({semana}(?:(?:, | y ){semana})*)", cuerpo)
        detalle = next((x for x in partes[3:corte] if len(x) > 18 and x != titulo), cabeza)
        tope = re.search(r"(?i)tope[^$]{0,80}\$ ?([\d.]+)", cuerpo)
        ofertas.append(oferta(
            "brou-web-" + norm(slug).replace(" ", "-"), "BROU", rubro or categoria_por_texto(titulo + " " + detalle),
            titulo.title() if titulo.isupper() and len(titulo) > 5 else titulo[:1].upper() + titulo[1:], ben, recortar(detalle), BROU + urllib.parse.quote(ruta),
            dias=leer_dias(dias[1])[0] if dias else None, desde=desde, hasta=hasta,
            departamentos=(deptos_en(titulo) if lugar is None else lugar) or None,
            tope=f"${tope[1].rstrip('.')}" if tope else "", condiciones=recortar(cuerpo.split("-->")[0])))
        fechas_sueltas = re.search(r"[Ll]os días (\d[\d, y]+ de \w+)", cuerpo)
        if fechas_sueltas:
            ofertas[-1].update(dias=[], diasTexto=fechas_sueltas[1])
        if slug.lower().startswith("cabify"):
            ofertas[-1].update(dias=[], diasTexto="Ver condiciones")

    vistos = set()
    for ruta, archivo, rubro, pct, dias, tope, detalle, pago in BROU_LISTAS:
        if ruta not in fechas or not re.search(rf"\b{pct}\s*%", fechas[ruta][1]):
            print(f"  ℹ BROU: no se pudo confirmar {ruta} ({pct}%)")
            continue
        urls = [u for u in re.findall(r'href="([^"]+\.pdf)"', paginas[ruta]) if re.search(archivo, u.rsplit("/", 1)[1], re.I)]
        # Si quedó publicada también una lista vieja del mismo rubro, vale la de fecha más nueva
        fecha = lambda u: (re.findall(r"(\d\d)_(\d\d)_(?:20)?(\d\d)", u) or [("0", "0", "0")])[-1][::-1]
        grupos = {}
        for u in urls:
            clave = re.sub(r"[\d_]+", "", u.rsplit("/", 1)[1])
            grupos[clave] = max(grupos.get(clave, u), u, key=fecha)
        for u in grupos.values():
            u = urllib.parse.quote("https:" + u if u.startswith("//") else u, safe=":/%")
            filas = filas_brou(bajar(u, codigo=None))
            if not filas:
                print(f"  ℹ BROU: no se pudo leer la lista {u.rsplit('/', 1)[1]}")
            for nombre, direccion, ciudad, depto in filas:
                ident = "brou-ad-" + "-".join(norm(f"{rubro[:4]} {nombre} {ciudad} {direccion}").split())
                if ident in vistos:
                    continue
                vistos.add(ident)
                ofertas.append(oferta(
                    ident, "BROU", rubro, nombre, (f"Hasta {pct}%" if rubro == "restaurante" and pct == 30 else f"{pct}%", pct),
                    direccion + (f". {detalle}" if detalle else ""), u, dias=dias, hasta=fechas[ruta][0],
                    departamentos=[depto], localidad=ciudad, tope=tope, pago=pago, adherido=True,
                    condiciones="Figura en la lista oficial de comercios adheridos del BROU."))
    return ofertas


# ---------- Precios rebajados ----------

def en_paralelo(funcion, tareas, a_la_vez=4, pausa=0):
    """Junta las filas de todas las páginas. Tolera alguna caída, no que falle una de cada cinco.
    Si el sitio pide frenar (403 o 429), se deja de leer esa tienda."""
    tareas, errores, freno = list(tareas), [], []

    def intentar(tarea):
        if freno:
            return []
        try:
            time.sleep(pausa)
            return funcion(tarea)
        except urllib.error.HTTPError as error:
            if error.code in (403, 429):
                freno.append(error)
            elif error.code != 404:  # 404: esa góndola ya no existe
                errores.append(error)
            return []
        except Exception as error:
            errores.append(error)
            return []

    with ThreadPoolExecutor(a_la_vez) as grupo:
        filas = [f for parte in grupo.map(intentar, tareas) for f in parte]
    if freno:
        raise freno[0]
    if len(errores) > len(tareas) / 5:
        raise errores[0]
    return filas


def numero(t):
    """'1.234,50' -> 1234.5; algunas tiendas en dólares escriben '39.54'"""
    if re.search(r"^\D*\d+\.\d{1,2}\s*$", t):
        return float(re.sub(r"[^\d.]", "", t))
    return float(re.sub(r"[^\d,]", "", t).replace(",", "."))


def foto_vtex(producto):
    fotos = producto["items"][0].get("images") or [{}]
    return foto(re.sub(r"(/arquivos/ids/\d+)(?:-[^/]*)?/.*", r"\1-300-300", fotos[0].get("imageUrl", "")))


def rebaja(tienda, nombre, seccion, precio, antes, fuente, imagen=""):
    if not 0 < precio < antes * 0.95:
        return []
    return [{"tienda": tienda, "nombre": re.sub(r"\s+", " ", nombre.replace("\\/", "/")).strip(), "seccion": seccion,
             "precio": precio, "antes": antes, "descuento": round(100 * (1 - precio / antes)), "fuente": fuente}
            | ({"foto": imagen} if imagen else {})]


def leer_vtex(tienda, base, secciones):
    """Catálogo público ordenado por mayor rebaja. secciones: {numero: (nombre, máximo)}"""
    def leer(par):
        num, (nombre, maximo) = par
        filas = []
        for inicio in range(0, maximo, 50):
            lote = json.loads(bajar(f"{base}/api/catalog_system/pub/products/search?fq=C:/{num}/"
                                    f"&O=OrderByBestDiscountDESC&_from={inicio}&_to={inicio + 49}"))
            nuevas = []
            for p in lote:
                # Solo lo que vende la propia tienda, no terceros
                vendedor = next((v for v in p["items"][0]["sellers"] if v["sellerId"] == "1"), None)
                if vendedor and vendedor["commertialOffer"]["AvailableQuantity"] > 0:
                    o = vendedor["commertialOffer"]
                    nuevas += rebaja(tienda, p["productName"], nombre, o["Price"], o["ListPrice"],
                                     f"{base}/{p['linkText']}/p", foto_vtex(p))
            filas += nuevas
            # Vienen ordenados por rebaja: si una página no trae ninguna, no hay más
            if len(lote) < 50 or not nuevas:
                break
        return filas

    return en_paralelo(leer, secciones.items())


def leer_eldorado(ctx):
    return leer_vtex("El Dorado", "https://www.eldorado.com.uy", {
        2: ("Almacén", 2000), 20: ("Frescos", 2000), 1: ("Bebidas", 2000), 8: ("Limpieza", 2000),
        3: ("Cuidado personal", 2000), 461: ("Mascotas", 2000), 6: ("Hogar", 2000), 13: ("Almacén", 2000)})


def leer_tata(ctx):
    # Ta-Ta tiene precios por zona: se usan los de Maldonado. El canal 4 es el de su propia web.
    base = "https://secure.tata.com.uy"
    region = json.loads(bajar(f"{base}/api/checkout/pub/regions?country=URY&postalCode=20000"))[0]["id"]
    secciones = {
        "almacen": ("Almacén", 1500), "frescos": ("Frescos", 1000), "congelados": ("Congelados", 1000),
        "bebidas": ("Bebidas", 1000), "limpieza": ("Limpieza", 1000), "perfumeria": ("Cuidado personal", 600),
        "bebes": ("Bebés", 400), "mascotas": ("Mascotas", 400), "hogar-y-bazar": ("Hogar", 200),
        "tecnologia": ("Tecnología", 200), "pequenos-electrodomesticos": ("Tecnología", 200),
        "jugueteria-y-libreria": ("Juguetes y librería", 200)}

    def leer(par):
        ruta, (nombre, maximo) = par
        filas = []
        for pagina in range(1, maximo // 50 + 1):
            lote = json.loads(bajar(
                f"{base}/api/io/_v/api/intelligent-search/product_search/category-1/{ruta}/trade-policy/4/"
                f"region-id/{region}?count=50&page={pagina}&sort=discount:desc"))["products"]
            nuevas = []
            for p in lote:
                vendedor = next((v for v in p["items"][0]["sellers"] if v["sellerId"] == "1"), None)
                if vendedor and vendedor["commertialOffer"]["AvailableQuantity"] > 0:
                    o = vendedor["commertialOffer"]
                    nuevas += rebaja("Ta-Ta", p["productName"], nombre, o["Price"], o["ListPrice"],
                                     f"https://www.tata.com.uy/{p['linkText']}/p", foto_vtex(p))
            filas += nuevas
            if len(lote) < 50 or not nuevas:
                break
        return filas

    return en_paralelo(leer, secciones.items())


def leer_gdu(tienda, base):
    """Disco y Devoto: primeros productos de cada góndola de supermercado."""
    mapas = re.findall(r"<loc>([^<]+)</loc>", bajar(f"{base}/sitemap.xml"))
    todas = {num: nombre for m in mapas[-1:] for nombre, num in
             re.findall(rf"<loc>{re.escape(base)}/products/category/([\w-]+)/(\d+)</loc>", bajar(m))}
    padres = {num[:-2] for num in todas}
    raices = {"10": "Almacén", "11": "Bebidas", "12": "Limpieza", "14": "Frescos", "15": "Mascotas"}

    def leer(num):
        filas = []
        seccion = raices[num[:2]]
        if num.startswith("12") and not num.startswith("1210"):
            seccion = "Cuidado personal"
        for b in re.split(r'(?=<div class="product-item">)', bajar(f"{base}/products/category/{todas[num]}/{num}"))[1:]:
            enlace = re.search(r'<h3><a href="([^"]+)"[^>]*>([^<]+)', b)
            antes = re.search(r'(?s)class="before".*?class="val">([\d.,]+)', b)
            ahora = antes and re.search(r'(?s)class="text".*?class="val">([\d.,]+)', b[antes.end():])
            if enlace and ahora:
                filas += rebaja(tienda, html.unescape(enlace[2]), seccion, numero(ahora[1]), numero(antes[1]),
                                base + enlace[1], foto_en(b, base=base))
        return filas

    # De a una y con pausa: si se va más rápido, el servidor lo rechaza
    return en_paralelo(leer, [n for n in todas if n[:2] in raices and n not in padres], 1, 1.5)


def leer_disco(ctx):
    return leer_gdu("Disco", "https://www.disco.com.uy")


def leer_devoto(ctx):
    return leer_gdu("Devoto", "https://www.devoto.com.uy")


def seccion_farmacia(t):
    n = norm(t)
    for seccion, palabras in (("Bebés", "bebe|panal|juguet"), ("Limpieza", "limpieza|repelente"),
                              ("Almacén", "alimento|cafe|bebida"), ("Hogar", "hogar|accesorio|electro|libro"),
                              ("Salud", "salud|bienestar|pharmaton|sexual|deporte"),
                              ("Perfumes y maquillaje", "fragancia|perfum|maquillaje|unas|versace")):
        if re.search(palabras, n):
            return seccion
    return "Cuidado personal"


def leer_farmashop(ctx):
    base = "https://tienda.farmashop.com.uy/novedades/ofertas-del-mailing"
    grupos = sorted(set(re.findall(rf'href="({re.escape(base)}/[^"?]+\.html)"', bajar(base + ".html"))))

    def leer(url):
        filas = []
        for b in re.split(r'(?=<div class="item product product-item)', bajar(url))[1:]:
            enlace = re.search(r'(?s)class="product name product-item-link"\s+href="([^"]+)"[^>]*>(.*?)</a>', b)
            antes = re.search(r'(?s)old_price"[^>]*>\s*<span>([^<]+)</span>', b)
            ahora = re.search(r'(?s)class="price regular_price">([^<]+)<', b)
            if enlace and antes and ahora and "stock unavailable" not in b:
                filas += rebaja("Farmashop", texto(enlace[2]), seccion_farmacia(url.rsplit("/", 1)[1]),
                                numero(ahora[1]), numero(antes[1]), enlace[1], foto_en(b, "/catalog/product/"))
        return filas

    return en_paralelo(leer, grupos)


def leer_sanroque(ctx):
    inicio = bajar(SANROQUE)
    grupos = sorted(set(re.findall(
        rf'href="{SANROQUE}/((?:perfumeria|maquillaje|cuidado-de-la-piel|cuidado-personal|salud|bebes|'
        r'limpieza-del-hogar|alimentos|accesorios)/[\w-]+)"', inicio)))

    def leer(par):
        grupo, pagina = par
        filas = []
        for b in re.split(r"(?=<div class='it )", bajar(f"{SANROQUE}/{grupo}?js=1&pag={pagina}"))[1:]:
            enlace = re.search(r'class="tit" href="([^"]+)" title="([^"]+)"', b)
            ahora = re.search(r'(?s)class="precio venta">.*?class="monto">([^<]+)<', b)
            antes = re.search(r'(?s)<del class="precio lista">.*?class="monto">([^<]+)<', b)
            if enlace and ahora and antes and "data-disp='1'" in b[:600]:
                filas += rebaja("San Roque", html.unescape(enlace[2]), seccion_farmacia(grupo),
                                numero(ahora[1]), numero(antes[1]), enlace[1], foto_en(b, "/catalogo/"))
        return filas

    return en_paralelo(leer, [(g, n) for g in grupos for n in range(1, 6)])


# ---------- Ropa y calzado ----------

LOCALES = {}  # ubicación de los locales según la web de cada marca: {tienda: [[lat, lon], ...]}


def seccion_ropa(nombre, defecto="Ropa"):
    calzado = r"\b(sandalia|champion|zapat|bota|botas|botita|botin|mocasin|ojota|zueco|chinela|pantufla|alpargata|balerina|calzado|chala)"
    return "Calzado" if defecto == "Ropa" and re.search(calzado, norm(nombre)) else defecto


def leer_fenicio(tienda, base, locales, listas, maximo=240, defecto="Ropa"):
    """Tiendas hechas con Fenicio. listas(): [(dirección, promo)], con promo = None o el total por llevar 2."""
    def leer(ctx):
        puntos = puntos_fenicio(base + locales) if locales else []
        LOCALES[tienda] = [[round(float(a), 5), round(float(b), 5)] for a, b in puntos]

        def leer_lista(tarea):
            url, promo = tarea
            filas, leidos, n, total = [], 0, 1, 1
            while leidos < min(total, maximo):
                pagina = bajar(f"{url}{'&' if '?' in url else '?'}js=1&pag={n}")
                bloques = re.split(r"(?=<div class=['\"]it )", pagina)[1:]
                if not bloques:
                    break
                if n == 1:  # las páginas de campaña no dicen el total: traen todo junto
                    m = re.search(r'data-total="(\d+)"', pagina)
                    total = int(m[1]) if m else len(bloques)
                leidos, n = leidos + len(bloques), n + 1
                for b in bloques:
                    enlace = re.search(r'(?s)class="tit" href="([^"]+)"(?: title="([^"]*)")?[^>]*>(.*?)</a>', b) \
                        or re.search(r'class="img" href="([^"]+)" title="([^"]+)"', b)
                    ahora = re.search(r'(?s)class="precio venta">.*?class="monto">([^<]+)<', b)
                    antes = re.search(r'(?s)<del class="precio lista">.*?class="monto">([^<]+)<', b)
                    moneda = re.search(r'class="sim">([^<]+)<', b)
                    codigo = re.search(r"data-codProd=['\"]([^'\"]+)", b)
                    if not (enlace and ahora and codigo) or not re.search(r"data-disp=['\"]1", b[:900]):
                        continue
                    nombre = html.unescape(enlace[2] or "") or texto(enlace[3])
                    imagen = foto_en(b, "/catalogo/")
                    if promo:
                        nuevas = rebaja(tienda, nombre, seccion_ropa(nombre, defecto), promo / 2, numero(ahora[1]), enlace[1], imagen)
                        extra = {"nota": f"Cada una llevando 2 (promo 2 x ${promo:,})".replace(",", ".")}
                    else:
                        nuevas = antes and rebaja(tienda, nombre, seccion_ropa(nombre, defecto), numero(ahora[1]), numero(antes[1]), enlace[1], imagen)
                        extra = {}
                    if moneda and "USD" in moneda[1]:
                        extra["moneda"] = "USD"
                    fin = re.search(r'data-fecha-fin="(\d{4}-\d\d-\d\d)', b)
                    if fin:
                        extra["hasta"] = fin[1]
                    filas += [f | extra | {"codigo": codigo[1]} for f in nuevas or []]
                time.sleep(0.3)
            return filas

        # El mismo modelo en varios colores se muestra una sola vez
        vistos = {}
        for f in en_paralelo(leer_lista, listas(), a_la_vez=2):
            vistos.setdefault(f.pop("codigo"), f)
        return list(vistos.values())
    return leer


def promos_forum():
    """Las promos "2 x" que Forum explica en su blog."""
    pagina = bajar("https://www.forum.com.uy/blog/promos-forum-7")
    return [(html.unescape(url), int(total)) for url, total in
            re.findall(r'href="(https://www\.forum\.com\.uy/catalogo\?grp=\d+)"[^>]*>(?:<[^>]+>)*[^<]*?promo 2x(\d+)', pagina)]


def promos_sisi():
    """Los enlaces de la portada que anuncian un porcentaje de descuento."""
    base = "https://sisi.com.uy"
    enlaces = re.findall(r'(?s)<a [^>]*href="([^"]+)"[^>]*>(.*?)</a>', bajar(base))
    urls = {(u if u.startswith("http") else base + u) for u, t in enlaces if re.search(r"\d+ ?% ?OFF", texto(t))}
    return [(html.unescape(u), None) for u in sorted(urls) if u.startswith(base)] + [(base + "/sale", None)]


ROPA = {
    "Forum": leer_fenicio("Forum", "https://www.forum.com.uy", "/tiendas", promos_forum),
    "Si Si": leer_fenicio("Si Si", "https://sisi.com.uy", "/tiendas", promos_sisi),
    "Stadium": leer_fenicio("Stadium", "https://www.stadium.com.uy", "/sucursales",
                            lambda: [("https://www.stadium.com.uy/sale", None)], 336, "Calzado"),
    "Legacy": leer_fenicio("Legacy", "https://legacy.com.uy", "/locales", lambda: [("https://legacy.com.uy/sale", None)]),
    "Lolita": leer_fenicio("Lolita", "https://lolita.com.uy", "/tiendas", lambda: [("https://lolita.com.uy/sale", None)]),
    "Daniel Cassin": leer_fenicio("Daniel Cassin", "https://www.danielcassin.com.uy", "/tiendas",
                                  lambda: [("https://www.danielcassin.com.uy/sale", None)]),
    "Hering": leer_fenicio("Hering", "https://www.hering.com.uy", "/tiendas", lambda: [("https://www.hering.com.uy/sale", None)]),
    "Guapa": leer_fenicio("Guapa", "https://www.guapa.com.uy", "/tiendas", lambda: [("https://www.guapa.com.uy/guapa-rebajas", None)]),
}


def leer_toto(ctx):
    return leer_vtex("Toto", "https://www.toto.com.uy", {1: ("Calzado", 100), 2: ("Calzado", 100), 3: ("Calzado", 100)})


# ---------- Tiendas de la lista datos/tiendas.json ----------
# Para sumar una tienda alcanza con agregarla ahí: nombre, plataforma, base, rubro y sección.

TIENDAS = json.loads((DATOS / "tiendas.json").read_text(encoding="utf-8"))
POR_TIENDA = 60  # las mayores rebajas de cada una


def foto_shopify(p):
    u = (p.get("images") or [{}])[0].get("src", "")
    return foto(u + ("&" if "?" in u else "?") + "width=300") if u else ""


def lista_shopify(t):
    base, filas = t["base"], []
    try:
        moneda = json.loads(bajar(f"{base}/meta.json", 1)).get("currency", "UYU")
    except Exception:
        moneda = "UYU"
    for pagina in (1, 2):
        lote = json.loads(bajar(f"{base}/products.json?limit=250&page={pagina}"))["products"]
        for p in lote:
            opciones = [(float(v["price"]), float(v["compare_at_price"])) for v in p["variants"]
                        if v.get("available") and v.get("compare_at_price")]
            if opciones:
                filas.append((p["title"], *min(opciones), f"{base}/products/{p['handle']}", moneda, foto_shopify(p)))
        if len(lote) < 250:
            break
        time.sleep(0.5)
    return filas


def lista_woo(t):
    filas = []
    for pagina in (1, 2, 3):
        lote = json.loads(bajar(f"{t['base']}/wp-json/wc/store/v1/products?on_sale=true&per_page=50&page={pagina}"))
        for p in lote:
            v = p["prices"]
            if p.get("is_in_stock") and v["price"] and v["regular_price"]:
                unidad = 10 ** v["currency_minor_unit"]
                filas.append((texto(p["name"]), int(v["price"]) / unidad, int(v["regular_price"]) / unidad,
                              p["permalink"], v["currency_code"],
                              foto(next((i.get("thumbnail") or i.get("src") for i in p.get("images") or []), ""), t["base"])))
        if len(lote) < 50:
            break
        time.sleep(0.5)
    return filas


def lista_vtex(t):
    lote = json.loads(bajar(f"{t['base']}/api/catalog_system/pub/products/search?O=OrderByBestDiscountDESC&_from=0&_to=49"))
    filas = []
    for p in lote:
        v = next((v for v in p["items"][0]["sellers"] if v["sellerId"] == "1"), None)
        if v and v["commertialOffer"]["AvailableQuantity"] > 0:
            filas.append((p["productName"], v["commertialOffer"]["Price"], v["commertialOffer"]["ListPrice"],
                          f"{t['base']}/{p['linkText']}/p", "UYU", foto_vtex(p)))
    return filas


def leer_generica(t):
    def leer(ctx):
        nombre = t["nombre"]
        if t["plataforma"] == "fenicio":
            listas = t["lista"] if isinstance(t["lista"], list) else [t["lista"]]
            ruta = next((r for r in ("/tiendas", "/sucursales", "/locales") if puntos_fenicio(t["base"] + r)), "")
            filas = leer_fenicio(nombre, t["base"], ruta, lambda: [(u, None) for u in listas], 240 if len(listas) == 1 else 120, t["seccion"])(ctx)
        else:
            LOCALES[nombre] = t.get("locales", [])
            filas = []
            for titulo, precio, antes, fuente, moneda, imagen in {
                    "shopify": lista_shopify, "woo": lista_woo, "vtex": lista_vtex}[t["plataforma"]](t):
                seccion = seccion_ropa(titulo, t["seccion"]) if t["rubro"] == "ropa" else t["seccion"]
                filas += [f | ({"moneda": "USD"} if moneda == "USD" else {})
                          for f in rebaja(nombre, titulo, seccion, precio, antes, fuente, imagen) if moneda in ("UYU", "USD")]
        # Más de 80% suele ser un precio mal cargado
        filas = [f for f in filas if f["descuento"] <= 80 and f["precio"] >= (1 if f.get("moneda") else 20)]
        return sorted(filas, key=lambda f: -f["descuento"])[:POR_TIENDA]
    return leer


def puntos_fenicio(url):
    try:
        return re.findall(r'data-lat="(-3\d\.\d+)" data-lng="(-5\d\.\d+)"', bajar(url, 1))
    except Exception:
        return []


GENERICAS = {t["nombre"]: leer_generica(t) for t in TIENDAS}
RUBROS = {t["nombre"]: t["rubro"] for t in TIENDAS}


# ---------- Ferreterías ----------

def leer_cifer(ctx):
    """Ofertas, liquidación y campañas del momento (por ejemplo, Navidad). Precios en dólares."""
    base = "https://www.cifer.com.uy"
    leer = lambda ruta: bajar(base + ruta, codigo="cp1252")
    inicio = leer("/ofertas/")
    filas = []
    for seccion in sorted(set(re.findall(rf'href="(?:{re.escape(base)})?(/(?:ofertas|outlet)[^"/]*/)"', inicio)) | {"/ofertas/"}):
        pagina, vistas = leer(seccion), set()
        if "encontrad" not in pagina:
            raise ValueError(f"cambió la página {seccion}")
        plantilla = re.search(r'href="([^"]*[?&](?:amp;)?pagina=)\d+"', pagina)
        for n in range(1, 40):
            bloques = pagina.split('<article class="prod_item"')[1:]
            for b in bloques:
                enlace = re.search(r'(?s)<h2><a [^>]*href="([^"]+)"[^>]*>(.*?)</a>', b)
                antes = re.search(r'id="str_pa\d+"[^>]*>([\d.]+)<.*?id="str_pa_deci\d+"[^>]*>(,\d+)?<', b, re.S)
                ahora = re.search(r'id="str_pr\d+"[^>]*>([\d.]+)<.*?id="str_pr_deci\d+"[^>]*>(,\d+)?<', b, re.S)
                dolares = re.search(r'class="pmoneda">\s*USD', b)
                if enlace and antes and ahora and enlace[1] not in vistas and "En stock" in b:
                    vistas.add(enlace[1])
                    for f in rebaja("Cifer", texto(enlace[2]), "Ferretería", numero(ahora[1] + (ahora[2] or "")),
                                    numero(antes[1] + (antes[2] or "")), base + enlace[1], foto_en(b, base=base)):
                        filas.append(f | ({"moneda": "USD"} if dolares else {}))
            if len(bloques) < 20 or not plantilla:
                break
            time.sleep(0.5)
            pagina = leer(html.unescape(plantilla[1]).replace(base, "") + str(n))
    return filas


def leer_luissi(ctx):
    """Publica pocas ofertas y sin el precio anterior: se muestran como promo, sin porcentaje."""
    base = "https://luissi.com.uy"
    filas = []
    for ruta, nota in (("/ofertas", "En su sección Ofertas"), ("/megadescuentos-brou", "Megadescuentos BROU")):
        pagina = bajar(base + ruta)
        if "productGroupsContainer" not in pagina:
            raise ValueError(f"cambió la página {ruta}")
        for b in pagina.split('<a class="productViewContainer"')[1:]:
            enlace = re.search(r'href="([^"]+)"', b)
            nombre = re.search(r'(?s)class="productViewName">(.*?)</h2>', b)
            precio = re.search(r'class="productViewPrice">\s*(USD|\$)\s*([\d.,]+)', b)
            hay = re.search(r'id="productStock"[^>]*value="([\d.]+)"', b)
            if enlace and nombre and precio and hay and float(hay[1]) > 0:
                filas.append({"tienda": "Barraca Luissi", "nombre": texto(nombre[1]), "seccion": "Ferretería",
                              "precio": numero(precio[2]), "antes": None, "descuento": 0, "nota": nota,
                              "fuente": base + enlace[1], "foto": foto_en(b, base=base)} | ({"moneda": "USD"} if precio[1] == "USD" else {}))
    return filas


# ---------- Cupones de comida rápida ----------
# Vienen en imágenes: el texto se leyó a mano y está en datos/cupones.json. Acá se comprueba que la
# misma imagen siga publicada; si la cambiaron, el cupón deja de mostrarse y se avisa que hay que releer.

CUPONES = DATOS / "cupones.json"


def leer_cupones(tienda):
    def leer(ctx):
        datos = json.loads(CUPONES.read_text(encoding="utf-8"))[tienda]
        # lo que está entre <!-- --> son cupones retirados
        paginas = {u: re.sub(r"<!--.*?-->", "", bajar(u), flags=re.S) for u in {c.get("url", datos["pagina"]) for c in datos["cupones"]}}
        def imagen(c):
            hallada = re.search(r"""["'(]([^"'()\s]*""" + re.escape(c["imagen"]) + ")", paginas[c.get("url", datos["pagina"])])
            return foto(hallada[1], "https://" + datos["pagina"].split("/")[2]) if hallada else ""

        vigentes = [{"tienda": tienda, "nombre": c["nombre"], "seccion": "Comida rápida", "precio": c["precio"],
                     "antes": None, "descuento": c["descuento"], "nota": c["nota"],
                     "fuente": c.get("url", datos["pagina"]), "foto": imagen(c)}
                    for c in datos["cupones"] if c["imagen"] in paginas[c.get("url", datos["pagina"])]]
        if datos["patron"]:
            nuevas = set(re.findall(datos["patron"], paginas[datos["pagina"]])) - {c["imagen"] for c in datos["cupones"]}
            if nuevas:
                print(f"  ℹ {tienda}: {len(nuevas)} cupones nuevos sin leer")
        return vigentes
    return leer


# ---------- ejecución ----------

class Contexto:
    def __init__(self):
        self.indice = Index(load_boundaries(DATOS / "limites_departamentos_uy.json"))
        self.cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
        self.usadas = {}

    def departamento(self, lat, lon):
        return self.indice.locate(lat, lon) or self.indice.nearest(lat, lon)

    def fichas(self, pedidos):
        """Lee las fichas que faltan o tienen más de DIAS_CACHE días."""
        limite = (HOY - timedelta(days=DIAS_CACHE)).isoformat()

        def leer(par):
            url, lector = par
            guardada = self.cache.get(url)
            if guardada and guardada["leida"] > limite:
                return url, guardada
            try:
                return url, {"leida": HOY.isoformat(), "datos": lector(url)}
            except Exception:
                return url, guardada

        with ThreadPoolExecutor(6) as grupo:
            for url, ficha in grupo.map(leer, pedidos.items()):
                if ficha:
                    self.usadas[url] = ficha
        return {u: self.usadas[u]["datos"] for u in pedidos if u in self.usadas}


def leer_js(ruta):
    if not ruta.exists():
        return {}
    t = ruta.read_text(encoding="utf-8")
    return json.loads(t[t.index("= ") + 2:].rstrip().rstrip(";"))


def guardar_js(ruta, variable, datos):
    temporal = ruta.with_suffix(".tmp")
    temporal.write_text(
        f"// Generado por actualizar_ofertas.py. No editar a mano.\nwindow.{variable} = "
        + json.dumps(datos, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") + ";\n",
        encoding="utf-8")
    temporal.replace(ruta)


HISTORIAL = DATOS / "historial_precios.json"
LECTURA_BUENA = 500    # con tantos productos la página anda: si antes había muchos más, terminó una promoción
DIAS_CAMBIO = 14       # cuánto tiempo se avisa que un precio cambió
DIAS_HISTORIAL = 365   # un producto que no aparece hace más que esto se olvida


def clave_historial(p):
    return hashlib.blake2s(f"{p['tienda']}|{p['fuente']}|{p['nombre']}".encode(), digest_size=8).hexdigest()


def anotar_cambios(productos, historial):
    """Agrega a cada producto "cambio": [día del último cambio, precio anterior], y "minimo" si nunca lo vimos más barato."""
    limite = (HOY - timedelta(days=DIAS_CAMBIO)).isoformat()
    for p in productos:
        p.pop("cambio", None), p.pop("minimo", None)
        pasos = []  # solo cuando cambió el precio, no el "antes" que pone la tienda
        for fecha, precio, _, *moneda in historial.get(clave_historial(p), [0])[1:]:
            if (moneda[0] if moneda else None) == p.get("moneda") and (not pasos or pasos[-1][1] != precio):
                pasos.append([fecha, precio])
        # Un salto enorme suele ser otro tamaño del producto, no otro precio
        if len(pasos) > 1 and pasos[-1][1] == p["precio"] and pasos[-1][0] >= limite and 0.3 < p["precio"] / (pasos[-2][1] or 1) < 3:
            p["cambio"] = [pasos[-1][0], pasos[-2][1]]
            if p["precio"] < min(x[1] for x in pasos[:-1]):
                p["minimo"] = pasos[0][0]


def guardar_historial(productos):
    """Anota un renglón por producto solo cuando cambia el precio: {clave: [visto por última vez, [fecha, precio, antes], ...]}"""
    historial = json.loads(HISTORIAL.read_text(encoding="utf-8")) if HISTORIAL.exists() else {}
    hoy = HOY.isoformat()
    for p in productos:
        clave = clave_historial(p)
        filas = historial.setdefault(clave, [hoy])
        filas[0] = hoy
        dato = [p["precio"], p.get("antes"), *([p["moneda"]] if p.get("moneda") else [])]
        if len(filas) > 1 and filas[-1][0] == hoy:
            filas.pop()  # se leyó dos veces el mismo día: vale la última
        if len(filas) == 1 or filas[-1][1:] != dato:
            filas.append([hoy, *dato])
    limite = (HOY - timedelta(days=DIAS_HISTORIAL)).isoformat()
    renglones = [f"{json.dumps(k)}:{json.dumps(v, separators=(',', ':'))}" for k, v in sorted(historial.items()) if v[0] >= limite]
    temporal = HISTORIAL.with_suffix(".tmp")
    temporal.write_text("{\n" + ",\n".join(renglones) + "\n}\n", encoding="utf-8")
    temporal.replace(HISTORIAL)
    return historial


def reintentar(resultados, lectores, intentar, espera=90):
    """Las que fallaron se leen otra vez, después de una pausa y de a pocas: casi siempre es algo pasajero."""
    fallaron = [n for n, _, error in resultados if error and not re.search(r"Error 40[34]", error)]  # 403 y 404 son una respuesta: no se insiste
    if not fallaron:
        return resultados
    print(f"Se reintentan {len(fallaron)}: {', '.join(fallaron)}", flush=True)
    time.sleep(espera)
    with ThreadPoolExecutor(4) as grupo:
        nuevos = {r[0]: r for r in grupo.map(intentar, [(n, lectores[n]) for n in fallaron])}
    return [nuevos.get(r[0], r) for r in resultados]


def main():
    ctx = Contexto()
    previas, previas_rebajas = leer_js(SALIDA), leer_js(REBAJAS)
    ahora = datetime.now().isoformat(timespec="minutes")
    bancos = {"Santander": leer_santander, "Scotiabank": leer_scotia, "BBVA": leer_bbva,
              "PassCard": leer_passcard, "Itaú": leer_itau, "BROU": leer_brou}
    tiendas = {"El Dorado": leer_eldorado, "Ta-Ta": leer_tata, "Farmashop": leer_farmashop,
               "San Roque": leer_sanroque, "Disco": leer_disco, "Devoto": leer_devoto,
               "Burger King": leer_cupones("Burger King"), "McDonald's": leer_cupones("McDonald's"),
               "Cifer": leer_cifer, "Barraca Luissi": leer_luissi, "Toto": leer_toto, **ROPA, **GENERICAS}

    def intentar(par):
        nombre, lector = par
        try:
            return nombre, lector(ctx), None
        except Exception as error:
            return nombre, None, f"{type(error).__name__}: {error}"

    limite = (HOY + timedelta(days=DIAS_ANTICIPO)).isoformat()
    with ThreadPoolExecutor(10) as grupo:  # cada tienda es un servidor distinto
        resultados = list(grupo.map(intentar, [*bancos.items(), *tiendas.items()]))
    resultados = reintentar(resultados, {**bancos, **tiendas}, intentar)

    ofertas, productos, fechas_bancos, fechas_tiendas, fallas = [], [], {}, {}, 0
    for nombre, nuevas, error in resultados:
        es_tienda = nombre in tiendas
        previo = previas_rebajas if es_tienda else previas
        anteriores = [x for x in previo.get("productos" if es_tienda else "ofertas", [])
                      if x.get("tienda" if es_tienda else "banco") == nombre]
        if nuevas is not None and es_tienda:
            nuevas = list({(x["fuente"], x["nombre"]): x for x in nuevas}.values())  # un producto puede estar en dos góndolas
        elif nuevas is not None:
            nuevas = [o for o in nuevas if (not o["hasta"] or o["hasta"] >= HOY.isoformat())
                      and o.get("desde", "") <= limite]
        # Listas cortas o campañas: cuando terminan, no se conservan las viejas
        es_cupon = nombre in ("Burger King", "McDonald's", "Cifer", "Barraca Luissi", "Si Si", "Forum") or nombre in GENERICAS
        if nuevas is not None and not es_cupon and (not nuevas or len(nuevas) < min(len(anteriores) * 0.4, LECTURA_BUENA)):
            error = f"devolvió solo {len(nuevas)} (antes {len(anteriores)}); puede haber cambiado la página"
        fecha = ahora
        if error:
            fallas += 1
            print(f"  ⚠ {nombre}: {error}. Se conservan {len(anteriores)}.")
            nuevas, fecha = anteriores, previo.get("fuentes", {}).get(nombre)
            if (fecha or "") < (HOY - timedelta(days=DIAS_CONSERVA)).isoformat():
                nuevas, fecha = [], None  # ya es demasiado viejo para mostrarlo
        else:
            print(f"  ✓ {nombre}: {len(nuevas)}")
        (productos if es_tienda else ofertas).extend(nuevas)
        if fecha:
            (fechas_tiendas if es_tienda else fechas_bancos)[nombre] = fecha
    completar_fotos(ofertas)
    guardar_js(SALIDA, "OFERTAS_AUTO", {"fuentes": fechas_bancos, "ofertas": ofertas})
    try:  # se anota solo lo leído hoy, no lo que se conserva de días anteriores
        anotar_cambios(productos, guardar_historial([p for p in productos if fechas_tiendas.get(p["tienda"]) == ahora]))
    except Exception as error:
        print(f"  ⚠ Historial de precios: {type(error).__name__}: {error}")
    guardar_js(REBAJAS, "REBAJAS", {"fuentes": fechas_tiendas,
                                     "locales": previas_rebajas.get("locales", {}) | {t: p for t, p in LOCALES.items() if p or (t in GENERICAS and t not in previas_rebajas.get("locales", {}))},
                                     "rubros": RUBROS,
                                     "productos": productos})
    CACHE.write_text(json.dumps(ctx.usadas or ctx.cache, ensure_ascii=False), encoding="utf-8")
    print(f"Total: {len(ofertas)} beneficios y {len(productos)} productos rebajados.")
    return 1 if fallas else 0


if __name__ == "__main__":
    if sys.stdout is None:  # tarea programada, sin ventana: el resultado queda en un archivo
        sys.stdout = sys.stderr = open(DATOS / "ultima_actualizacion.txt", "w", encoding="utf-8", buffering=1)
        print(datetime.now().strftime("%d/%m/%Y %H:%M"))
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main())
