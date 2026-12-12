"""
Datos de ejemplo para mostrar rookee antes del lanzamiento (2026-11-05).

Carga, directo en la base (sin pasar por la API, así no lo frenan el MFA ni
los límites de pedidos):
  - 18 empresas inventadas, verificadas y con búsquedas pagas, con ~40 ofertas
    (pasantías, part-time y full-time) que cubren todas las carreras de
    frontend/src/data/carreras.js, varias remotas y otras en Córdoba, Santa
    Fe, Mendoza y Tucumán — así a cualquiera que se registre en la versión de
    prueba le aparece algo (segunda tanda agregada el mismo día);
  - ~350 rookees (estudiantes y jóvenes profesionales) de todas esas
    carreras y de varias provincias, con perfil completo;
  - una facultad aprobada (ingenierías de la UBA);
  - "Me interesa" / "No me interesa" con sus encuestas, y algunas
    preselecciones, para que las estadísticas tengan datos;
  - la matcheabilidad con IA de cada rookee con cada oferta a la que aplica
    (se puede saltear con --sin-ia).

Todas las cuentas usan emails @demo.rookee.ar y la misma contraseña, que se
pide por consola (no queda en el repo). Las cuentas para mostrar:
  - rookee:   rookee@demo.rookee.ar
  - empresa:  empresa@demo.rookee.ar
  - facultad: facultad@demo.rookee.ar
Empresa y facultad exigen MFA: para que la demo se pueda compartir, sumar
esos dos emails a MFA_EMAILS_EXENTOS en las variables de Railway.

Uso (en Railway: PasantIA → Console):
    python cargar_demo.py            # carga lo que falte (no duplica nada)
    python cargar_demo.py --sin-ia   # sin calcular la matcheabilidad
    python cargar_demo.py --borrar   # borra todo lo de @demo.rookee.ar
"""
import argparse
import getpass
import random
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

import app.models  # noqa: F401 — registra los modelos
from app.database import Base, SessionLocal, engine
from app.models.alumnos import (
    Alumno, AlumnoFranjaHoraria, AlumnoModalidad, ExperienciaLaboral, HabilidadAlumno, IdiomaAlumno,
)
from app.models.carpetas import ShortlistOferta
from app.models.empresas import Empresa, OfertaCarrera, OfertaPasantia
from app.models.enums import (
    EstadoEmpresa, EstadoInteraccion, EstadoOferta, EstadoVerificacionEmpresa, EstadoVerificacionEstudiante,
    FranjaHoraria, FranjaHorariaOferta, JerarquiaExperiencia, Modalidad, ModalidadOferta, NivelIdioma,
)
from app.models.facultades import Facultad, FacultadCarrera
from app.models.interacciones import InteraccionMatch
from app.security import hashear_password

DOMINIO = "demo.rookee.ar"
AHORA = datetime.now(timezone.utc)
rnd = random.Random(2026)

# --- Carreras por grupo (texto EXACTO de frontend/src/data/carreras.js) -----
CARRERAS = {
    "sistemas": ["Ingeniería en Sistemas", "Ingeniería en Informática", "Licenciatura en Ciencias de la Computación",
                 "Licenciatura en Ciencia de Datos"],
    "industrial": ["Ingeniería Industrial", "Ingeniería Química", "Ingeniería Mecánica"],
    "negocios": ["Administración de Empresas", "Contador Público", "Licenciatura en Economía", "Finanzas"],
    "marketing": ["Marketing", "Comercialización", "Ciencias de la Comunicación"],
    "rrhh": ["Recursos Humanos", "Relaciones del Trabajo", "Psicología"],
    "civil": ["Ingeniería Civil", "Arquitectura"],
}
# Segunda tanda (2026-11-05): el resto de las carreras de la lista, para que a
# cualquiera que se registre en la versión de prueba le aparezcan ofertas. Van
# aparte porque los primeros 200 rookees se reparten solo entre los grupos de
# arriba (así una base que ya tenía la primera tanda no cambia).
CARRERAS_EXTRA = {
    "salud": ["Medicina", "Licenciatura en Enfermería", "Odontología", "Kinesiología y Fisioterapia", "Nutrición",
              "Obstetricia", "Fonoaudiología", "Psicología"],
    "bio": ["Farmacia", "Bioquímica", "Biotecnología", "Ingeniería Química"],
    "legales": ["Abogacía", "Relaciones Internacionales", "Ciencia Política", "Criminología", "Ciencias Forenses"],
    "social": ["Sociología", "Trabajo Social", "Ciencia Política", "Ciencias de la Educación", "Pedagogía", "Psicología"],
    "letras": ["Periodismo", "Letras", "Literatura", "Historia", "Filosofía", "Traductorado Público",
               "Traductorado de Inglés", "Ciencias de la Comunicación"],
    "diseno": ["Diseño", "Diseño Gráfico", "Diseño de Imagen y Sonido", "Cine", "Diseño UX/UI y Experiencia de Usuario",
               "Diseño Industrial", "Diseño de Indumentaria y Textil"],
    "software": ["Tecnicatura en Ciberseguridad", "Licenciatura en Ciberseguridad", "Analista de Sistemas",
                 "Desarrollo de Software", "Programación"],
    "agro": ["Ingeniería Agronómica", "Agronomía", "Veterinaria", "Biotecnología"],
    "energia": ["Ingeniería en Petróleo", "Ingeniería en Energía", "Ingeniería Electrónica", "Ingeniería Mecánica"],
    "comex": ["Comercio Internacional", "Logística", "Actuario", "Relaciones Internacionales"],
}
CARRERAS_TODAS = {**CARRERAS, **CARRERAS_EXTRA}
UNIVERSIDADES = ["UBA", "UBA", "UBA", "UBA", "UBA", "UTN", "Instituto Tecnológico de Buenos Aires (ITBA)",
                 "Universidad Torcuato Di Tella (UTDT)", "Universidad de San Andrés (UdeSA)", "UADE", "UCA",
                 "Universidad Austral", "Universidad Nacional de La Plata (UNLP)"]
