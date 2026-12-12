"""
Ventana Maule - Extracción de precios mayoristas de fruta (ODEPA, datos abiertos CC-BY)

Paso 1 (scraping): lee la página HTML del catálogo de datos abiertos de ODEPA y
        localiza el enlace al CSV del año en curso y la fecha de última actualización.
Paso 2 (extracción): descarga el CSV, filtra frutas de los últimos N días,
        normaliza el precio a CLP/kg cuando la unidad lo permite.
Paso 3 (guardado): escribe ../data/precios_odepa.json (lo usa la app) y
        ../data/precios_odepa.csv (evidencia / revisión en Excel).

Uso:
    pip install -r requirements.txt
    python extraer_odepa.py            # últimos 45 días
    python extraer_odepa.py --dias 60

Fuente autorizada: https://datos.odepa.gob.cl (licencia Creative Commons Attribution).
Se hace UNA consulta al catálogo y UNA descarga: sin consultas masivas.
"""
import argparse
import io
import json
import re
import sys
import unicodedata
from datetime import datetime, timedelta
from pathlib import Path

import pandas as pd
import requests
from bs4 import BeautifulSoup

CATALOGO = "https://datos.odepa.gob.cl/dataset/precios-mayoristas-de-frutas-y-hortalizas"
# Respaldo verificado el 12-12-2026, por si cambia el HTML del catálogo
CSV_RESPALDO = ("https://datos.odepa.gob.cl/dataset/33f10516-acbe-4446-b633-68244b9b6b26/"
                "resource/580beca0-e87e-4dd4-9e8a-0bd92773f4a6/download/"
                "precio_mayorista_fruta-hortaliza_2026.csv")
HEADERS = {"User-Agent": "VentanaMaule/1.0 (prototipo academico MBA UTalca)"}
SALIDA = Path(__file__).resolve().parent.parent / "data"


def sin_tildes(texto):
    t = unicodedata.normalize("NFKD", str(texto))
    return "".join(c for c in t if not unicodedata.combining(c)).strip().lower()


def scrapear_catalogo(anio):
    """Scraping del HTML del catálogo: URL del CSV del año y fecha de actualización."""
    r = requests.get(CATALOGO, headers=HEADERS, timeout=30)
    r.raise_for_status()
    soup = BeautifulSoup(r.text, "html.parser")
    url_csv = None
    for a in soup.find_all("a", href=True):
        if a["href"].endswith(f"_{anio}.csv"):
            url_csv = a["href"]
            break
    actualizado = None
    for th in soup.find_all(["th", "dt"]):
        if sin_tildes(th.get_text()) in ("ultima actualizacion", "last updated", "modificado por ultima vez"):
            sig = th.find_next(["td", "dd"])
            if sig:
                actualizado = sig.get_text(strip=True)
                break
    recursos = [a["href"] for a in soup.find_all("a", href=True) if a["href"].endswith(".csv")]
    return url_csv, actualizado, len(set(recursos))


def leer_csv(contenido):
    for enc in ("utf-8-sig", "latin-1"):
        try:
            return pd.read_csv(io.BytesIO(contenido), sep=None, engine="python", encoding=enc)
        except UnicodeDecodeError:
            continue
    raise RuntimeError("No se pudo decodificar el CSV")


def kg_por_unidad(unidad):
    """'$/caja 5 kilos' -> 5.0 ; '$/kilo' -> 1.0 ; sin kilos (bandeja, unidad) -> None"""
    u = sin_tildes(unidad)
    if re.match(r"\$/\s*(kilos?|kg)\b", u):  # precio ya está por kilo
        return 1.0
    m = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:kilos?|kg)", u)
    if m:
        return float(m.group(1).replace(",", "."))
    return None


