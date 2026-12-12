from app.models.enums import (
    EstadoBusqueda, FranjaHoraria, Modalidad, EstadoCertificado, Genero,
    EstadoEmpresa, EstadoOferta, ModalidadOferta, FranjaHorariaOferta, EstadoInteraccion,
    EstadoVerificacionEstudiante, EstadoVerificacionEmpresa,
)
from app.models.alumnos import (
    Alumno, ArchivoCV, ArchivoFoto, ArchivoCertificado, ArchivoConstancia, AlumnoFranjaHoraria, AlumnoModalidad,
)
from app.models.cv_generado import CVGenerado, SeccionCVGenerado, VersionSeccionCV, VersionCV
from app.models.cv_biblioteca import PlantillaCV, FuenteCV
from app.models.empresas import Empresa, OfertaPasantia, OfertaCarrera, OfertaUniversidad, ArchivoLogo, RedSocialEmpresa, SedeEmpresa, ImagenEmpresa, UsuarioEmpresa, DocumentoVerificacionEmpresa
from app.models.interacciones import InteraccionMatch
from app.models.notificaciones import Notificacion, PreferenciasNotificacion, PreferenciasNotificacionEmpresa
from app.models.avisos import Aviso, PreferenciaAviso, TareaProgramada
from app.models.matcheabilidad import MatchScoreIA, ExcepcionFiltroDuro
from app.models.chat import Conversacion, MensajeChat, ReporteConversacion, VersionMensajeChat
from app.models.carpetas import CarpetaEmpresa, CarpetaAlumno, ShortlistOferta, DescarteCandidato
from app.models.notas import NotaCandidato, PreseleccionCompartida
from app.models.postulaciones import ContactoPedido, Contratacion
from app.models.legal import AceptacionLegal, BajaCuenta, TramiteConsumidor
from app.models.mfa import MfaUsuario, Administrador
from app.models.registro_admin import RegistroAdmin
from app.models.facultades import Facultad, FacultadCarrera, ArchivoLogoFacultad, FacultadEmpresaRestringida, UsuarioFacultad
from app.models.guias import GuiaVista
from app.models.creditos import LoteCreditos, PedidoPlan, RegaloPrimeraBusqueda
from app.models.sistema import ContadorDiario, ErrorSistema, InvitacionFacultad
from app.models.comentarios import ComentarioUsuario, CapturaComentario
