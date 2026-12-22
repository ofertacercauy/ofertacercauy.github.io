#!/usr/bin/env python3
# OfertaCerca - Asigna el departamento a cada comercio según sus coordenadas.
# Usa los límites departamentales de OpenStreetMap (se descargan una vez y
# quedan guardados en datos/limites_departamentos_uy.json).
#
# Ejecutar desde la carpeta principal del proyecto:
#   py asignar_departamentos.py
# Por defecto completa solo los comercios SIN departamento y guarda una copia
# de respaldo del archivo antes de modificarlo.

import argparse, json, math, re, shutil, sys, time, unicodedata
import urllib.parse, urllib.request, urllib.error
from pathlib import Path

ENDPOINTS = [
    "https://ovp.dresel.systems/api-sa/interpreter",
    "https://overpass-api.de/api/interpreter",
]
QUERY = (
    '[out:json][timeout:240];'
    'area["ISO3166-1"="UY"]["admin_level"="2"]->.uy;'
    'rel(area.uy)["boundary"="administrative"]["admin_level"="4"];'
    'out geom;'
)
DEPARTMENTS = {
    "artigas":"Artigas", "canelones":"Canelones", "cerro largo":"Cerro Largo",
    "colonia":"Colonia", "durazno":"Durazno", "flores":"Flores",
    "florida":"Florida", "lavalleja":"Lavalleja", "maldonado":"Maldonado",
    "montevideo":"Montevideo", "paysandu":"Paysandú", "rio negro":"Río Negro",
    "rivera":"Rivera", "rocha":"Rocha", "salto":"Salto",
    "san jose":"San José", "soriano":"Soriano", "tacuarembo":"Tacuarembó",
    "treinta y tres":"Treinta y Tres",
}
BAND = 0.02          # grados de latitud por franja (acelera la búsqueda)
MAX_FUERA_KM = 3.0   # puntos en la costa o el agua: se asigna el departamento más cercano


def norm(value):
    value = unicodedata.normalize("NFKD", str(value or "").strip().lower())
    value = "".join(c for c in value if not unicodedata.combining(c))
    value = re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", value)).strip()
    return re.sub(r"^departamento (de )?", "", value)


def download_boundaries():
    payload = urllib.parse.urlencode({"data": QUERY}).encode()
    last_error = None
    for endpoint in ENDPOINTS:
        for attempt in range(3):
            req = urllib.request.Request(endpoint, data=payload, method="POST", headers={
                "User-Agent": "OfertaCerca/1.0 (directorio de comercios de Uruguay)",
                "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
            })
            try:
                with urllib.request.urlopen(req, timeout=300) as response:
                    return json.loads(response.read().decode("utf-8"))
            except Exception as exc:
                last_error = exc
                print(f"  {endpoint}: {exc}; reintento...")
                time.sleep(15 * (attempt + 1))
    raise RuntimeError(f"No se pudieron descargar los límites: {last_error}")


