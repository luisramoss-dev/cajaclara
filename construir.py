"""
Arma el sitio de un cliente: código compartido (app/) + su configuración.

Dónde está la configuración de cada cliente:
  - clientes/demo/          el demo (público, en este repositorio)
  - clientes-privados/<c>/  restaurantes reales: copia local del repositorio PRIVADO
                            cajaclara-clientes. Git ignora esta carpeta aquí, así que
                            nunca se sube al repositorio público.

    python construir.py demo                      -> docs/   (lo publica GitHub Pages)
    python construir.py mi-restaurante --real     -> sitios/mi-restaurante/

Orden de publicación (CLAUDE.md, "Actualizaciones sin romper el negocio"):
  1. Primero el demo con la versión nueva. Se prueba uno o dos días.
  2. Después cada restaurante, aparte y con la orden explícita --real. construir.py se niega
     si el demo (docs/) no tiene ya la misma versión, o si falta --real.
  Publicar a los restaurantes en la mañana, nunca en su horario de trabajo (noche).

La versión y las novedades salen de CAMBIOS.md (la primera sección "## x.y.z · fecha")
y quedan en js/version.js; la app las muestra en Ajustes → Novedades.

Revisa que la configuración sea segura antes de armar:
  - El sitio "demo" debe tener datosDemo: true.
  - Cualquier restaurante debe tener datosDemo: false, ningún PIN en config.js,
    nunca portada: true, y su PROPIO dominio (dominio: "caja.mirestaurante.com"):
    cada restaurante se publica en su propio origen para que una falla en un sitio
    no pueda leer los datos de otro (ver SEGURIDAD.md, punto 7).

Además:
  - Pone la versión (?v=AAAAMMDDHHMM) en index.html: el celular nunca mezcla archivos viejos y nuevos.
  - Restaurante: escribe _headers (encabezados de seguridad para Cloudflare Pages) y CNAME.
  - Demo: prepara las fotos de la portada (clientes/demo/fotos/*.jpg) en AVIF y WebP de
    480, 800 y 1200 px, sin metadatos EXIF. Las fotos SOLO van al demo.
"""
import re
import shutil
import sys
import time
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
        if re.search(r"^\s*portada:\s*true", texto, re.M):
            fallar(f'"{cliente}" es un restaurante: la portada es solo del demo. Quita portada: true.')
        dominio = re.search(r'^\s*dominio:\s*"([^"]+)"', texto, re.M)
        if not dominio:
            fallar(f'"{cliente}" no tiene dominio: "...". Cada restaurante va en su propio origen (SEGURIDAD.md, punto 7).')
        d = dominio.group(1).lower()
        if not re.fullmatch(r"[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+", d):
            fallar(f'dominio "{d}" no es válido. Ejemplo: caja.mirestaurante.com')
        if not re.search(r'^\s*soporteWhatsApp:\s*"\d{10,15}"', texto, re.M):
            print(f'AVISO: "{cliente}" no tiene soporteWhatsApp: "57300…". "Reportar un problema" solo copiará el texto.')
        if d.endswith("github.io"):
            fallar(f'dominio "{d}" es compartido con el demo y otros sitios. Usa un subdominio propio o un proyecto de Cloudflare Pages.')
        return d
    return None


# Encabezados de seguridad (Cloudflare Pages los lee de _headers; GitHub Pages no permite encabezados).
CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; "
       "connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; manifest-src 'self'; "
       "worker-src 'self'; frame-ancestors 'none'")
HEADERS = f"""/*
  Content-Security-Policy: {CSP}
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: geolocation=(), microphone=(), camera=(), payment=(), usb=()
  Cross-Origin-Opener-Policy: same-origin
  Strict-Transport-Security: max-age=31536000; includeSubDomains
/sw.js
  Cache-Control: no-cache
/index.html
  Cache-Control: no-cache
/js/*
  Cache-Control: no-cache
"""


def version_actual():
    """Lee la primera sección de CAMBIOS.md: número, fecha y novedades (líneas "- ")."""
    texto = (RAIZ / "CAMBIOS.md").read_text(encoding="utf-8")
    m = re.search(r"^## (\d+\.\d+\.\d+)\s*·\s*(.+)$", texto, re.M)
    if not m:
        fallar('CAMBIOS.md no tiene una sección "## 1.2.3 · fecha"')
    resto = texto[m.end():]
    fin = re.search(r"^## ", resto, re.M)
    novedades = re.findall(r"^- (.+)$", resto[:fin.start()] if fin else resto, re.M)
    return m.group(1), m.group(2).strip(), novedades


def version_js(numero, fecha, novedades):
    import json
    datos = {"numero": numero, "fecha": fecha, "novedades": novedades}
    nl = chr(10)
    return ("// Generado por construir.py desde CAMBIOS.md. No editar a mano." + nl
            + f"window.VERSION = {json.dumps(datos, ensure_ascii=False, indent=1)};" + nl)


