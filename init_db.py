import os
import sys
from datetime import date
from app.database import Base, engine
from app.models import Alumno, AlumnoFranjaHoraria, AlumnoModalidad, Empresa
from app.models.enums import EstadoEmpresa, Genero, Modalidad
from app.security import hashear_password
from sqlalchemy.orm import sessionmaker

# Algunas consolas de Windows (cmd.exe/PowerShell sin UTF-8) usan un code
# page (cp1252/437) que no puede imprimir los emojis de abajo — sin este
# reconfigure, el script explota con UnicodeEncodeError antes de conectar a
# la base (ver también migrar_ronda50.py, mismo fix).
if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

def crear_tablas():
    print("\n🎓 Rookee.ar - Inicialización de Base de Datos")
    print("=" * 50)
    print("🔧 Conectando a PostgreSQL...")
    try:
        with engine.connect() as conn:
            print("✅ Conexión exitosa.\n")
        print("📋 Creando tablas (si no existen)...")
        Base.metadata.create_all(bind=engine, checkfirst=True)
        
        tables = list(Base.metadata.tables.keys())
        print(f"\n✅ Tablas disponibles ({len(tables)}):")
        for t in sorted(tables):
            print(f"   ☐ {t}")
        
        # Crear usuarios de prueba — salteable en producción con
        # CREAR_USUARIOS_PRUEBA=false (ver .env / variables de entorno del
        # deploy), para no dejar una cuenta con contraseña pública
        # ("password123") en la base de datos real. Auditoría 2026-09-25: el default
        # pasó a "false" (seguro por defecto); en dev local hay que poner
        # CREAR_USUARIOS_PRUEBA=true en el .env.
        if os.getenv("CREAR_USUARIOS_PRUEBA", "false").lower() == "true":
            print("\n👥 Creando usuarios de prueba...")
            crear_usuarios_prueba()
        else:
            print("\n👥 CREAR_USUARIOS_PRUEBA=false — se salteó la creación de usuarios de prueba.")
        
        print("\n✨ ¡Base de datos lista!")
    except Exception as e:
        print(f"\n❌ ERROR: {e}")
        print("\n⚠️  Revisa que PostgreSQL esté corriendo y que el .env tenga DATABASE_URL correcta.")
        raise

def crear_usuarios_prueba():
    Session = sessionmaker(bind=engine)
    session = Session()
    
    try:
        # Verificar si ya existen
        alumno_existente = session.query(Alumno).filter_by(email="alumno@test.com").first()
        empresa_existente = session.query(Empresa).filter_by(email="empresa@test.com").first()
        
        if not alumno_existente:
            alumno = Alumno(
                email="alumno@test.com",
                password_hash=hashear_password("password123"),
                email_verificado=True,  # cuenta de prueba: se salta el flujo de verificación
                nombre="Juan",
                apellido="Perez",
                fecha_nacimiento=date(2000, 5, 14),
                nacionalidad="Argentina",
                genero=Genero.MASCULINO,
                carrera="Ingeniería en Sistemas",
                universidad="UBA",
                año_ingreso=2022,
                anio_carrera=4,
                fecha_egreso_estimada=date(2027, 12, 1),
                porcentaje_materias_aprobadas=75.0,
                localidad="Ciudad Autónoma de Buenos Aires",
                provincia="Buenos Aires",
                idiomas="Inglés avanzado, Portugués básico",
                habilidades="Python, SQL, Git",
                intereses="Desarrollo de software, inteligencia artificial, ajedrez.",
                presentacion_personal="Estudiante de Ingeniería en Sistemas, próximo a recibirme. Me interesa el desarrollo backend y aprender sobre infraestructura en la nube.",
                linkedin_url="https://www.linkedin.com/in/juanperez",
                pretension_salarial=400000.0,
                experiencia_laboral="Cajero en supermercado (2021-2022), medio turno.",
                otras_experiencias="Voluntariado en ONG ambiental (2023). Intercambio estudiantil en Brasil (2022).",
                perfil_completo=True,
            )
            session.add(alumno)
            session.flush()
            session.add(AlumnoFranjaHoraria(alumno_id=alumno.id, franja="MANANA"))
            session.add(AlumnoFranjaHoraria(alumno_id=alumno.id, franja="TARDE"))
            session.add(AlumnoModalidad(alumno_id=alumno.id, modalidad=Modalidad.HIBRIDO))
            session.add(AlumnoModalidad(alumno_id=alumno.id, modalidad=Modalidad.REMOTO))
            print("   ✅ Alumno: alumno@test.com / password123 (perfil completo, email y teléfono verificados)")
        
        if not empresa_existente:
            empresa = Empresa(
                email="empresa@test.com",
                password_hash=hashear_password("password123"),
                nombre_comercial="Tech Corp",
                razon_social="Tech Corp SRL",
                cuit="20123456789",
                industria="Tecnología",
                estado=EstadoEmpresa.ACTIVA,
                verificada=True,
            )
            session.add(empresa)
            session.flush()
            from app.services.equipo import crear_admin_inicial
            crear_admin_inicial(session, empresa)
            print("   ✅ Empresa: empresa@test.com / password123 (verificada)")
        
        session.commit()
    except Exception as e:
        session.rollback()
        print(f"   ⚠️  Error al crear usuarios: {e}")
    finally:
        session.close()

if __name__ == "__main__":
    crear_tablas()