HABILIDADES = {
    "sistemas": ["Python", "SQL", "JavaScript", "React", "Git", "Power BI", "Java", "Docker", "Análisis de datos"],
    "industrial": ["Excel avanzado", "Power BI", "Gestión de proyectos", "AutoCAD", "Lean Manufacturing", "SAP",
                   "Mejora continua", "Planificación de la producción"],
    "negocios": ["Excel avanzado", "Análisis financiero", "Contabilidad", "SAP", "Power BI", "Modelos de valuación",
                 "Presupuestos"],
    "marketing": ["Redes sociales", "Google Analytics", "Canva", "Redacción", "Meta Ads", "Investigación de mercado",
                  "SEO"],
    "rrhh": ["Selección de personal", "Entrevistas", "Excel", "Comunicación interna", "Liquidación de sueldos",
             "Capacitación"],
    "civil": ["AutoCAD", "Revit", "Cómputo y presupuesto", "MS Project", "SketchUp", "Dirección de obra"],
    "salud": ["Atención de pacientes", "Historia clínica electrónica", "Bioseguridad", "Trabajo en equipo",
              "Educación para la salud", "Excel"],
    "bio": ["Buenas prácticas de laboratorio", "HPLC", "Control de calidad", "Normas GMP", "Microbiología", "Excel"],
    "legales": ["Redacción de contratos", "Investigación jurídica", "Derecho societario", "Lex Doctor",
                "Análisis normativo", "Inglés jurídico"],
    "social": ["Trabajo comunitario", "Investigación cualitativa", "Diseño de proyectos", "Entrevistas",
               "Facilitación de talleres", "Excel"],
    "letras": ["Redacción", "Corrección de estilo", "Traducción", "Investigación", "Edición de textos", "SEO"],
    "diseno": ["Figma", "Adobe Illustrator", "Photoshop", "Premiere", "After Effects", "Prototipado", "Branding"],
    "software": ["Python", "Linux", "Redes", "Java", "Node.js", "Ciberseguridad", "Git", "SQL"],
    "agro": ["Manejo de cultivos", "Sistemas de información geográfica", "Excel", "Sanidad animal",
             "Agricultura de precisión", "Muestreo de suelos"],
    "energia": ["AutoCAD", "MATLAB", "Mantenimiento", "Electrónica de potencia", "Excel", "Seguridad e higiene"],
    "comex": ["Comercio exterior", "Incoterms", "Excel avanzado", "Logística", "Inglés", "Estadística"],
}
PRESENTACIONES = {
    "sistemas": "Me interesa el desarrollo de software y el trabajo con datos. Disfruto resolver problemas y aprender tecnologías nuevas en equipo.",
    "industrial": "Me gustan los procesos y la mejora continua. Busco aplicar lo que aprendo en la facultad en una operación real.",
    "negocios": "Me interesan las finanzas y la gestión. Soy ordenado, analítico y me gusta trabajar con números.",
    "marketing": "Me apasiona la comunicación y entender a los clientes. Tengo experiencia armando contenido y midiendo resultados.",
    "rrhh": "Me interesa el desarrollo de las personas dentro de las organizaciones. Tengo buena escucha y facilidad para comunicar.",
    "civil": "Me interesa el diseño y la ejecución de obras. Busco sumar experiencia en obra y en oficina técnica.",
    "salud": "Me interesa el cuidado de las personas y la gestión de la salud. Soy responsable y trabajo bien en equipo.",
    "bio": "Me gusta el trabajo de laboratorio y la investigación. Soy prolijo y atento a los detalles.",
    "legales": "Me interesa el derecho aplicado a las organizaciones. Disfruto investigar, redactar y argumentar.",
    "social": "Me interesa el impacto social y la educación. Tengo experiencia en proyectos comunitarios.",
    "letras": "Me apasiona escribir y contar historias. Tengo experiencia en redacción, corrección y traducción.",
    "diseno": "Me apasiona el diseño y la comunicación visual. Tengo un portfolio con proyectos propios y de la facultad.",
    "software": "Me gusta programar y entender cómo funcionan los sistemas por dentro. Aprendo rápido y en equipo.",
    "agro": "Me interesa la producción agropecuaria y la tecnología aplicada al campo.",
    "energia": "Me interesa la energía y la industria. Busco experiencia en proyectos técnicos reales.",
    "comex": "Me interesa el comercio internacional y la logística. Soy analítico y ordenado.",
}
# Provincia, localidades y universidades de los rookees de la segunda tanda
# (las ofertas presenciales e híbridas solo le aparecen a quien vive en esa
# provincia; las remotas, a todos).
PROVINCIAS_EXTRA = [
    ("Ciudad Autónoma de Buenos Aires", ["Palermo", "Belgrano", "Caballito", "Almagro", "Recoleta"],
     ["UBA", "UBA", "UADE", "UCA", "Universidad Torcuato Di Tella (UTDT)"], 40),
    ("Buenos Aires", ["La Plata", "San Isidro", "Quilmes", "Morón"], ["Universidad Nacional de La Plata (UNLP)", "UBA"], 20),
    ("Córdoba", ["Córdoba Capital", "Villa Carlos Paz", "Río Cuarto"],
     ["Universidad Nacional de Córdoba (UNC)", "Universidad Católica de Córdoba (UCC)"], 15),
    ("Santa Fe", ["Rosario", "Santa Fe Capital"], ["Universidad Nacional de Rosario (UNR)", "Universidad Nacional del Litoral (UNL)"], 12),
    ("Mendoza", ["Mendoza Capital", "Godoy Cruz"], ["Universidad Nacional de Cuyo (UNCUYO)"], 8),
    ("Tucumán", ["San Miguel de Tucumán", "Yerba Buena"], ["Universidad Nacional de Tucumán (UNT)"], 5),
]
ROOKEES_POR_GRUPO_EXTRA = 15
NOMBRES = ["Lucía", "Martina", "Sofía", "Valentina", "Camila", "Julieta", "Agustina", "Florencia", "Micaela", "Paula",
           "Mateo", "Santiago", "Tomás", "Joaquín", "Lucas", "Facundo", "Nicolás", "Juan Cruz", "Franco", "Ignacio",
           "Delfina", "Catalina", "Bautista", "Benjamín", "Malena", "Lautaro", "Abril", "Ramiro", "Milagros", "Bruno"]
APELLIDOS = ["González", "Rodríguez", "Fernández", "López", "Martínez", "Pérez", "Gómez", "Díaz", "Sánchez", "Romero",
             "Álvarez", "Torres", "Ruiz", "Ramírez", "Flores", "Acosta", "Benítez", "Medina", "Herrera", "Suárez",
             "Aguirre", "Giménez", "Molina", "Silva", "Castro", "Rojas", "Ortiz", "Núñez", "Luna", "Ríos"]
LOCALIDADES_CABA = ["Palermo", "Belgrano", "Caballito", "Almagro", "Villa Urquiza", "Recoleta", "Núñez", "Flores"]
LOCALIDADES_BA = ["La Plata", "Vicente López", "San Isidro", "Quilmes", "Lomas de Zamora", "Morón", "Tigre"]