def load_boundaries(cache):
    if cache.exists():
        with cache.open(encoding="utf-8") as f:
            data = json.load(f)
    else:
        print("Descargando límites departamentales de OpenStreetMap...")
        data = download_boundaries()
        cache.parent.mkdir(parents=True, exist_ok=True)
        with cache.open("w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
    departments = {}
    for rel in data.get("elements", []):
        name = DEPARTMENTS.get(norm(rel.get("tags", {}).get("name")))
        if not name:
            continue
        segments = []
        for member in rel.get("members", []):
            if member.get("type") != "way" or member.get("role") not in ("outer", "inner", ""):
                continue
            pts = member.get("geometry") or []
            for a, b in zip(pts, pts[1:]):
                segments.append((a["lat"], a["lon"], b["lat"], b["lon"]))
        if segments:
            departments[name] = segments
    if len(departments) != 19:
        faltan = sorted(set(DEPARTMENTS.values()) - set(departments))
        print(f"Aviso: se obtuvieron {len(departments)} de 19 departamentos. Faltan: {faltan}")
    return departments


class Index:
    """Segmentos de cada departamento agrupados por franjas de latitud."""

    def __init__(self, departments):
        self.bands = {}
        for name, segments in departments.items():
            for seg in segments:
                lo, hi = sorted((seg[0], seg[2]))
                for band in range(math.floor(lo / BAND), math.floor(hi / BAND) + 1):
                    self.bands.setdefault(band, []).append((name, seg))

    def locate(self, lat, lon):
        # Ray casting hacia el este (regla par-impar sobre todos los anillos).
        crossings = {}
        for name, (y1, x1, y2, x2) in self.bands.get(math.floor(lat / BAND), ()):
            if (y1 > lat) != (y2 > lat):
                x = x1 + (lat - y1) * (x2 - x1) / (y2 - y1)
                if x > lon:
                    crossings[name] = crossings.get(name, 0) + 1
        inside = [n for n, c in crossings.items() if c % 2 == 1]
        return inside[0] if len(inside) == 1 else None

    def nearest(self, lat, lon):
        best, best_km = None, float("inf")
        kx = 111.32 * math.cos(math.radians(lat))
        base = math.floor(lat / BAND)
        reach = int(MAX_FUERA_KM / 111 / BAND) + 1
        for band in range(base - reach, base + reach + 1):
            for name, (y1, x1, y2, x2) in self.bands.get(band, ()):
                ax, ay = (x1 - lon) * kx, (y1 - lat) * 111.0
                bx, by = (x2 - lon) * kx, (y2 - lat) * 111.0
                dx, dy = bx - ax, by - ay
                t = 0.0 if dx == dy == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
                d = math.hypot(ax + t * dx, ay + t * dy)
                if d < best_km:
                    best, best_km = name, d
        return best if best_km <= MAX_FUERA_KM else None


def assign(records, index, overwrite=False):
    """Completa 'departamento' en la lista. Devuelve (asignados, sin_resolver)."""
    assigned = unresolved = 0
    for record in records:
        if record.get("departamento") and not overwrite:
            continue
        try:
            lat, lon = float(record["lat"]), float(record["lon"])
        except (KeyError, TypeError, ValueError):
            unresolved += 1
            continue
        name = index.locate(lat, lon) or index.nearest(lat, lon)
        if name:
            record["departamento"] = name
            assigned += 1
        else:
            unresolved += 1
    return assigned, unresolved


def write_js(data, json_path):
    """Copia del JSON como .js, para abrir index.html con doble clic (file://),
    donde el navegador no permite fetch() del JSON."""
    js_path = Path(json_path).with_suffix(".js")
    with js_path.open("w", encoding="utf-8") as f:
        f.write("// Generado automáticamente a partir de ")
        f.write(Path(json_path).name)
        f.write(". No editar a mano.\nwindow.DATOS_COMERCIOS = ")
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    return js_path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--archivo", default="datos/comercios_ampliado.json")
    parser.add_argument("--limites", default="datos/limites_departamentos_uy.json")
    parser.add_argument("--recalcular-todos", action="store_true",
                        help="Recalcula también los que ya tienen departamento.")
    args = parser.parse_args()
    target = Path(args.archivo)
    if not target.exists():
        raise SystemExit(f"No encuentro {target}. Ejecutá desde la carpeta principal del proyecto.")
    with target.open(encoding="utf-8") as f:
        data = json.load(f)
    index = Index(load_boundaries(Path(args.limites)))
    assigned, unresolved = assign(data["comercios"], index, args.recalcular_todos)
    backup = target.with_suffix(".respaldo.json")
    shutil.copyfile(target, backup)
    data["nota"] = (
        "La presencia en el directorio no confirma actividad actual ni horarios vigentes. "
        "El departamento de los registros sin ese dato se calculó a partir de sus coordenadas "
        "y los límites departamentales de OpenStreetMap."
    )
    with target.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print(f"Copia para abrir sin servidor: {write_js(data, target).resolve()}")
    print(f"Departamentos asignados: {assigned}")
    print(f"Sin resolver (sin coordenadas o fuera de Uruguay): {unresolved}")
    print(f"Respaldo: {backup.resolve()}")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"\nERROR: {error}", file=sys.stderr)
        sys.exit(1)