def a_numero(valor):
    """Convierte '12.500', '$12.500', '12500,5', '12,500.5' o 12500 a float."""
    if valor is None or (isinstance(valor, float) and pd.isna(valor)):
        return None
    if isinstance(valor, (int, float)):
        return float(valor)
    s = re.sub(r"[^\d,.\-]", "", str(valor))
    if not s or s in "-.,":
        return None
    if "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):   # 12.500,5 (formato chileno)
            s = s.replace(".", "").replace(",", ".")
        else:                             # 12,500.5 (formato inglés)
            s = s.replace(",", "")
    elif "," in s:
        s = s.replace(",", "") if re.fullmatch(r"-?\d{1,3}(,\d{3})+", s) else s.replace(",", ".")
    elif re.fullmatch(r"-?\d{1,3}(\.\d{3})+", s):  # 12.500 = doce mil quinientos
        s = s.replace(".", "")
    try:
        return float(s)
    except ValueError:
        return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dias", type=int, default=45)
    ap.add_argument("--anio", type=int, default=datetime.now().year)
    args = ap.parse_args()

    print("1) Scraping del catálogo ODEPA...")
    try:
        url_csv, actualizado, n_rec = scrapear_catalogo(args.anio)
        print(f"   recursos CSV encontrados: {n_rec} | última actualización: {actualizado}")
    except requests.RequestException as e:
        print(f"   aviso: no se pudo leer el catálogo ({e}); se usa la URL de respaldo")
        url_csv, actualizado = None, None
    url_csv = url_csv or CSV_RESPALDO
    print(f"   CSV: {url_csv}")

    print("2) Descargando CSV (una sola descarga)...")
    r = requests.get(url_csv, headers=HEADERS, timeout=120)
    r.raise_for_status()
    df = leer_csv(r.content)
    filas_origen = len(df)
    df.columns = [sin_tildes(c) for c in df.columns]
    print(f"   filas en origen: {filas_origen} | columnas: {list(df.columns)}")

    col = {
        "fecha": "fecha", "region": "region", "mercado": "mercado", "subsector": "subsector",
        "producto": "producto", "variedad": "variedad / tipo", "calidad": "calidad",
        "unidad": "unidad de comercializacion", "origen": "origen", "volumen": "volumen",
        "pmin": "precio minimo", "pmax": "precio maximo", "pprom": "precio promedio",
    }
    faltan = [v for v in col.values() if v not in df.columns]
    if faltan:
        sys.exit(f"ERROR: columnas no encontradas {faltan}. Revise el diccionario de datos en el catálogo.")

    df["_fecha"] = pd.to_datetime(df[col["fecha"]], errors="coerce", dayfirst=False)
    df = df[df["_fecha"].notna()]
    hasta = df["_fecha"].max()
    desde = hasta - timedelta(days=args.dias)
    df = df[(df["_fecha"] >= desde) & df[col["subsector"]].map(sin_tildes).str.contains("fruta")]

    print("   ejemplo de valores crudos de precio:", df[col["pprom"]].head(3).tolist())
    for k in ("volumen", "pmin", "pmax", "pprom"):
        df[col[k]] = pd.to_numeric(df[col[k]].map(a_numero), errors="coerce")
    sin_precio = df[col["pprom"]].isna().mean()
    print(f"   filas sin precio promedio tras la conversión: {sin_precio:.1%}")
    if sin_precio > 0.5:
        sys.exit("ERROR: más de la mitad de los precios no se pudo convertir. Revise el formato en el CSV.")
    df["_kg"] = df[col["unidad"]].map(kg_por_unidad)
    df["_precio_kg"] = (df[col["pprom"]] / df["_kg"]).round(1)

    salida = df.sort_values("_fecha")
    filas = []
    for _, x in salida.iterrows():
        filas.append([
            x["_fecha"].strftime("%Y-%m-%d"), x[col["region"]], x[col["mercado"]], x[col["producto"]],
            x[col["variedad"]], x[col["calidad"]], x[col["unidad"]], x[col["origen"]],
            None if pd.isna(x[col["volumen"]]) else int(x[col["volumen"]]),
            None if pd.isna(x[col["pmin"]]) else float(x[col["pmin"]]),
            None if pd.isna(x[col["pmax"]]) else float(x[col["pmax"]]),
            None if pd.isna(x[col["pprom"]]) else float(x[col["pprom"]]),
            x["_kg"] if pd.notna(x["_kg"]) else None,
            None if pd.isna(x["_precio_kg"]) else float(x["_precio_kg"]),
        ])

    columnas = ["fecha", "region", "mercado", "producto", "variedad", "calidad", "unidad", "origen",
                "volumen", "precio_min", "precio_max", "precio_prom", "kg_unidad", "precio_kg"]
    meta = {
        "fuente": "ODEPA - Precios mayoristas de frutas y hortalizas (datos abiertos, CC-BY)",
        "url_catalogo": CATALOGO, "url_csv": url_csv,
        "ultima_actualizacion_catalogo": actualizado,
        "extraido_en": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "filas_origen": filas_origen, "filas_guardadas": len(filas),
        "desde": desde.strftime("%Y-%m-%d"), "hasta": hasta.strftime("%Y-%m-%d"),
    }
    SALIDA.mkdir(exist_ok=True)
    (SALIDA / "precios_odepa.json").write_text(
        json.dumps({"meta": meta, "columnas": columnas, "filas": filas}, ensure_ascii=False), encoding="utf-8")
    pd.DataFrame(filas, columns=columnas).to_csv(SALIDA / "precios_odepa.csv", index=False, encoding="utf-8-sig")

    print(f"3) Guardado: {len(filas)} filas de fruta entre {meta['desde']} y {meta['hasta']}")
    print(f"   {SALIDA / 'precios_odepa.json'}")
    print("   Muestra para contrastar con la fuente (pegue en la ficha):")
    print(pd.DataFrame(filas[-5:], columns=columnas)[["fecha", "mercado", "producto", "variedad", "unidad", "precio_prom"]]
          .to_string(index=False))


if __name__ == "__main__":
    main()
