"""
Migración para la Ronda 47 (2026-08-23) — CV automático: plantillas/fuentes
pasan de un registro fijo en código a la base de datos (con panel de
administración propio, ver app/routers/admin.py), y un alumno puede tener
más de un CV generado en paralelo (ver claude/roadmap-pendientes.md en el
proyecto de Cowork para el detalle completo de la ronda).

NOTA DE NUMERACIÓN: esta es la Ronda 47 del proyecto (la última documentada
en claude/roadmap-pendientes.md era la 45). Al armar esta migración se
encontró ya en el repo un `migrar_ronda46.py` de otra sesión de Cowork (chat:
mensaje predeterminado por oferta, adjuntos, bloqueo, borrado) que no está
documentada en este proyecto — mismo tipo de bache de continuidad que ya
pasó antes con la Fase B3 del CV y el botón de "Pausar oferta" (ver rondas
43/45). Este script NO toca nada de esa migración — son completamente
independientes, cada una agrega columnas/tablas propias.

Qué hace:
1. Crea 2 tablas nuevas: `plantillas_cv` y `fuentes_cv` (ver
   app/models/cv_biblioteca.py) — igual que con cualquier tabla nueva,
   alcanzaría con `python init_db.py` (create_all), pero acá además hace
   falta SEMBRAR las 3 plantillas y 10 fuentes que hasta esta ronda estaban
   hardcodeadas en app/services/cv_render.py (PLANTILLAS_CV/FUENTES_CV) —
   create_all() no siembra filas, por eso hace falta este script.
2. Agrega a `cv_generado`:
   - `nombre` (VARCHAR(100) NOT NULL DEFAULT 'Mi CV') — todos los CVs ya
     generados quedan con el nombre "Mi CV" (mismo comportamiento visual
     que tenían antes, donde no había ningún nombre que mostrar).
   - `actualizado_en` (TIMESTAMPTZ NOT NULL) — se backfillea con
     `fecha_creacion` para las filas existentes (aproximación razonable:
     no se guardó nunca cuándo fue la última edición real de un CV
     generado antes de esta ronda). De acá en adelante, cada operación que
     toca un CV (layout/contenido/retoque/restaurar versión) actualiza
     este campo — es lo que determina cuál es "el CV editado más
     recientemente" cuando el alumno entra a "Mi CV" sin elegir uno
     puntual (ver `_cv_mas_reciente_o_nuevo` en cv_generador.py).
   - Se QUITA el `UNIQUE` de `alumno_id` (antes `CVGenerado` era 1 a 1 con
     `Alumno` — ahora un alumno puede tener varios CVs guardados en
     paralelo). Nota: SQLAlchemy ya no declara ese `unique=True` en el
     modelo (ver app/models/cv_generado.py) — este script se encarga de
     sacar la constraint real de la base, que si no seguiría bloqueando
     un segundo CV para el mismo alumno aunque el código ya no la espere.

No destructivo: no borra ni modifica el contenido de ningún CV, sección o
versión ya generada. No hace falta `reset_db.py`.

Uso:
    python migrar_ronda47.py
"""
from sqlalchemy import text
from app.database import engine, Base
import app.models  # noqa: F401 — registra todos los modelos (incl. PlantillaCV/FuenteCV) en Base.metadata


# --- Seed: las 3 plantillas y 10 fuentes que hasta esta ronda vivían
# hardcodeadas en app/services/cv_render.py (PLANTILLAS_CV/FUENTES_CV) —
# contenido copiado tal cual, sin ningún cambio visual, para que el CV de
# cualquier alumno que ya tenía uno generado se siga viendo exactamente
# igual después de correr esta migración.