# --- Empresas y ofertas (inventadas) ---------------------------------------
EMPRESAS = [
    dict(clave="empresa", razon="Logística Austral S.A.", industria="Logística / Transporte", tipo="PyME", empleados="201-500",
         descripcion="Operador logístico con centros de distribución en CABA y el conurbano.", ofertas=[
        dict(titulo="Pasantía en Análisis de Datos", area="Sistemas / Tecnología (IT)", grupos=["sistemas", "industrial"],
             tipo="pasantia", modalidad="hibrido", esquema="3x2", remuneracion=650000, duracion=12,
             habilidades="SQL, Python o Power BI, Excel", perfil="Estudiante curioso, que le guste ordenar datos y contar lo que encuentra."),
        dict(titulo="Analista de Planeamiento Jr.", area="Logística y Supply Chain", grupos=["industrial", "negocios"],
             tipo="full_time", dirigida="ambos", modalidad="presencial", horas=8, remuneracion=1250000,
             habilidades="Excel avanzado, planificación, SAP", perfil="Estudiante avanzado o joven profesional con interés en cadena de suministro."),
    ]),
    dict(clave="nube", razon="Nube Software S.R.L.", industria="Tecnología / Software", tipo="Startup", empleados="51-200",
         descripcion="Desarrollamos software de gestión para comercios en toda Latinoamérica.", ofertas=[
        dict(titulo="Desarrollador/a Frontend Trainee", area="Sistemas / Tecnología (IT)", grupos=["sistemas"],
             tipo="part_time", dirigida="ambos", modalidad="remoto", horas=4, remuneracion=700000,
             habilidades="JavaScript, React, Git", perfil="Alguien que ya haya hecho proyectos propios con React."),
        dict(titulo="Pasantía en Soporte de Producto", area="Atención al Cliente", grupos=["sistemas", "negocios"],
             tipo="pasantia", modalidad="hibrido", esquema="2x3", remuneracion=600000, duracion=6,
             habilidades="Comunicación, SQL básico", perfil="Buena comunicación escrita y ganas de entender el producto."),
    ]),
    dict(clave="andina", razon="Andina Alimentos S.A.", industria="Alimentos y bebidas", tipo="Multinacional", empleados="Más de 1000",
         descripcion="Elaboramos alimentos y bebidas con plantas en Buenos Aires, Córdoba y Mendoza.", ofertas=[
        dict(titulo="Pasantía en Calidad de Planta", area="Calidad", grupos=["industrial"],
             tipo="pasantia", modalidad="presencial", remuneracion=680000, duracion=12, localidad="Pilar", provincia="Buenos Aires",
             habilidades="Normas ISO, Excel, mejora continua", perfil="Estudiante de ingeniería con interés en procesos productivos."),
        dict(titulo="Trainee de Marketing", area="Marketing", grupos=["marketing", "negocios"],
             tipo="full_time", dirigida="graduados", modalidad="hibrido", esquema="3x2", horas=8, remuneracion=1150000,
             habilidades="Investigación de mercado, Excel, Meta Ads", perfil="Joven profesional creativo con mirada analítica."),
    ]),
    dict(clave="faro", razon="Consultora Faro S.A.", industria="Servicios profesionales", tipo="PyME", empleados="51-200",
         descripcion="Consultoría en estrategia, finanzas corporativas y transformación de procesos.", ofertas=[
        dict(titulo="Pasantía en Finanzas Corporativas", area="Administración y Finanzas", grupos=["negocios"],
             tipo="pasantia", modalidad="hibrido", esquema="4x1", remuneracion=720000, duracion=12,
             habilidades="Excel avanzado, modelos de valuación", perfil="Estudiante de los últimos años con buen promedio."),
        dict(titulo="Analista de Procesos Part-time", area="Operaciones", grupos=["industrial", "sistemas"],
             tipo="part_time", dirigida="ambos", modalidad="hibrido", esquema="2x3", horas=6, remuneracion=800000,
             habilidades="Diagramación de procesos, Power BI", perfil="Alguien ordenado que disfrute documentar y mejorar procesos."),
    ]),
    dict(clave="ribera", razon="Grupo Ribera Retail S.A.", industria="Retail / Comercio", tipo="Multinacional", empleados="Más de 1000",
         descripcion="Cadena de tiendas de indumentaria y hogar con más de 80 locales.", ofertas=[
        dict(titulo="Pasantía en Recursos Humanos", area="Recursos Humanos", grupos=["rrhh", "negocios"],
             tipo="pasantia", modalidad="presencial", remuneracion=600000, duracion=6,
             habilidades="Entrevistas, Excel, comunicación", perfil="Estudiante con interés en selección y experiencia del empleado."),
        dict(titulo="Asistente Comercial Part-time", area="Comercial / Ventas", grupos=["marketing", "negocios"],
             tipo="part_time", dirigida="estudiantes", modalidad="presencial", horas=5, remuneracion=550000,
             habilidades="Atención al cliente, Excel", perfil="Persona proactiva, con facilidad para el trato con clientes."),
    ]),
    dict(clave="pampeana", razon="Energía Pampeana S.A.", industria="Energía", tipo="Multinacional", empleados="501-1000",
         descripcion="Generación y distribución de energía, con foco en renovables.", ofertas=[
        dict(titulo="Pasantía en Ingeniería de Proyectos", area="Investigación y Desarrollo (I+D)", grupos=["industrial", "civil"],
             tipo="pasantia", modalidad="hibrido", esquema="3x2", remuneracion=750000, duracion=12,
             habilidades="AutoCAD, MS Project, Excel", perfil="Estudiante de ingeniería interesado en energías renovables."),
        dict(titulo="Ingeniero/a Junior de Mantenimiento", area="Operaciones", grupos=["industrial"],
             tipo="full_time", dirigida="graduados", modalidad="presencial", horas=9, remuneracion=1400000,
             localidad="Bahía Blanca", provincia="Buenos Aires",
             habilidades="Mantenimiento preventivo, SAP PM", perfil="Joven profesional dispuesto a trabajar en planta."),
    ]),
    dict(clave="norte", razon="Estudio Norte S.R.L.", industria="Construcción", tipo="PyME", empleados="11-50",
         descripcion="Estudio de arquitectura e ingeniería con obras residenciales y corporativas.", ofertas=[
        dict(titulo="Pasantía en Oficina Técnica", area="Producción", grupos=["civil"],
             tipo="pasantia", modalidad="presencial", remuneracion=580000, duracion=12,
             habilidades="AutoCAD, Revit, cómputo y presupuesto", perfil="Estudiante con ganas de aprender en obra y en oficina."),
        dict(titulo="Diseñador/a de Contenidos Part-time", area="Diseño", grupos=["marketing"],
             tipo="part_time", dirigida="ambos", modalidad="remoto", horas=4, remuneracion=500000,
             habilidades="Canva, redes sociales, redacción", perfil="Alguien creativo que entienda de comunicación visual."),
    ]),
    dict(clave="plata", razon="Banco Ribereño S.A.", industria="Finanzas / Banca", tipo="Multinacional", empleados="Más de 1000",
         descripcion="Banco con presencia federal y foco en la banca digital.", ofertas=[
        dict(titulo="Trainee de Finanzas", area="Administración y Finanzas", grupos=["negocios"],
             tipo="full_time", dirigida="graduados", modalidad="hibrido", esquema="3x2", horas=8, remuneracion=1350000,
             habilidades="Excel avanzado, análisis financiero", perfil="Joven profesional con interés en banca y mercados."),
        dict(titulo="Pasantía en Ciencia de Datos", area="Sistemas / Tecnología (IT)", grupos=["sistemas", "negocios"],
             tipo="pasantia", modalidad="hibrido", esquema="2x3", remuneracion=780000, duracion=12,
             habilidades="Python, SQL, estadística", perfil="Estudiante con base sólida de estadística y programación."),
    ]),
]

