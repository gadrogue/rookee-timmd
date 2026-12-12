import { useCallback, useEffect, useState } from 'react';
import ModalConfirmacion from './ModalConfirmacion';
import MenuPuntos from './MenuPuntos';
import { api } from './panelComun';
import { useConfirmar, formatFechaHora } from './adminAcciones';

// Invitar facultades desde el panel admin (2026-11-21): se les manda el link
// de registro con el email cargado y la lista dice cuáles se registraron.
// API en app/routers/admin_sistema.py (/admin/invitaciones).

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function InvitarFacultad({ onCerrar, onInvitada }) {
  const [email, setEmail] = useState('');
  const [nombre, setNombre] = useState('');
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState('');
  const valido = EMAIL_VALIDO.test(email.trim());

  const invitar = async () => {
    setProcesando(true);
    setError('');
    try {
      const r = await api('/admin/invitaciones', { metodo: 'POST', cuerpo: { email: email.trim(), nombre: nombre.trim() || null } });
      onInvitada(r.mensaje);
    } catch (e) {
      setError(e.message);
      setProcesando(false);
    }
  };

  return (
    <ModalConfirmacion
      titulo="Invitar una facultad" textoConfirmar="Mandar invitación" textoProcesando="Mandando..."
      procesando={procesando} deshabilitado={!valido} onConfirmar={invitar} onCancelar={onCerrar}
    >
      <p>Le mandamos un mail con el link para registrarse, con el email ya cargado. Cuando se registre, la vas a ver en Facultades para aprobarla.</p>
      <label className="admin-confirmar-campo">
        <span>Email de la facultad</span>
        <input
          className="admin-input" type="email" autoFocus value={email} placeholder="bolsadetrabajo@facultad.edu.ar"
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label className="admin-confirmar-campo">
        <span>Nombre de la facultad (opcional)</span>
        <input className="admin-input" value={nombre} maxLength={200} onChange={(e) => setNombre(e.target.value)} />
        <small>Va en el saludo del mail.</small>
      </label>
      {error && <div className="admin-aviso admin-aviso-error admin-confirmar-error">{error}</div>}
    </ModalConfirmacion>
  );
}

// Botón "Invitar facultad" + lista de invitaciones (debajo de la tabla de Facultades).
export function useInvitaciones({ onAviso }) {
  const [lista, setLista] = useState([]);
  const [invitando, setInvitando] = useState(false);
  const cargar = useCallback(() => {
    api('/admin/invitaciones').then(setLista).catch((e) => onAviso({ error: e.message, ok: '' }));
  }, [onAviso]);
  useEffect(() => { cargar(); }, [cargar]);

  const boton = (
    <button type="button" className="btn-primario admin-invitar-btn" onClick={() => setInvitando(true)}>Invitar facultad</button>
  );
  const modal = invitando && (
    <InvitarFacultad
      onCerrar={() => setInvitando(false)}
      onInvitada={(mensaje) => { setInvitando(false); onAviso({ error: '', ok: mensaje }); cargar(); }}
    />
  );
  return { boton, modal, lista, cargar };
}

export function ListaInvitaciones({ lista, onVer, onAviso, recargar }) {
  const [modal, pedir] = useConfirmar((ok) => { onAviso({ error: '', ok }); recargar(); });
  // Las que ya se registraron dejan de importar una vez aprobadas.
  const visibles = lista.filter((i) => !i.facultad || !i.facultad.aprobada);
  if (visibles.length === 0) return null;

  const reenviar = (i) => {
    onAviso({ error: '', ok: '' });
    pedir({
      titulo: `Reenviar la invitación a ${i.email}`, textoConfirmar: 'Reenviar',
      texto: <p>Le mandamos de nuevo el mail con el link de registro.</p>,
      ejecutar: () => api(`/admin/invitaciones/${i.id}/reenviar`, { metodo: 'POST' }),
      ok: `Le volvimos a mandar la invitación a ${i.email}.`,
    });
  };
  const borrar = (i) => {
    onAviso({ error: '', ok: '' });
    pedir({
      titulo: `Borrar la invitación a ${i.email}`, textoConfirmar: 'Borrar', peligro: true,
      texto: <p>Sale de la lista. El link que ya le llegó sigue sirviendo para registrarse.</p>,
      ejecutar: () => api(`/admin/invitaciones/${i.id}`, { metodo: 'DELETE' }),
      ok: 'Invitación borrada.',
    });
  };

  return (
    <>
      {modal}
      <h3 className="admin-subtitulo">Invitaciones</h3>
      <div className="admin-tabla-wrap">
        <table className="admin-tabla">
          <thead><tr><th>Facultad</th><th>Estado</th><th>Última invitación</th><th /></tr></thead>
          <tbody>
            {visibles.map((i) => (
              <tr key={i.id}>
                <td>
                  <div className="admin-celda-principal">{i.facultad ? i.facultad.nombre : (i.nombre || i.email)}</div>
                  <div className="admin-celda-secundaria">{i.email}</div>
                </td>
                <td>
                  {i.facultad
                    ? <span className="admin-chip admin-chip-azul">Se registró · falta aprobarla</span>
                    : <span className="admin-chip">Todavía no se registró</span>}
                </td>
                <td>
                  <div>{formatFechaHora(i.enviada_en)}</div>
                  <div className="admin-celda-secundaria">
                    {i.envios > 1 ? `${i.envios} envíos · ` : ''}la mandó {i.admin}
                  </div>
                </td>
                <td className="admin-acciones">
                  {i.facultad
                    ? <button type="button" className="btn-secundario-outline btn-chico" onClick={() => onVer(i.facultad.id)}>Ver perfil</button>
                    : <button type="button" className="btn-secundario-outline btn-chico" onClick={() => reenviar(i)}>Reenviar</button>}
                  <MenuPuntos opciones={[{ texto: 'Borrar invitación', peligro: true, onClick: () => borrar(i) }]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