FUENTES_SEED = [
    {"clave": "inter",        "nombre": "Inter (sans, moderna)",       "css_stack": "'Inter', sans-serif",         "google_fonts": "Inter:wght@400;600;700"},
    {"clave": "poppins",      "nombre": "Poppins (sans, geométrica)",   "css_stack": "'Poppins', sans-serif",       "google_fonts": "Poppins:wght@400;600;700"},
    {"clave": "roboto",       "nombre": "Roboto (sans, neutra)",        "css_stack": "'Roboto', sans-serif",        "google_fonts": "Roboto:wght@400;500;700"},
    {"clave": "montserrat",   "nombre": "Montserrat (sans, elegante)",  "css_stack": "'Montserrat', sans-serif",    "google_fonts": "Montserrat:wght@400;600;700"},
    {"clave": "nunito_sans",  "nombre": "Nunito Sans (sans, redondeada)", "css_stack": "'Nunito Sans', sans-serif", "google_fonts": "Nunito+Sans:wght@400;600;700"},
    {"clave": "source_sans",  "nombre": "Source Sans (sans, clásica)",  "css_stack": "'Source Sans 3', sans-serif", "google_fonts": "Source+Sans+3:wght@400;600;700"},
    {"clave": "lora",         "nombre": "Lora (serif, moderna)",        "css_stack": "'Lora', serif",               "google_fonts": "Lora:wght@400;600;700"},
    {"clave": "merriweather", "nombre": "Merriweather (serif, editorial)", "css_stack": "'Merriweather', serif",    "google_fonts": "Merriweather:wght@400;700"},
    {"clave": "pt_serif",     "nombre": "PT Serif (serif, tradicional)", "css_stack": "'PT Serif', serif",          "google_fonts": "PT+Serif:wght@400;700"},
    {"clave": "playfair",     "nombre": "Playfair Display (serif, elegante)", "css_stack": "'Playfair Display', serif", "google_fonts": "Playfair+Display:wght@600;700"},
]

_FUENTES_LINK = (
    '<link rel="preconnect" href="https://fonts.googleapis.com">'
    '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
    '<link href="https://fonts.googleapis.com/css2?@@GOOGLE_FONTS_PARAM@@&display=swap" rel="stylesheet">'
)

_TEMPLATE_MINIMALISTA = _FUENTES_LINK + """
<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><style>
:root{--ink:#1c2230;--muted:#5b6472;--accent:@@ACCENT@@;--accent-soft:color-mix(in srgb, @@ACCENT@@ 12%, white);--font-stack:@@FONT_STACK@@;}
*{box-sizing:border-box;} body{margin:0;font-family:var(--font-stack);color:var(--ink);-webkit-font-smoothing:antialiased;}
.page{width:794px;min-height:1123px;padding:64px 68px;background:#fff;}
.header{display:flex;align-items:center;gap:28px;padding-bottom:28px;border-bottom:2px solid var(--ink);}
.cv-foto{width:104px;height:104px;border-radius:50%;background:linear-gradient(135deg,#d9e4e0,#b9cdc4);display:flex;align-items:center;justify-content:center;color:var(--accent);font-weight:700;font-size:32px;flex:0 0 auto;overflow:hidden;}
.cv-foto-img{width:100%;height:100%;object-fit:cover;}
h1{margin:0 0 6px 0;font-size:34px;font-weight:700;}
.titulo{margin:0 0 12px 0;font-size:16px;color:var(--accent);font-weight:600;}
.contacto{display:flex;flex-wrap:wrap;gap:8px 20px;font-size:13px;color:var(--muted);}
.cv-contacto-item{}
.body{margin-top:34px;} section{margin-bottom:30px;}
h2{font-size:13px;text-transform:uppercase;letter-spacing:1.6px;color:var(--accent);margin:0 0 14px 0;font-weight:700;}
.cv-parrafo{margin:0;font-size:14.5px;line-height:1.75;color:#333c48;}
.cv-lista{margin:0;padding-left:20px;font-size:14px;line-height:1.8;color:#333c48;}
.cv-edu-item{font-size:14.5px;line-height:1.75;color:#333c48;margin-bottom:9px;}
.cv-idioma-item{font-size:14px;color:#333c48;margin-bottom:7px;}
.cv-entrada{margin-bottom:16px;} .cv-entrada:last-child{margin-bottom:0;}
.cv-entrada-header{font-size:14.5px;font-weight:700;color:#232b38;margin-bottom:5px;}
.cv-entrada-bullets{margin-top:4px;}
</style></head><body><div class="page">
<div class="header"><div class="cv-foto">@@FOTO_HTML@@</div>
<div><h1>@@NOMBRE_COMPLETO@@</h1><div class="titulo">@@TITULO@@</div><div class="contacto">@@CONTACTO@@</div></div></div>
<div class="body">@@CUERPO@@</div>
</div></body></html>
"""