# Segunda tanda (2026-11-05): una o más ofertas para cada carrera de la lista,
# con varias remotas (le aparecen a cualquier provincia) y otras en Córdoba,
# Santa Fe, Mendoza y Tucumán. `franja` es opcional (por defecto, flexible).
EMPRESAS_EXTRA = [
    dict(clave="alvear", razon="Alvear & Asociados Abogados S.R.L.", industria="Servicios profesionales", tipo="PyME", empleados="51-200",
         descripcion="Estudio jurídico especializado en derecho corporativo, laboral y regulatorio.", ofertas=[
        dict(titulo="Pasantía en Derecho Corporativo", area="Legales", grupos=["legales"],
             tipo="pasantia", modalidad="hibrido", esquema="3x2", remuneracion=620000, duracion=12,
             habilidades="Redacción de contratos, investigación jurídica", perfil="Estudiante de Abogacía con interés en derecho societario."),
        dict(titulo="Asistente Legal Jr.", area="Legales", grupos=["legales"],
             tipo="part_time", dirigida="ambos", modalidad="remoto", horas=6, remuneracion=780000,
             habilidades="Lex Doctor, redacción, análisis normativo", perfil="Estudiante avanzado o abogado/a recién recibido/a."),
    ]),
    dict(clave="lumen", razon="Estudio Lumen Diseño S.R.L.", industria="Medios / Comunicación", tipo="Startup", empleados="11-50",
         descripcion="Estudio de diseño y producción audiovisual para marcas de toda la región.", ofertas=[
        dict(titulo="Pasantía en Diseño Gráfico", area="Diseño", grupos=["diseno"],
             tipo="pasantia", modalidad="hibrido", esquema="2x3", remuneracion=560000, duracion=12,
             habilidades="Illustrator, Photoshop, branding", perfil="Estudiante de diseño con portfolio propio."),
        dict(titulo="Diseñador/a UX/UI Jr.", area="Diseño", grupos=["diseno", "software"],
             tipo="full_time", dirigida="ambos", modalidad="remoto", horas=8, remuneracion=1200000,
             habilidades="Figma, prototipado, investigación con usuarios", perfil="Alguien que haya diseñado al menos una app o sitio de punta a punta."),
        dict(titulo="Editor/a de Video Part-time", area="Diseño", grupos=["diseno", "letras"],
             tipo="part_time", dirigida="ambos", modalidad="remoto", horas=4, remuneracion=520000,
             habilidades="Premiere, After Effects", perfil="Persona creativa con reels o videos propios para mostrar."),
    ]),
    dict(clave="redsalud", razon="Red Salud Integral S.A.", industria="Salud", tipo="Multinacional", empleados="Más de 1000",
         descripcion="Red de clínicas y centros médicos en CABA, Córdoba y Rosario.", ofertas=[
        dict(titulo="Pasantía en Gestión Sanitaria", area="Operaciones", grupos=["salud"],
             tipo="pasantia", modalidad="hibrido", esquema="3x2", remuneracion=600000, duracion=12,
             habilidades="Excel, historia clínica electrónica", perfil="Estudiante de una carrera de salud con interés en la gestión."),
        dict(titulo="Asistente de Investigación Clínica", area="Investigación y Desarrollo (I+D)", grupos=["salud", "bio"],
             tipo="part_time", dirigida="ambos", modalidad="presencial", horas=5, remuneracion=650000, franja="TARDE",
             localidad="Córdoba Capital", provincia="Córdoba",
             habilidades="Buenas prácticas clínicas, Excel", perfil="Alguien prolijo, con interés en la investigación clínica."),
        dict(titulo="Pasantía en Telemedicina y Educación para la Salud", area="Comunicación", grupos=["salud", "bio"],
             tipo="pasantia", modalidad="remoto", remuneracion=560000, duracion=6,
             habilidades="Educación para la salud, redacción", perfil="Estudiante de salud con facilidad para explicar."),
        dict(titulo="Coordinador/a de Atención Remota Jr.", area="Atención al Cliente", grupos=["salud"],
             tipo="part_time", dirigida="ambos", modalidad="remoto", horas=6, remuneracion=820000,
             habilidades="Atención de pacientes, historia clínica electrónica", perfil="Estudiante avanzado o profesional de la salud con buena comunicación."),
        dict(titulo="Profesional de la Salud Jr.", area="Atención al Cliente", grupos=["salud"],
             tipo="full_time", dirigida="graduados", modalidad="presencial", horas=8, remuneracion=1300000,
             localidad="Rosario", provincia="Santa Fe",
             habilidades="Atención de pacientes, trabajo en equipo", perfil="Joven profesional de la salud con vocación de servicio."),
    ]),
    dict(clave="delta", razon="Laboratorios Delta S.A.", industria="Manufactura / Industria", tipo="Multinacional", empleados="501-1000",
         descripcion="Laboratorio farmacéutico con planta en Munro y centro de desarrollo en Rosario.", ofertas=[
        dict(titulo="Pasantía en Control de Calidad", area="Calidad", grupos=["bio"],
             tipo="pasantia", modalidad="presencial", remuneracion=690000, duracion=12, franja="MANANA",
             localidad="Munro", provincia="Buenos Aires",
             habilidades="HPLC, normas GMP", perfil="Estudiante de Farmacia, Bioquímica o Biotecnología."),
        dict(titulo="Asistente de Asuntos Regulatorios", area="Legales", grupos=["bio", "agro", "legales"],
             tipo="part_time", dirigida="ambos", modalidad="remoto", horas=5, remuneracion=640000,
             habilidades="Análisis normativo, redacción técnica", perfil="Alguien prolijo, con interés en la normativa sanitaria y agroalimentaria."),
        dict(titulo="Analista de Laboratorio Jr.", area="Investigación y Desarrollo (I+D)", grupos=["bio"],
             tipo="full_time", dirigida="ambos", modalidad="hibrido", esquema="4x1", horas=8, remuneracion=1250000,
             localidad="Rosario", provincia="Santa Fe",
             habilidades="Microbiología, buenas prácticas de laboratorio", perfil="Estudiante avanzado o joven profesional con experiencia de laboratorio."),
    ]),
    dict(clave="litoral", razon="Campos del Litoral S.A.", industria="Agro", tipo="PyME", empleados="201-500",
         descripcion="Producción agrícola-ganadera y exportación de granos desde el litoral y el NOA.", ofertas=[
        dict(titulo="Pasantía en Producción Agrícola", area="Producción", grupos=["agro"],
             tipo="pasantia", modalidad="presencial", remuneracion=640000, duracion=6,
             localidad="Río Cuarto", provincia="Córdoba",
             habilidades="Manejo de cultivos, muestreo de suelos", perfil="Estudiante de Agronomía con ganas de trabajar en el campo."),
        dict(titulo="Ingeniero/a Agrónomo/a Jr.", area="Producción", grupos=["agro"],
             tipo="full_time", dirigida="ambos", modalidad="hibrido", esquema="3x2", horas=8, remuneracion=1280000,
             localidad="San Miguel de Tucumán", provincia="Tucumán",
             habilidades="Agricultura de precisión, SIG", perfil="Estudiante avanzado o joven profesional con interés en la tecnología agro."),
        dict(titulo="Analista de Comercio Exterior", area="Comercio Exterior", grupos=["comex", "negocios"],
             tipo="part_time", dirigida="ambos", modalidad="remoto", horas=6, remuneracion=760000,
             habilidades="Incoterms, Excel avanzado, inglés", perfil="Alguien ordenado, con interés en la exportación de commodities."),
    ]),
    dict(clave="puente", razon="Diario El Puente S.A.", industria="Medios / Comunicación", tipo="PyME", empleados="51-200",
         descripcion="Medio digital de noticias con redacciones en CABA y Mendoza.", ofertas=[
        dict(titulo="Pasantía en Redacción Periodística", area="Comunicación", grupos=["letras"],
             tipo="pasantia", modalidad="hibrido", esquema="2x3", remuneracion=540000, duracion=6,
             habilidades="Redacción, edición de textos, SEO", perfil="Estudiante que escriba bien y lea mucho."),
        dict(titulo="Traductor/a Part-time", area="Comunicación", grupos=["letras"],
             tipo="part_time", dirigida="ambos", modalidad="remoto", horas=4, remuneracion=500000,
             habilidades="Traducción inglés-español, corrección de estilo", perfil="Estudiante o graduado/a de traductorado o letras."),
        dict(titulo="Productor/a de Contenidos", area="Comunicación", grupos=["letras", "marketing", "diseno"],
             tipo="full_time", dirigida="ambos", modalidad="hibrido", esquema="3x2", horas=8, remuneracion=1050000,
             localidad="Mendoza Capital", provincia="Mendoza",
             habilidades="Redacción, redes sociales, edición de video", perfil="Alguien curioso, que sepa contar historias en distintos formatos."),
    ]),
    dict(clave="aprender", razon="Fundación Aprender", industria="Educación", tipo="Organización sin fines de lucro", empleados="11-50",
         descripcion="Fundación que acompaña trayectorias educativas en barrios populares.", ofertas=[
        dict(titulo="Pasantía en Proyectos Sociales", area="Operaciones", grupos=["social"],
             tipo="pasantia", modalidad="hibrido", esquema="3x2", remuneracion=520000, duracion=12,
             habilidades="Diseño de proyectos, trabajo comunitario", perfil="Estudiante con interés en el impacto social."),
        dict(titulo="Asistente Pedagógico/a", area="Recursos Humanos", grupos=["social", "letras"],
             tipo="part_time", dirigida="ambos", modalidad="remoto", horas=4, remuneracion=480000,
             habilidades="Facilitación de talleres, redacción", perfil="Alguien con experiencia o ganas de enseñar."),
    ]),
    dict(clave="cibersur", razon="CiberSur Seguridad Informática S.A.", industria="Tecnología / Software", tipo="Startup", empleados="51-200",
         descripcion="Ciberseguridad y desarrollo de software para bancos y empresas de servicios.", ofertas=[
        dict(titulo="Pasantía en Ciberseguridad", area="Sistemas / Tecnología (IT)", grupos=["software", "sistemas"],
             tipo="pasantia", modalidad="remoto", remuneracion=720000, duracion=12,
             habilidades="Linux, redes, Python", perfil="Estudiante con interés en seguridad ofensiva o defensiva."),
        dict(titulo="Desarrollador/a Backend Jr.", area="Sistemas / Tecnología (IT)", grupos=["software", "sistemas"],
             tipo="full_time", dirigida="ambos", modalidad="hibrido", esquema="2x3", horas=8, remuneracion=1450000,
             localidad="Córdoba Capital", provincia="Córdoba",
             habilidades="Node.js o Java, SQL, Git", perfil="Alguien que ya haya armado una API propia."),
        dict(titulo="Soporte IT Part-time", area="Sistemas / Tecnología (IT)", grupos=["software", "energia"],
             tipo="part_time", dirigida="ambos", modalidad="presencial", horas=5, remuneracion=520000, franja="TARDE",
             habilidades="Redes, hardware, atención al usuario", perfil="Persona resolutiva con buen trato."),
    ]),
    dict(clave="agora", razon="Ágora Políticas Públicas", industria="Servicios profesionales", tipo="Organización sin fines de lucro", empleados="11-50",
         descripcion="Consultora en políticas públicas, relaciones internacionales y análisis económico.", ofertas=[
        dict(titulo="Pasantía en Análisis de Políticas Públicas", area="Investigación y Desarrollo (I+D)", grupos=["legales", "social"],
             tipo="pasantia", modalidad="remoto", remuneracion=560000, duracion=6,
             habilidades="Investigación, redacción de informes, Excel", perfil="Estudiante con interés en el Estado y la gestión pública."),
        dict(titulo="Analista Jr. de Relaciones Internacionales", area="Comercio Exterior", grupos=["comex", "legales"],
             tipo="full_time", dirigida="ambos", modalidad="hibrido", esquema="3x2", horas=8, remuneracion=1100000,
             habilidades="Inglés avanzado, análisis de coyuntura", perfil="Estudiante avanzado o joven profesional con muy buen inglés."),
    ]),
    dict(clave="petrosur", razon="Petrosur Energía S.A.", industria="Energía", tipo="Multinacional", empleados="Más de 1000",
         descripcion="Producción de petróleo, gas y energía eléctrica en Mendoza y Neuquén.", ofertas=[
        dict(titulo="Pasantía en Ingeniería de Producción", area="Producción", grupos=["energia"],
             tipo="pasantia", modalidad="presencial", remuneracion=820000, duracion=12, franja="MANANA",
             localidad="Mendoza Capital", provincia="Mendoza",
             habilidades="MATLAB, Excel, seguridad e higiene", perfil="Estudiante de ingeniería con interés en la industria energética."),
        dict(titulo="Ingeniero/a Jr. de Energía", area="Operaciones", grupos=["energia", "industrial"],
             tipo="full_time", dirigida="ambos", modalidad="hibrido", esquema="4x1", horas=8, remuneracion=1500000,
             habilidades="AutoCAD, electrónica de potencia", perfil="Estudiante avanzado o joven profesional dispuesto a viajar a yacimiento."),
        dict(titulo="Analista de Logística Part-time", area="Logística y Supply Chain", grupos=["comex", "industrial"],
             tipo="part_time", dirigida="ambos", modalidad="hibrido", esquema="2x3", horas=6, remuneracion=700000,
             habilidades="Excel avanzado, logística", perfil="Alguien ordenado, con interés en cadena de suministro."),
        dict(titulo="Pasantía en Eficiencia Energética", area="Investigación y Desarrollo (I+D)", grupos=["energia", "industrial", "civil", "agro"],
             tipo="pasantia", modalidad="remoto", remuneracion=700000, duracion=12,
             habilidades="Excel, análisis de consumos, AutoCAD", perfil="Estudiante con interés en la transición energética."),
    ]),
    dict(clave="talento", razon="Talento Federal S.R.L.", industria="Servicios profesionales", tipo="PyME", empleados="51-200",
         descripcion="Consultora de recursos humanos que selecciona y capacita equipos en todo el país, de forma remota.", ofertas=[
        dict(titulo="Pasantía en Selección de Personal", area="Recursos Humanos", grupos=["rrhh", "social"],
             tipo="pasantia", modalidad="remoto", remuneracion=560000, duracion=6,
             habilidades="Entrevistas, selección de personal", perfil="Estudiante con buena escucha y ganas de conocer gente."),
        dict(titulo="Analista de Capacitación Jr.", area="Recursos Humanos", grupos=["rrhh", "social", "letras"],
             tipo="part_time", dirigida="ambos", modalidad="remoto", horas=6, remuneracion=720000,
             habilidades="Capacitación, diseño de contenidos", perfil="Alguien que disfrute armar cursos y talleres."),
        dict(titulo="Analista de People Analytics", area="Recursos Humanos", grupos=["rrhh", "negocios", "sistemas"],
             tipo="full_time", dirigida="ambos", modalidad="remoto", horas=8, remuneracion=1250000,
             habilidades="Excel avanzado, Power BI, estadística", perfil="Estudiante avanzado o joven profesional con perfil analítico."),
    ]),
    dict(clave="trazo", razon="Trazo BIM S.R.L.", industria="Construcción", tipo="Startup", empleados="11-50",
         descripcion="Modelado BIM y documentación de obra para estudios de arquitectura de todo el país.", ofertas=[
        dict(titulo="Modelador/a BIM Part-time", area="Producción", grupos=["civil", "diseno"],
             tipo="part_time", dirigida="ambos", modalidad="remoto", horas=5, remuneracion=650000,
             habilidades="Revit, AutoCAD, SketchUp", perfil="Alguien con buen manejo de Revit y atención al detalle."),
        dict(titulo="Pasantía en Dirección de Obra", area="Producción", grupos=["civil", "industrial"],
             tipo="pasantia", modalidad="presencial", remuneracion=600000, duracion=12,
             localidad="Córdoba Capital", provincia="Córdoba",
             habilidades="Cómputo y presupuesto, MS Project", perfil="Estudiante con ganas de estar en obra."),
        dict(titulo="Arquitecto/a o Ingeniero/a Jr. de Proyecto", area="Producción", grupos=["civil", "energia", "industrial"],
             tipo="full_time", dirigida="ambos", modalidad="remoto", horas=8, remuneracion=1200000,
             habilidades="Revit, documentación de obra", perfil="Estudiante avanzado o joven profesional con experiencia en documentación."),
    ]),
]