def version_del_demo():
    f = RAIZ / "docs" / "js" / "version.js"
    m = re.search(r'"numero":\s*"([^"]+)"', f.read_text(encoding="utf-8")) if f.is_file() else None
    return m.group(1) if m else None


def fotos_demo(origen, destino):
    """Fotos de la portada: AVIF + WebP en 480/800/1200 px, sin EXIF. Solo para el demo."""
    try:
        from PIL import Image, ImageOps
    except ImportError:
        fallar("falta Pillow para preparar las fotos del demo: pip install pillow")
    destino.mkdir(parents=True, exist_ok=True)
    for jpg in sorted(origen.glob("*.jpg")):
        with Image.open(jpg) as im:
            im = ImageOps.exif_transpose(im).convert("RGB")  # gira según EXIF y lo descarta
            for ancho in (480, 800, 1200):
                if ancho > im.width and ancho != 480:
                    continue
                alto = round(im.height * ancho / im.width)
                peq = im.resize((ancho, alto), Image.LANCZOS)
                # Sin exif= ni icc_profile: los archivos salen sin metadatos.
                peq.save(destino / f"{jpg.stem}-{ancho}.avif", "AVIF", quality=52, speed=6)
                peq.save(destino / f"{jpg.stem}-{ancho}.webp", "WEBP", quality=74, method=6)


def carpeta_de(cliente):
    if cliente == "demo":
        return CLIENTES / "demo"
    if (CLIENTES / cliente).exists():
        fallar(f'"{cliente}" está en clientes/, que es público. Los restaurantes van en clientes-privados/.')
    if not PRIVADOS.is_dir():
        fallar("no existe clientes-privados/. Clona ahí el repositorio privado de clientes:\n"
               "  git clone <repositorio-privado-de-clientes> clientes-privados")
    return PRIVADOS / cliente


def construir(cliente, real=False):
    numero, fecha, novedades = version_actual()
    if cliente != "demo":
        if not real:
            fallar(f'"{cliente}" es un restaurante real. Se publica aparte y con orden explícita: '
                   f"python construir.py {cliente} --real")
        demo = version_del_demo()
        if demo != numero:
            fallar(f"el demo tiene la versión {demo or 'ninguna'} y CAMBIOS.md dice {numero}. "
                   "Publica primero el demo (python construir.py demo), pruébalo uno o dos días y después los restaurantes.")
    carpeta = carpeta_de(cliente)
    config = carpeta / "config.js"
    if not config.is_file():
        fallar(f"no existe {config.relative_to(RAIZ)}")
    dominio = revisar(cliente, config.read_text(encoding="utf-8"))

    destino = RAIZ / ("docs" if cliente == "demo" else f"sitios/{cliente}")
    if destino.exists():
        shutil.rmtree(destino)
    shutil.copytree(APP, destino)
    # Archivos del cliente: config.js va a js/; lo demás (logo, etc.) se copia tal cual.
    # La carpeta fotos/ (portada) es solo del demo y se prepara aparte.
    for f in carpeta.rglob("*"):
        if f.is_file() and "fotos" not in f.relative_to(carpeta).parts:
            rel = Path("js/config.js") if f.name == "config.js" and f.parent == carpeta else f.relative_to(carpeta)
            (destino / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(f, destino / rel)
    if cliente == "demo" and (carpeta / "fotos").is_dir():
        fotos_demo(carpeta / "fotos", destino / "fotos")

    (destino / "js" / "version.js").write_text(version_js(numero, fecha, novedades), encoding="utf-8")

    # Versión en index.html (?v=): cambia en cada construcción.
    version = numero + "-" + time.strftime("%Y%m%d%H%M")
    indice = destino / "index.html"
    indice.write_text(re.sub(r"\?v=[\w.-]+", f"?v={version}", indice.read_text(encoding="utf-8")), encoding="utf-8")

    if cliente == "demo":
        (destino / ".nojekyll").write_text("")  # GitHub Pages sirve los archivos tal cual
    else:
        (destino / "_headers").write_text(HEADERS, encoding="utf-8")
        (destino / "CNAME").write_text(dominio + "\n", encoding="utf-8")
    print(f"Listo: {destino.relative_to(RAIZ)}/ ({cliente}, versión {numero})")
    if cliente == "demo":
        print(f"Siguiente: git commit, git tag v{numero} y git push --tags. Los restaurantes, en uno o dos días.")
    else:
        print("Recuerda: publícalo en la mañana, no en el horario del restaurante.")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--real"]
    if len(args) != 1:
        print(__doc__)
        privados = sorted(p.name for p in PRIVADOS.iterdir() if p.is_dir() and not p.name.startswith(".")) if PRIVADOS.is_dir() else []
        print("Clientes: demo" + "".join(", " + c for c in privados))
        sys.exit(1)
    construir(args[0], real="--real" in sys.argv[1:])