_TEMPLATE_SIDEBAR = _FUENTES_LINK + """
<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><style>
:root{--side-bg:@@FONDO@@;--ink:#1c2230;--muted:#5b6472;--accent:@@ACCENT@@;--font-stack:@@FONT_STACK@@;}
*{box-sizing:border-box;} body{margin:0;font-family:var(--font-stack);color:var(--ink);-webkit-font-smoothing:antialiased;}
.page{width:794px;min-height:1123px;display:grid;grid-template-columns:300px 1fr;background:#fff;}
.sidebar{background:var(--side-bg);color:#e7edf2;padding:52px 32px;}
.cv-foto{width:116px;height:116px;border-radius:50%;background:var(--accent);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:36px;margin:0 auto 24px auto;border:3px solid rgba(255,255,255,.25);overflow:hidden;}
.cv-foto-img{width:100%;height:100%;object-fit:cover;}
.side-name{text-align:center;font-size:22px;font-weight:700;margin-bottom:6px;line-height:1.3;}
.side-titulo{text-align:center;font-size:12.5px;color:var(--accent);font-weight:600;margin-bottom:28px;line-height:1.5;}
.side-block{margin-bottom:30px;} .side-h{font-size:11.5px;text-transform:uppercase;letter-spacing:1.3px;color:var(--accent);font-weight:700;margin-bottom:12px;border-bottom:1px solid rgba(255,255,255,.15);padding-bottom:8px;}
.sidebar .cv-contacto-item{font-size:12.5px;color:#9fb0bd;margin-bottom:9px;word-break:break-word;line-height:1.5;}
.sidebar .cv-lista{margin:0;padding-left:18px;font-size:11.5px;line-height:1.7;color:#e7edf2;}
.sidebar .cv-idioma-item{font-size:13px;color:#e7edf2;margin-bottom:8px;}
.sidebar .cv-edu-item{font-size:14px;line-height:1.75;color:#e7edf2;margin-bottom:9px;}
.sidebar .cv-parrafo{margin:0;font-size:13px;line-height:1.7;color:#e7edf2;}
.sidebar .cv-entrada-header{font-size:13px;font-weight:700;color:#fff;margin-bottom:4px;}
.sidebar .cv-entrada{margin-bottom:14px;} .sidebar .cv-entrada:last-child{margin-bottom:0;}
.main{padding:52px 48px;} section{margin-bottom:32px;}
h2{font-size:14px;text-transform:uppercase;letter-spacing:1.2px;color:var(--side-bg);margin:0 0 16px 0;font-weight:700;}
.main .cv-parrafo{margin:0;font-size:14.5px;line-height:1.8;color:#333c48;}
.main .cv-lista{margin:0;padding-left:20px;font-size:14px;line-height:1.8;color:#333c48;}
.main .cv-edu-item{font-size:14px;line-height:1.75;color:#333c48;margin-bottom:9px;}
.main .cv-idioma-item{font-size:14px;color:#333c48;margin-bottom:7px;}
.main .cv-entrada{margin-bottom:16px;} .main .cv-entrada:last-child{margin-bottom:0;}
.main .cv-entrada-header{font-size:14.5px;font-weight:700;color:#232b38;margin-bottom:5px;}
</style></head><body><div class="page">
<aside class="sidebar"><div class="cv-foto">@@FOTO_HTML@@</div>
<div class="side-name">@@NOMBRE_COMPLETO@@</div><div class="side-titulo">@@TITULO@@</div>
<div class="side-block"><div class="side-h">Contacto</div>@@CONTACTO@@</div>
@@COLUMNA_IZQUIERDA@@
</aside>
<main class="main">@@COLUMNA_DERECHA@@</main>
</div></body></html>
"""