BENEFICIOS = "Obra social, almuerzo en la oficina, capacitaciones y días de estudio."


def _franjas(rookee_grupo):
    return rnd.sample(list(FranjaHoraria), k=rnd.choice([1, 2, 4]))


def borrar(db):
    sufijo = f"%@{DOMINIO}"
    n_al = db.query(Alumno).filter(Alumno.email.like(sufijo)).delete(synchronize_session=False)
    n_em = db.query(Empresa).filter(Empresa.email.like(sufijo)).delete(synchronize_session=False)
    n_fa = db.query(Facultad).filter(Facultad.email.like(sufijo)).delete(synchronize_session=False)
    db.commit()
    print(f"Borrados: {n_al} rookees, {n_em} empresas (con sus ofertas) y {n_fa} facultades de @{DOMINIO}.")


def _agregar_rookee(db, password_hash, *, email, nombre, apellido, grupo, carrera, universidad, provincia,
                    localidad, graduado, muestra=False):
    a = Alumno(
        email=email, password_hash=password_hash, nombre=nombre, apellido=apellido,
        universidad=universidad, carrera=carrera,
        situacion="graduado" if graduado else "estudiante",
        fecha_nacimiento=date(rnd.randint(1998, 2005), rnd.randint(1, 12), rnd.randint(1, 28)),
        nacionalidad="Argentina", provincia=provincia, localidad=localidad,
        promedio=round(rnd.uniform(6.2, 9.4), 2),
        presentacion_personal=PRESENTACIONES[grupo],
        linkedin_url=f"https://www.linkedin.com/in/{nombre.lower().replace(' ', '')}-{apellido.lower()}-demo",
        email_verificado=True, perfil_completo=True,
        estado_verificacion_estudiante=(EstadoVerificacionEstudiante.VERIFICADO_MANUAL if graduado
                                        else EstadoVerificacionEstudiante.VERIFICADO_AUTOMATICO),
        fecha_registro=AHORA - timedelta(days=rnd.randint(3, 40)),
    )
    if graduado:
        a.fecha_egreso_estimada = date.today() - timedelta(days=rnd.randint(60, 700))
        a.anio_carrera = None
        a.porcentaje_materias_aprobadas = 100.0
        a.tipos_puesto_preferidos = ["part_time", "full_time"]
    else:
        anio = 4 if muestra else rnd.randint(2, 5)
        a.anio_carrera = anio
        a.porcentaje_materias_aprobadas = float(min(95, anio * 18 + rnd.randint(-5, 10)))
        a.fecha_egreso_estimada = date.today() + timedelta(days=365 * (6 - anio))
        a.año_ingreso = date.today().year - anio
        a.tipos_puesto_preferidos = [] if muestra else rnd.choice([[], ["pasantia", "part_time"], ["pasantia"]])
    db.add(a)
    db.flush()
    for f in (list(FranjaHoraria) if muestra else _franjas(grupo)):
        db.add(AlumnoFranjaHoraria(alumno_id=a.id, franja=f))
    for m in (list(Modalidad) if muestra else rnd.sample(list(Modalidad), k=rnd.choice([2, 3]))):
        db.add(AlumnoModalidad(alumno_id=a.id, modalidad=m))
    for k, h in enumerate(rnd.sample(HABILIDADES[grupo], k=4)):
        db.add(HabilidadAlumno(alumno_id=a.id, orden=k, habilidad=h))
    db.add(IdiomaAlumno(alumno_id=a.id, orden=0, idioma="Inglés",
                        nivel=rnd.choice([NivelIdioma.INTERMEDIO, NivelIdioma.AVANZADO, NivelIdioma.FLUIDO])))
    if rnd.random() < 0.25:
        db.add(IdiomaAlumno(alumno_id=a.id, orden=1, idioma="Portugués", nivel=NivelIdioma.BASICO))
    if graduado or rnd.random() < 0.4:
        db.add(ExperienciaLaboral(
            alumno_id=a.id, orden=0, puesto="Pasante" if not graduado else "Analista Jr.",
            jerarquia=JerarquiaExperiencia.PASANTE_TRAINEE if not graduado else JerarquiaExperiencia.JUNIOR,
            empresa=rnd.choice(["Comercial del Sur", "Estudio Contable Mitre", "Fundación Horizonte", "Tecno Pampa"]),
            pais="Argentina", anio_inicio=date.today().year - rnd.randint(1, 3), actualmente=False,
            anio_fin=date.today().year - rnd.randint(0, 1),
            descripcion=f"Tareas de apoyo en el área, con uso de {', '.join(rnd.sample(HABILIDADES[grupo], k=2))}.",
        ))
    return a


