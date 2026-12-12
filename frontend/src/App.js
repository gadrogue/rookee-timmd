import { BrowserRouter as Router, Routes, Route, Navigate, useParams } from 'react-router-dom';
import Login from './Login';
import Landing from './Landing';
import Registro from './Registro';
import RegistroEmpresa from './RegistroEmpresa';
import PanelAlumno from './PanelAlumno';
import PanelEmpresa from './PanelEmpresa';
import DetalleOfertaEmpresa from './DetalleOfertaEmpresa';
import DetalleCandidatoEmpresa from './DetalleCandidatoEmpresa';
import AdminLogin from './AdminLogin';
import PanelAdmin from './PanelAdmin';
import RegistroFacultad from './RegistroFacultad';
import CrearCuenta from './CrearCuenta';
import PanelFacultad from './PanelFacultad';
import DocumentoLegal, { BajaConfirmada, BusquedaVigente, EliminarCuenta, SeguisBuscando, TramiteConsumidor } from './DocumentoLegal';
import PreseleccionCompartida from './PreseleccionCompartida';
import RecuperarContrasena, { NuevaContrasena } from './RecuperarContrasena';
import UnirseEquipo from './UnirseEquipo';
import { guardarDestinoAdmin } from './sessionGuard';
import { CartelSalida } from './salidaSinGuardar';
import { AvisosFlotantes } from './avisosFlotantes';
import BotonComentarios from './BotonComentarios';

// Antes, /panel-alumno y /panel-empresa se podían abrir escribiendo la URL
// directamente sin haber iniciado sesión: no había ningún chequeo del lado
// del frontend, así que el panel se renderizaba igual (vacío/roto, porque
// las llamadas al backend fallan sin token) en vez de mandar al login. Esta
// guarda es solo de UX/navegación — la protección real de los datos ya la
// hace el backend (get_alumno_actual / get_empresa_actual exigen el JWT en
// cada request), esto simplemente evita que se vea la pantalla vacía.
function RutaProtegida({ rolEsperado, children }) {
  const token = localStorage.getItem('token');
  const role = localStorage.getItem('role');

  if (!token) {
    if (rolEsperado === 'admin') guardarDestinoAdmin();
    return <Navigate to={rolEsperado === 'admin' ? '/admin' : '/ingresar'} replace />;
  }

  // Tiene sesión pero del otro rol (ej: alumno logueado escribe
  // /panel-empresa a mano): lo mandamos a SU panel, no al login.
  if (role !== rolEsperado) {
    const propio = { alumno: '/panel-alumno', empresa: '/panel-empresa', admin: '/panel-admin', facultad: '/panel-facultad' }[role] || '/ingresar';
    return <Navigate to={propio} replace />;
  }

  return children;
}

function RedirigirOfertaAlumno() {
  const { ofertaId } = useParams();
  return <Navigate to={`/panel-alumno?oferta=${ofertaId}`} replace />;
}

function App() {
  return (
    <Router>
      <Routes>
        {/* Landing pública en "/" y login en "/ingresar" (2026-11-12). */}
        <Route path="/" element={<Landing />} />
        <Route path="/ingresar" element={<Login />} />
        <Route path="/crear-cuenta" element={<CrearCuenta />} />
        <Route path="/registro" element={<Registro />} />
        <Route path="/registro-empresa" element={<RegistroEmpresa />} />
        <Route path="/registro-facultad" element={<RegistroFacultad />} />
        <Route path="/terminos" element={<DocumentoLegal documento="terminos" />} />
        <Route path="/privacidad" element={<DocumentoLegal documento="privacidad" />} />
        <Route path="/arrepentimiento" element={<TramiteConsumidor tipo="arrepentimiento" />} />
        <Route path="/baja-servicio" element={<TramiteConsumidor tipo="baja" />} />
        {/* Preselección compartida por una empresa (Ronda 96), sin sesión. */}
        <Route path="/preseleccion/:token" element={<PreseleccionCompartida />} />
        <Route path="/baja-confirmada" element={<BajaConfirmada />} />
        <Route path="/eliminar-cuenta" element={<EliminarCuenta />} />
        <Route path="/busqueda-vigente" element={<BusquedaVigente />} />
        <Route path="/seguis-buscando" element={<SeguisBuscando />} />
        <Route path="/recuperar-contrasena" element={<RecuperarContrasena />} />
        <Route path="/nueva-contrasena" element={<NuevaContrasena />} />
        <Route path="/unirse-equipo" element={<UnirseEquipo />} />
        <Route
          path="/panel-facultad"
          element={<RutaProtegida rolEsperado="facultad"><PanelFacultad /></RutaProtegida>}
        />
        <Route
          path="/panel-alumno"
          element={<RutaProtegida rolEsperado="alumno"><PanelAlumno /></RutaProtegida>}
        />
        {/* Links de mails ya enviados: la oferta ahora se ve dentro del panel. */}
        <Route
          path="/panel-alumno/ofertas/:ofertaId"
          element={<RutaProtegida rolEsperado="alumno"><RedirigirOfertaAlumno /></RutaProtegida>}
        />
        <Route
          path="/panel-empresa"
          element={<RutaProtegida rolEsperado="empresa"><PanelEmpresa /></RutaProtegida>}
        />
        {/* Páginas standalone de una oferta puntual y de un candidato puntual
            (2026-08-26, rediseño "Mis Ofertas" — ver
            claude/diseno-rediseno-visual-paneles.md): se abren en pestaña
            nueva (target="_blank") desde "Ver detalle" en PanelEmpresa.js y
            desde "Ver detalle de candidato" en DetalleOfertaEmpresa.js. */}
        <Route
          path="/panel-empresa/ofertas/:ofertaId"
          element={<RutaProtegida rolEsperado="empresa"><DetalleOfertaEmpresa /></RutaProtegida>}
        />
        <Route
          path="/panel-empresa/ofertas/:ofertaId/candidatos/:alumnoId"
          element={<RutaProtegida rolEsperado="empresa"><DetalleCandidatoEmpresa /></RutaProtegida>}
        />
        {/* Panel de administración (2026-09-25): login propio en /admin
            (MFA obligatorio) y panel en /panel-admin, solo para role 'admin'. */}
        <Route path="/admin" element={<AdminLogin />} />
        <Route
          path="/panel-admin"
          element={<RutaProtegida rolEsperado="admin"><PanelAdmin /></RutaProtegida>}
        />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
      {/* Cartel común de cambios sin guardar (salidaSinGuardar.js). */}
      <CartelSalida />
      {/* Avisos que reemplazan a los alert() (avisosFlotantes.js). */}
      <AvisosFlotantes />
      {/* Errores y sugerencias con capturas (BotonComentarios.js, REACT_APP_COMENTARIOS). */}
      <BotonComentarios />
    </Router>
  );
}

export default App;