_TEMPLATE_CORPORATIVO = _FUENTES_LINK + """
<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><style>
:root{--ink:#1a1f2b;--muted:#5f6773;--accent:@@ACCENT@@;--accent-soft:color-mix(in srgb, @@ACCENT@@ 10%, white);--line:#dcdfe4;--fondo-oscuro:@@FONDO@@;--font-stack:@@FONT_STACK@@;}
*{box-sizing:border-box;} body{margin:0;font-family:var(--font-stack);color:var(--ink);-webkit-font-smoothing:antialiased;}
.page{width:794px;min-height:1123px;background:#fff;}
.band{background:var(--fondo-oscuro);color:#fff;padding:46px 60px;display:flex;align-items:center;gap:26px;}
.cv-foto{width:92px;height:92px;border-radius:6px;background:var(--accent);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:29px;flex:0 0 auto;overflow:hidden;}
.cv-foto-img{width:100%;height:100%;object-fit:cover;}
.band h1{margin:0 0 8px 0;font-size:30px;font-weight:700;}
.band .titulo{margin:0;font-size:14.5px;color:#cfd3da;}
.contact-band{background:var(--accent-soft);padding:14px 60px;display:flex;flex-wrap:wrap;gap:8px 26px;font-size:12.5px;color:var(--accent);font-weight:600;}
.cv-contacto-item{}
.cbody{padding:42px 60px 58px 60px;display:grid;grid-template-columns:220px 1fr;gap:42px;}
.col-left{border-right:1px solid var(--line);padding-right:30px;}
h2{font-size:11.5px;text-transform:uppercase;letter-spacing:1.6px;color:var(--accent);font-weight:700;margin:0 0 15px 0;padding-bottom:8px;border-bottom:2px solid var(--accent);}
.side-block{margin-bottom:28px;}
.cv-idioma-item{font-size:12.5px;color:#333c48;margin-bottom:8px;}
.cv-edu-item{font-size:12.5px;color:#333c48;margin-bottom:10px;}
section{margin-bottom:30px;} .cv-parrafo{margin:0;font-size:14.5px;line-height:1.8;color:#333c48;}
.cv-lista{margin:0;padding-left:20px;font-size:14px;line-height:1.8;color:#333c48;}
.col-left .cv-lista{font-size:12.5px;}
.cv-entrada{margin-bottom:16px;} .cv-entrada:last-child{margin-bottom:0;}
.cv-entrada-header{font-size:14.5px;font-weight:700;color:#1a1f2b;margin-bottom:5px;}
.col-left .cv-entrada-header{font-size:12.5px;}
</style></head><body><div class="page">
<div class="band"><div class="cv-foto">@@FOTO_HTML@@</div><div><h1>@@NOMBRE_COMPLETO@@</h1><p class="titulo">@@TITULO@@</p></div></div>
<div class="contact-band">@@CONTACTO@@</div>
<div class="cbody">
<div class="col-left">@@COLUMNA_IZQUIERDA@@</div>
<div class="col-right">@@COLUMNA_DERECHA@@</div>
</div></div></body></html>
"""

PLANTILLAS_SEED = [
    {
        "clave": "minimalista", "orden": 0, "nombre": "Minimalista",
        "descripcion": "Una columna, mucho blanco, un solo color de acento. El estilo más neutro de los tres.",
        "color_default": "#2f6f5e", "fuente_default": "inter", "fondo_default": None,
        "columnas": False, "columna_oscura": None, "html": _TEMPLATE_MINIMALISTA,
    },
    {
        "clave": "sidebar", "orden": 1, "nombre": "Sidebar moderno",
        "descripcion": "Barra lateral oscura con foto/contacto + el resto de los bloques que elija el alumno + columna principal blanca. El más visual.",
        "color_default": "#1f6fb2", "fuente_default": "inter", "fondo_default": "#1f2f3d",
        "columnas": True, "columna_oscura": "izquierda", "html": _TEMPLATE_SIDEBAR,
    },
    {
        "clave": "corporativo", "orden": 2, "nombre": "Corporativo / clásico",
        "descripcion": "Header en banda oscura, tipografía serif, dos columnas tradicionales. El más formal de los tres.",
        "color_default": "#8a1f2b", "fuente_default": "pt_serif", "fondo_default": "#1a1f2b",
        "columnas": True, "columna_oscura": None, "html": _TEMPLATE_CORPORATIVO,
    },
]