def crear_rookees(db, password_hash, cantidad):
    """Primera tanda: rookees de los grupos de CARRERAS, en CABA y provincia
    de Buenos Aires."""
    if db.query(Alumno.id).filter(Alumno.email == f"rookee@{DOMINIO}").first():
        print("Los rookees de la primera tanda ya estaban cargados: no se duplican.")
        return
    grupos = list(CARRERAS)
    for i in range(cantidad):
        # El primero es la cuenta para mostrar (rookee@): un perfil al que le
        # aplican muchas ofertas — estudiante de Informática de la UBA, en CABA
        # (las ofertas presenciales/híbridas filtran por provincia) y abierto
        # a cualquier tipo de puesto.
        muestra = i == 0
        grupo = "sistemas" if muestra else grupos[i % len(grupos)]
        graduado = False if muestra else rnd.random() < 0.22
        nombre, apellido = ("Lucía", "Fernández") if muestra else (rnd.choice(NOMBRES), rnd.choice(APELLIDOS))
        caba = muestra or rnd.random() < 0.75
        _agregar_rookee(
            db, password_hash, muestra=muestra, grupo=grupo, graduado=graduado, nombre=nombre, apellido=apellido,
            email=f"rookee@{DOMINIO}" if muestra else f"rookee{i:03d}@{DOMINIO}",
            universidad="UBA" if muestra else rnd.choice(UNIVERSIDADES),
            carrera="Ingeniería en Informática" if muestra else rnd.choice(CARRERAS[grupo]),
            provincia="Ciudad Autónoma de Buenos Aires" if caba else "Buenos Aires",
            localidad=rnd.choice(LOCALIDADES_CABA if caba else LOCALIDADES_BA),
        )
    db.commit()
    print(f"{cantidad} rookees creados (primera tanda).")


