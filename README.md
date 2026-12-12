# Ventana Maule

Prototipo del Laboratorio aplicado N.º 1 (IA para la Gestión, MBA UTalca), por el grupo Ruth Moya, Darío Rojas y Evelyn Villagra.
Panel que ayuda a productores, cooperativas y compradores frutícolas del Maule a decidir **cuándo y dónde vender**: precios mayoristas de ODEPA, precio neto en predio por mercado (con flete por distancia), mapa de calor por mercado y día, indicadores económicos de mindicador.cl (dólar, euro, UF, UTM, IPC), pronóstico de lluvia de Open-Meteo, calculadora de margen, asociatividad y lista de verificación con informe imprimible.

## Arquitectura

```mermaid
flowchart LR
  subgraph F["Fuentes de datos"]
    ODEPA[("ODEPA<br/>datos abiertos")]
    MI["API mindicador.cl<br/>dólar, UF, UTM, IPC"]
    OM["API Open-Meteo<br/>clima actual y 7 días"]
    OSM["OpenStreetMap<br/>mapa y Nominatim"]
  end
  subgraph G["GitHub"]
    GA["GitHub Actions<br/>scraping en Python<br/>cada día hábil"]
    REPO["Repositorio<br/>precios_odepa.json"]
  end
  subgraph N["Netlify"]
    WEB["Ventana Maule<br/>ventana-maule.netlify.app"]
    FN["Función /api/ofertas"]
    DB[("Netlify Blobs<br/>precios de productores")]
  end
  P(["Productor"])
  C(["Comprador"])
  ODEPA --> GA --> REPO --> WEB
  MI --> WEB
  OM --> WEB
  OSM --> WEB
  WEB <--> FN <--> DB
  P -- "publica precio y ubicación" --> WEB
  C -- "busca ofertas directas" --> WEB
```

## Estructura
```
index.html, styles.css, app.js      → app web estática (sin claves ni dependencias)
data/precios_odepa.json             → datos extraídos (los genera el script)
data/precios_odepa.csv              → la misma extracción en CSV (evidencia)
extraccion/extraer_odepa.py         → scraping del catálogo ODEPA + extracción del CSV
```

## Paso 1: extraer los datos (unos 5 min)
```bash
cd extraccion
pip install -r requirements.txt
python extraer_odepa.py          # últimos 45 días de fruta
```
Guarda una **captura de la consola** como evidencia: muestra las filas de origen, las columnas, el rango de fechas y una muestra de 5 filas.
**Para contrastar con la fuente**, busca 2 o 3 de esas filas en la consulta de precios mayoristas de ODEPA (odepa.gob.cl → Precios → Mayoristas frutas y hortalizas) y compara fecha, mercado y precio.

## Paso 2: probar en tu computador
```bash
python -m http.server 8000      # desde la carpeta ventana-maule
```
Abre http://localhost:8000. Si abres el index.html con doble clic, el navegador no deja leer el JSON.

## Paso 3: publicar (GitHub + Netlify)
1. En GitHub, ve a Actions → «Actualizar precios ODEPA» → **Run workflow**. El workflow corre el script en GitHub y guarda los datos en `data/`. Después se repite automáticamente de lunes a viernes.
2. En Netlify, ve a Add new site → Import an existing project → GitHub → `ventana-maule`. El archivo `netlify.toml` ya define que no hay build y que se publica la raíz. Cada vez que cambien los datos, Netlify vuelve a publicar solo.
Abre la URL en una **ventana privada** y comprueba que funcionen el dólar, el clima, los filtros y el CSV.

## Cumplimiento de los requisitos mínimos
| Requisito | Dónde se cumple |
|---|---|
| Necesidad, usuarios y decisión | Tarjetas al inicio de la app |
| ≥ 2 fuentes exploradas (utilidad, formato, actualización) | Tabla «Fuentes, método y uso de IA»: ODEPA, mindicador.cl y Open-Meteo |
| Scraping de una página autorizada → CSV/JSON | `extraer_odepa.py`: lee el HTML del catálogo (BeautifulSoup), localiza el CSV del año y la fecha de actualización, y guarda JSON y CSV. Licencia CC-BY |
| ≥ 1 API externa funcional | mindicador.cl (dólar y UF) y Open-Meteo (pronóstico), consultadas en vivo, con timeout y mensajes de error |
| Interacción útil | Filtros de producto, variedad, mercado y comuna; botón para actualizar las APIs; calculadora de margen; descarga CSV |
| Publicación con URL pública | Paso 3 |
| Valor, uso de IA y limitaciones | Sección final de la app y la ficha |

## Registro de prompts (base para la ficha; ajústalo a lo que realmente usaste)
1. «Quiero hacer una página como [referencia]. Considera las instrucciones del laboratorio [PDF adjunto] y cumple todas sus características.»
2. Validación pedida a la IA: no inventar endpoints ni valores, verificar las columnas del CSV de ODEPA en su diccionario de datos y no presentar datos simulados como reales.
3. Correcciones hechas: (a) la normalización a kilos interpretaba «$/kilo (en caja de 10 kilos)» como 10 kg; se corrigió para que el precio por kilo tenga prioridad. (b) La página se probó con un navegador automatizado: sin errores de consola y con manejo de fallos de cada API.

## Limitaciones
Son precios mayoristas en mercados, no precios a productor ni FOB. El CLP/kg solo se calcula cuando la unidad trae kilos. Los datos de ODEPA se actualizan al volver a correr el script. La señal es una regla simple, no un pronóstico.