def migrar():
    print("\n🔧 Rookee.ar — Migración Ronda 47 (CV: plantillas/fuentes en la base + múltiples CVs por alumno)")
    print("=" * 70)
    try:
        from app.models.cv_biblioteca import PlantillaCV, FuenteCV
        from sqlalchemy.orm import Session

        print("   ➕ Creando tablas nuevas si no existen (plantillas_cv, fuentes_cv)...")
        Base.metadata.create_all(bind=engine, tables=[PlantillaCV.__table__, FuenteCV.__table__], checkfirst=True)

        with Session(engine) as db:
            print("   🌱 Sembrando fuentes curadas (si no existen ya, por clave)...")
            for f in FUENTES_SEED:
                if not db.query(FuenteCV).filter(FuenteCV.clave == f["clave"]).first():
                    db.add(FuenteCV(**f, activa=True))
            db.commit()

            print("   🌱 Sembrando plantillas originales (si no existen ya, por clave)...")
            for p in PLANTILLAS_SEED:
                if not db.query(PlantillaCV).filter(PlantillaCV.clave == p["clave"]).first():
                    db.add(PlantillaCV(**p, activa=True))
            db.commit()

        with engine.begin() as conn:
            print("   ➕ cv_generado.nombre (VARCHAR(100) NOT NULL DEFAULT 'Mi CV')...")
            conn.execute(text("ALTER TABLE cv_generado ADD COLUMN IF NOT EXISTS nombre VARCHAR(100) NOT NULL DEFAULT 'Mi CV'"))

            print("   ➕ cv_generado.actualizado_en (TIMESTAMPTZ, backfill = fecha_creacion)...")
            conn.execute(text("ALTER TABLE cv_generado ADD COLUMN IF NOT EXISTS actualizado_en TIMESTAMPTZ"))
            conn.execute(text("UPDATE cv_generado SET actualizado_en = fecha_creacion WHERE actualizado_en IS NULL"))
            conn.execute(text("ALTER TABLE cv_generado ALTER COLUMN actualizado_en SET NOT NULL"))
            conn.execute(text("ALTER TABLE cv_generado ALTER COLUMN actualizado_en SET DEFAULT now()"))

            print("   ➖ Sacando el UNIQUE de cv_generado.alumno_id (ahora un alumno puede tener varios CVs)...")
            # El nombre real de la constraint puede variar según cómo Postgres la
            # haya bautizado al crear la tabla (típicamente
            # "cv_generado_alumno_id_key") — se busca dinámicamente en vez de
            # asumir el nombre, para que el script no falle si en algún momento
            # se creó con otro nombre.
            fila = conn.execute(text(
                "SELECT conname FROM pg_constraint "
                "WHERE conrelid = 'cv_generado'::regclass AND contype = 'u' "
                "AND array_length(conkey, 1) = 1 "
                "AND conkey[1] = (SELECT attnum FROM pg_attribute WHERE attrelid = 'cv_generado'::regclass AND attname = 'alumno_id')"
            )).fetchone()
            if fila:
                nombre_constraint = fila[0]
                print(f"      (constraint encontrada: {nombre_constraint})")
                conn.execute(text(f'ALTER TABLE cv_generado DROP CONSTRAINT "{nombre_constraint}"'))
            else:
                print("      (no se encontró ninguna — probablemente ya se sacó en una corrida anterior de este script)")

            # La unicidad también puede haber quedado como ÍNDICE único y no
            # como constraint (es lo que crea SQLAlchemy con
            # `unique=True, index=True`: "ix_cv_generado_alumno_id") — la
            # búsqueda de arriba no lo ve. Se reemplaza por uno común, que es
            # lo que declara hoy el modelo (`index=True`).
            filas_idx = conn.execute(text(
                "SELECT i.relname FROM pg_index x "
                "JOIN pg_class i ON i.oid = x.indexrelid "
                "WHERE x.indrelid = 'cv_generado'::regclass AND x.indisunique AND NOT x.indisprimary "
                "AND x.indnatts = 1 "
                "AND x.indkey[0] = (SELECT attnum FROM pg_attribute WHERE attrelid = 'cv_generado'::regclass AND attname = 'alumno_id')"
            )).fetchall()
            for (nombre_indice,) in filas_idx:
                print(f"      (índice único encontrado: {nombre_indice} — se reemplaza por uno no único)")
                conn.execute(text(f'DROP INDEX IF EXISTS "{nombre_indice}"'))
            conn.execute(text("CREATE INDEX IF NOT EXISTS ix_cv_generado_alumno_id ON cv_generado (alumno_id)"))

        print("\n✅ Migración completa. No se borró ni modificó ningún CV/sección/versión existente.")
        print("   Los CVs ya generados quedan con nombre 'Mi CV' y con `actualizado_en` = su fecha de creación.")
        print("   Las 3 plantillas y 10 fuentes originales quedan sembradas en la base, con el mismo aspecto de siempre.")
        print("\n   Recordatorio: seteá ADMIN_PANEL_TOKEN en el .env (ya debería estar, generado por Claude en esta")
        print("   misma ronda) y reiniciá el backend para poder entrar a /admin/panel.")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("⚠️  Revisá que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")
        print("   Este script es seguro de correr de nuevo — no duplica plantillas/fuentes ya sembradas")
        print("   (busca por clave antes de insertar) y los ALTER TABLE usan IF NOT EXISTS.")


if __name__ == "__main__":
    migrar()