def crear_rookees_extra(db, password_hash):
    """Segunda tanda: ROOKEES_POR_GRUPO_EXTRA rookees por cada grupo de
    CARRERAS_EXTRA, repartidos entre varias provincias. Crea solo los que
    falten (emails rookee-<grupo>NN@)."""
    existentes = {e for (e,) in db.query(Alumno.email).filter(Alumno.email.like(f"rookee-%@{DOMINIO}"))}
    pesos = [p[3] for p in PROVINCIAS_EXTRA]
    creados = 0
    for grupo, carreras in CARRERAS_EXTRA.items():
        for k in range(ROOKEES_POR_GRUPO_EXTRA):
            email = f"rookee-{grupo}{k:02d}@{DOMINIO}"
            if email in existentes:
                continue
            provincia, localidades, universidades, _ = rnd.choices(PROVINCIAS_EXTRA, weights=pesos)[0]
            _agregar_rookee(
                db, password_hash, email=email, grupo=grupo, graduado=rnd.random() < 0.25,
                nombre=rnd.choice(NOMBRES), apellido=rnd.choice(APELLIDOS),
                carrera=carreras[k % len(carreras)], universidad=rnd.choice(universidades),
                provincia=provincia, localidad=rnd.choice(localidades),
            )
            creados += 1
    db.commit()
    print(f"{creados} rookees creados (segunda tanda, otras carreras y provincias)." if creados
          else "Los rookees de la segunda tanda ya estaban cargados.")


def crear_empresas_y_ofertas(db, password_hash):
    """Crea las empresas y ofertas (de las dos tandas) que todavía no existan
    (una oferta se reconoce por empresa + título). A las ya cargadas les
    actualiza la franja horaria si cambió acá. Devuelve todas las ofertas de
    demo."""
    empresas = {e.email: e for e in db.query(Empresa).filter(Empresa.email.like(f"%@{DOMINIO}"))}
    n_emp = n_of = n_franja = 0
    for n, e in enumerate(EMPRESAS + EMPRESAS_EXTRA):
        empresa = empresas.get(f"{e['clave']}@{DOMINIO}")
        if empresa is None:
            empresa = Empresa(
                email=f"{e['clave']}@{DOMINIO}", password_hash=password_hash,
                razon_social=e["razon"], nombre_comercial=e["razon"].replace(" S.A.", "").replace(" S.R.L.", ""),
                cuit=f"30{71000000 + n:08d}{n % 10}", industria=e["industria"], descripcion=e["descripcion"],
                sitio_web=f"https://{e['clave']}.{DOMINIO}", localidad="CABA", provincia="Ciudad Autónoma de Buenos Aires",
                anio_fundacion=rnd.randint(1985, 2018), cantidad_empleados=e["empleados"], tipo_empresa=e["tipo"],
                estado=EstadoEmpresa.ACTIVA, verificada=True,
                estado_verificacion_empresa=EstadoVerificacionEmpresa.VERIFICADO_MANUAL,
                verificacion_motivo="Cuenta de demostración.",
                fecha_registro=AHORA - timedelta(days=rnd.randint(30, 60)),
            )
            db.add(empresa)
            db.flush()
            from app.services.equipo import crear_admin_inicial
            crear_admin_inicial(db, empresa)
            n_emp += 1
        ya_cargadas = {o.titulo: o for o in db.query(OfertaPasantia).filter(OfertaPasantia.empresa_id == empresa.id)}
        for o in e["ofertas"]:
            # Casi todas en horario flexible: así le aparecen a cualquiera,
            # elija el turno que elija (unas pocas fijan mañana o tarde).
            franja = FranjaHorariaOferta(o.get("franja", "FLEXIBLE"))
            existente = ya_cargadas.get(o["titulo"])
            if existente is not None:
                if existente.franja_horaria_trabajo != franja:
                    existente.franja_horaria_trabajo = franja
                    n_franja += 1
                continue
            tipo = o["tipo"]
            dirigida = "estudiantes" if tipo == "pasantia" else o.get("dirigida", "ambos")
            publicada = AHORA - timedelta(days=rnd.randint(1, 20))
            oferta = OfertaPasantia(
                empresa_id=empresa.id, titulo=o["titulo"], area=o["area"],
                descripcion=(f"{e['razon'].split(' S.')[0]} busca sumar a su equipo de {o['area']}. "
                             f"Vas a participar en proyectos reales, con acompañamiento y capacitación. {o['perfil']}"),
                franja_horaria_trabajo=franja,
                modalidad=ModalidadOferta(o["modalidad"]), esquema_hibrido=o.get("esquema"),
                localidad_trabajo=o.get("localidad", "CABA"),
                provincia_trabajo=o.get("provincia", "Ciudad Autónoma de Buenos Aires"),
                tipo_puesto=tipo, dirigida_a=dirigida,
                horas_semanales=20 if tipo == "pasantia" else None,
                horas_diarias=None if tipo == "pasantia" else o["horas"],
                duracion_meses=o.get("duracion"), remuneracion_mensual=o["remuneracion"], vacantes_disponibles=rnd.choice([1, 2]),
                habilidades_deseadas=o["habilidades"], beneficios=BENEFICIOS, prompt_perfil_buscado=o["perfil"],
                estado=EstadoOferta.ACTIVA, fecha_publicacion=publicada,
                plan_busqueda="paga", vence_el=publicada + timedelta(days=60),  # búsqueda paga (Ronda 87)
            )
            db.add(oferta)
            db.flush()
            for c in sorted({c for g in o["grupos"] for c in CARRERAS_TODAS[g]}):
                db.add(OfertaCarrera(oferta_id=oferta.id, carrera=c))
            n_of += 1
    db.commit()
    print(f"{n_emp} empresas y {n_of} ofertas nuevas" + (f"; {n_franja} ofertas pasaron a horario flexible." if n_franja else ".")
          if (n_emp or n_of or n_franja) else "Las empresas y ofertas de demo ya estaban cargadas.")
    return db.query(OfertaPasantia).join(Empresa).filter(Empresa.email.like(f"%@{DOMINIO}")).all()


