"""
Arma el sitio de un cliente: código compartido (app/) + su configuración.

Dónde está la configuración de cada cliente:
  - clientes/demo/          el demo (público, en este repositorio)
  - clientes-privados/<c>/  restaurantes reales: copia local del repositorio PRIVADO
                            cajaclara-clientes. Git ignora esta carpeta aquí, así que
                            nunca se sube al repositorio público.

    python construir.py demo              -> docs/            (lo publica GitHub Pages)
    python construir.py mi-restaurante    -> sitios/mi-restaurante/

Revisa que la configuración sea segura antes de armar:
  - El sitio "demo" debe tener datosDemo: true.
  - Cualquier restaurante debe tener datosDemo: false y ningún PIN en config.js.
"""
import re
import shutil
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
APP = RAIZ / "app"
CLIENTES = RAIZ / "clientes"                    # público: solo el demo
PRIVADOS = RAIZ / "clientes-privados"           # privado: repositorio cajaclara-clientes


def fallar(msg):
    print("ERROR:", msg)
    sys.exit(1)


def revisar(cliente, texto):
    sitio = re.search(r'^\s*sitio:\s*"([^"]+)"', texto, re.M)
    demo = re.search(r"^\s*datosDemo:\s*(true|false)", texto, re.M)
    if not sitio:
        fallar('config.js no tiene sitio: "..."')
    if sitio.group(1) != cliente:
        fallar(f'en config.js dice sitio: "{sitio.group(1)}" pero la carpeta es "{cliente}". Deben ser iguales.')
    if not demo:
        fallar("config.js no tiene datosDemo: true/false")
    if cliente == "demo":
        if demo.group(1) != "true":
            fallar("el sitio demo debe tener datosDemo: true")
    else:
        if demo.group(1) != "false":
            fallar(f'"{cliente}" es un restaurante: datosDemo debe ser false')
        if re.search(r"^\s*(pin|pinDueno)\s*:", texto, re.M):
            fallar(f'config.js de "{cliente}" tiene PIN. En un restaurante los PIN se crean en la app.')


def carpeta_de(cliente):
    if cliente == "demo":
        return CLIENTES / "demo"
    if (CLIENTES / cliente).exists():
        fallar(f'"{cliente}" está en clientes/, que es público. Los restaurantes van en clientes-privados/.')
    if not PRIVADOS.is_dir():
        fallar("no existe clientes-privados/. Clona ahí el repositorio privado de clientes:\n"
               "  git clone <repositorio-privado-de-clientes> clientes-privados")
    return PRIVADOS / cliente


def construir(cliente):
    carpeta = carpeta_de(cliente)
    config = carpeta / "config.js"
    if not config.is_file():
        fallar(f"no existe {config.relative_to(RAIZ)}")
    revisar(cliente, config.read_text(encoding="utf-8"))

    destino = RAIZ / ("docs" if cliente == "demo" else f"sitios/{cliente}")
    if destino.exists():
        shutil.rmtree(destino)
    shutil.copytree(APP, destino)
    # Archivos del cliente: config.js va a js/; lo demás (logo, etc.) se copia tal cual.
    for f in carpeta.rglob("*"):
        if f.is_file():
            rel = Path("js/config.js") if f.name == "config.js" and f.parent == carpeta else f.relative_to(carpeta)
            (destino / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(f, destino / rel)
    (destino / ".nojekyll").write_text("")  # GitHub Pages sirve los archivos tal cual
    print(f"Listo: {destino.relative_to(RAIZ)}/ ({cliente})")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__)
        privados = sorted(p.name for p in PRIVADOS.iterdir() if p.is_dir() and not p.name.startswith(".")) if PRIVADOS.is_dir() else []
        print("Clientes: demo" + "".join(", " + c for c in privados))
        sys.exit(1)
    construir(sys.argv[1])