def crear_facultad(db, password_hash):
    if db.query(Facultad.id).filter(Facultad.email == f"facultad@{DOMINIO}").first():
        print("La facultad de demo ya estaba cargada.")
        return
    f = Facultad(
        email=f"facultad@{DOMINIO}", password_hash=password_hash,
        nombre="Facultad de Ingeniería (cuenta de demostración)", sigla="ING DEMO", universidad="UBA",
        provincia="Ciudad Autónoma de Buenos Aires", localidad="CABA", aprobada=True,
    )
    db.add(f)
    db.flush()
    from app.services.equipo_facultad import crear_admin_inicial
    crear_admin_inicial(db, f, nombre="Equipo", apellido="de la bolsa")
    for c in CARRERAS["sistemas"][:2] + CARRERAS["industrial"] + ["Ingeniería Civil"]:
        db.add(FacultadCarrera(facultad_id=f.id, carrera=c))
    db.commit()
    print("Facultad de demo creada (ingenierías de la UBA).")


def crear_interacciones(db, ofertas):
    """'Me interesa', 'No me interesa' y preselecciones de rookees de demo,
    solo en las ofertas que todavía no tienen ninguna interacción (así correr
    el script de nuevo solo completa las ofertas nuevas). Nunca toca a
    personas reales que se hayan registrado en la versión de prueba."""
    from app.services.matching import get_candidatos_para_oferta
    con_interacciones = {oid for (oid,) in db.query(InteraccionMatch.oferta_id).distinct()}
    ofertas = [o for o in ofertas if o.id not in con_interacciones]
    if not ofertas:
        print("Las interacciones de demo ya estaban cargadas.")
        return
    motivos =["sueldo", "ubicacion", "presencialidad", "horario", "area", "industria", "duracion", "empresa"]
    como = ["redes_sociales", "sitio_busqueda_empleo", "recomendacion", "universidad", "busqueda_propia", "evento_feria", "no_conozco"]
    n_int = n_desc = n_pre = 0
    for oferta in ofertas:
        aplican = get_candidatos_para_oferta(db, oferta, incluir_no_aplican=False, con_matcheabilidad=False)["aplican"]
        ids = [c["alumno"].id for c in aplican if c["alumno"].email.endswith(f"@{DOMINIO}")]
        if not ids:
            continue
        rnd.shuffle(ids)
        interesados = ids[: max(1, int(len(ids) * 0.35))]
        descartan = ids[len(interesados): len(interesados) + int(len(ids) * 0.12)]
        for aid in interesados:
            cuando = AHORA - timedelta(days=rnd.randint(0, 12), hours=rnd.randint(0, 23))
            db.add(InteraccionMatch(alumno_id=aid, oferta_id=oferta.id, estado=EstadoInteraccion.INTERESADO,
                                    motivo_interes=",".join(rnd.sample(motivos, k=rnd.randint(1, 3))),
                                    como_conocio_empresa=rnd.choice(como),
                                    fecha_primera_vista=cuando, fecha_ultima_accion=cuando))
            n_int += 1
        for aid in descartan:
            cuando = AHORA - timedelta(days=rnd.randint(0, 12))
            db.add(InteraccionMatch(alumno_id=aid, oferta_id=oferta.id, estado=EstadoInteraccion.DESCARTADO,
                                    motivo_descarte=",".join(rnd.sample(motivos, k=rnd.randint(1, 2))),
                                    fecha_primera_vista=cuando, fecha_ultima_accion=cuando))
            n_desc += 1
        for aid in interesados[: rnd.randint(1, 3)]:
            db.add(ShortlistOferta(oferta_id=oferta.id, alumno_id=aid))
            n_pre += 1
        oferta.total_interesados = len(interesados)
        oferta.total_descartados = len(descartan)
    db.commit()
    print(f"Interacciones: {n_int} 'Me interesa', {n_desc} 'No me interesa', {n_pre} preseleccionados.")


def calcular_ia(ofertas):
    """Matcheabilidad de cada rookee con cada oferta a la que aplica, en
    paralelo (cada hilo con su propia sesión de base). Lo ya calculado queda
    en caché (MatchScoreIA): al correrlo de nuevo solo se le pregunta a la IA
    por los pares nuevos."""
    from app.services.matching import precalcular_matcheabilidad_oferta_bg
    ids = [o.id for o in ofertas]
    print(f"Calculando la matcheabilidad de {len(ids)} ofertas con IA (puede tardar varios minutos)...")
    hechas = 0

    def una(oferta_id):
        precalcular_matcheabilidad_oferta_bg(oferta_id)
        return oferta_id

    with ThreadPoolExecutor(max_workers=6) as pool:
        for _ in pool.map(una, ids):
            hechas += 1
            print(f"  {hechas}/{len(ids)} ofertas listas", flush=True)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--borrar", action="store_true")
    p.add_argument("--sin-ia", action="store_true")
    p.add_argument("--rookees", type=int, default=200)
    args = p.parse_args()

    Base.metadata.create_all(bind=engine, checkfirst=True)
    db = SessionLocal()
    try:
        if args.borrar:
            borrar(db)
            return
        pw = getpass.getpass("Contraseña para todas las cuentas de demo: ")
        if len(pw) < 8 or pw != getpass.getpass("Repetir contraseña: "):
            sys.exit("Las contraseñas no coinciden o tienen menos de 8 caracteres.")
        password_hash = hashear_password(pw)
        crear_rookees(db, password_hash, args.rookees)
        crear_rookees_extra(db, password_hash)
        ofertas = crear_empresas_y_ofertas(db, password_hash)
        crear_facultad(db, password_hash)
        crear_interacciones(db, ofertas)
        ids_ofertas = [o.id for o in ofertas]
    finally:
        db.close()
    if not args.sin_ia:
        db = SessionLocal()
        try:
            ofertas = db.query(OfertaPasantia).filter(OfertaPasantia.id.in_(ids_ofertas)).all()
        finally:
            db.close()
        calcular_ia(ofertas)
    print("\nListo. Cuentas para mostrar (todas con la contraseña que elegiste):")
    print(f"  rookee:   rookee@{DOMINIO}")
    print(f"  empresa:  empresa@{DOMINIO}")
    print(f"  facultad: facultad@{DOMINIO}")
    print("Para que empresa y facultad entren sin Google Authenticator, sumá esos dos emails a MFA_EMAILS_EXENTOS en Railway.")


if __name__ == "__main__":
    main()
