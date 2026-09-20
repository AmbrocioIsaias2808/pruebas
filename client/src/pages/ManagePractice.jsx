import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { api, apiErrorMessage } from '../api';

const DIFFICULTY_LABEL = {
  facil: 'Fácil',
  media: 'Media',
  dificil: 'Difícil',
};

function shareUrl(code) {
  return `${window.location.origin}/p/${code}`;
}

function ExercisesTab({ practiceId, exercises, onDeleted }) {
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState('');

  async function handleDelete(exerciseId, title) {
    if (!window.confirm(`¿Eliminar el ejercicio "${title}"? Se perderá el progreso de los alumnos en él.`)) {
      return;
    }
    setError('');
    setDeletingId(exerciseId);
    try {
      await api.delete(`/exercises/${exerciseId}`);
      onDeleted();
    } catch (err) {
      setError(apiErrorMessage(err, 'No se pudo eliminar el ejercicio.'));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '1rem 0' }}>
        <p className="muted">{exercises.length} ejercicio(s)</p>
        <Link to={`/docente/practices/${practiceId}/exercises/new`} className="btn btn-primary">
          + Nuevo ejercicio
        </Link>
      </div>
      {error && <p className="form-error">{error}</p>}
      {exercises.length === 0 && <p className="muted">Todavía no hay ejercicios en esta práctica.</p>}
      <ul className="exercise-list">
        {exercises.map((ex) => (
          <li key={ex.id} className="exercise-item">
            <div className="exercise-row" style={{ flexWrap: 'wrap' }}>
              <span className="exercise-title">
                {ex.orderIndex}. {ex.title}
              </span>
              <span className={`badge badge-${ex.difficulty}`}>
                {DIFFICULTY_LABEL[ex.difficulty] || ex.difficulty}
              </span>
              <span className="muted">{ex.tests.length} caso(s)</span>
              <Link to={`/docente/practices/${practiceId}/exercises/${ex.id}/edit`} className="btn">
                Editar
              </Link>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => handleDelete(ex.id, ex.title)}
                disabled={deletingId === ex.id}
              >
                {deletingId === ex.id ? 'Eliminando…' : 'Eliminar'}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LinkForm({ practiceId, initial, onSaved, onCancel }) {
  const isEdit = Boolean(initial);
  const [name, setName] = useState(initial?.name || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [activeByDates, setActiveByDates] = useState(initial?.activeByDates || false);
  const [startDate, setStartDate] = useState(initial?.startDate || '');
  const [endDate, setEndDate] = useState(initial?.endDate || '');
  const [active, setActive] = useState(initial ? initial.active : true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    const payload = {
      name,
      description,
      activeByDates,
      startDate: activeByDates ? startDate || null : null,
      endDate: activeByDates ? endDate || null : null,
      active,
    };
    try {
      if (isEdit) {
        await api.patch(`/practices/links/${initial.id}`, payload);
      } else {
        await api.post(`/practices/${practiceId}/links`, payload);
      }
      onSaved();
    } catch (err) {
      setError(apiErrorMessage(err, 'No se pudo guardar el enlace.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="exercise-form" style={{ maxWidth: 560, margin: '1rem 0' }}>
      <label>
        Nombre
        <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Grupo A, Examen final…" />
      </label>
      <label>
        Descripción
        <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>
      {isEdit && <p className="muted">Creado: {initial.createdAt}</p>}
      <label className="checkbox-label">
        <input type="checkbox" checked={activeByDates} onChange={(e) => setActiveByDates(e.target.checked)} />
        Controlar por fechas
      </label>
      {activeByDates && (
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          <label>
            Fecha de inicio
            <input type="date" value={startDate || ''} onChange={(e) => setStartDate(e.target.value)} />
          </label>
          <label>
            Fecha de cierre
            <input type="date" value={endDate || ''} onChange={(e) => setEndDate(e.target.value)} />
          </label>
        </div>
      )}
      <label className="checkbox-label">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        Enlace activo
      </label>
      {error && <p className="form-error">{error}</p>}
      <div style={{ display: 'flex', gap: '0.6rem' }}>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear enlace'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function QrModal({ url, code, onClose }) {
  const [dataUrl, setDataUrl] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(url, { width: 320, margin: 1 })
      .then((res) => {
        if (!cancelled) setDataUrl(res);
      })
      .catch(() => {
        if (!cancelled) setError('No se pudo generar el código QR.');
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  function download() {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `qr-enlace-${code}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <h2>Escanea para unirte</h2>
        {error && <p className="form-error">{error}</p>}
        {!error && (dataUrl ? <img className="qr-image" src={dataUrl} alt={`Código QR para ${url}`} /> : <div className="page-loading">Generando…</div>)}
        <p className="qr-link-text">{url}</p>
        <div className="modal-actions">
          {dataUrl && (
            <button type="button" className="btn" onClick={download}>
              Descargar PNG
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

function LinksTab({ practiceId, onViewStudents }) {
  const [links, setLinks] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingLink, setEditingLink] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [qrLink, setQrLink] = useState(null);

  function load() {
    api
      .get(`/practices/${practiceId}/links`)
      .then((res) => setLinks(res.data.links))
      .catch((err) => setError(apiErrorMessage(err, 'No se pudieron cargar los enlaces.')));
  }

  useEffect(load, [practiceId]);

  async function copyLink(link) {
    try {
      await navigator.clipboard.writeText(shareUrl(link.code));
      setCopiedId(link.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard API may be unavailable; the code is still visible to copy manually.
    }
  }

  async function handleDelete(link) {
    if (
      !window.confirm(
        `¿Eliminar el enlace "${link.name}"? Se perderá el progreso de sus ${link.studentCount} alumno(s) inscritos. Esta acción no se puede deshacer.`
      )
    ) {
      return;
    }
    setDeletingId(link.id);
    try {
      await api.delete(`/practices/links/${link.id}`);
      load();
    } catch (err) {
      setError(apiErrorMessage(err, 'No se pudo eliminar el enlace.'));
    } finally {
      setDeletingId(null);
    }
  }

  async function toggleActive(link) {
    setError('');
    try {
      await api.patch(`/practices/links/${link.id}`, {
        name: link.name,
        description: link.description,
        activeByDates: link.activeByDates,
        startDate: link.startDate,
        endDate: link.endDate,
        active: !link.active,
      });
      load();
    } catch (err) {
      setError(apiErrorMessage(err, 'No se pudo actualizar el enlace.'));
    }
  }

  if (error) return <p className="form-error">{error}</p>;
  if (!links) return <div className="page-loading">Cargando…</div>;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '1rem 0' }}>
        <p className="muted">{links.length} enlace(s)</p>
        {!creating && !editingLink && (
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            + Nuevo enlace
          </button>
        )}
      </div>

      {creating && (
        <LinkForm
          practiceId={practiceId}
          onSaved={() => {
            setCreating(false);
            load();
          }}
          onCancel={() => setCreating(false)}
        />
      )}
      {editingLink && (
        <LinkForm
          practiceId={practiceId}
          initial={editingLink}
          onSaved={() => {
            setEditingLink(null);
            load();
          }}
          onCancel={() => setEditingLink(null)}
        />
      )}

      {links.length === 0 && !creating && (
        <p className="muted">Todavía no has creado ningún enlace para esta práctica.</p>
      )}

      <ul className="exercise-list">
        {links.map((link) => (
          <li key={link.id} className="exercise-item">
            <div className="link-card">
              <div className="link-card-header">
                <span
                  className={`status-dot status-${link.open ? 'completed' : 'locked'}`}
                  aria-hidden="true"
                  title={link.open ? 'Abierto' : 'Cerrado'}
                />
                <span className="link-card-name">{link.name}</span>
                <span className="stat-pill">{link.studentCount} alumno(s)</span>
                {link.activeByDates && (
                  <span className="link-card-dates">
                    {link.startDate || '…'} → {link.endDate || '…'}
                  </span>
                )}
              </div>
              <div className="link-card-actions">
                <button type="button" className="btn btn-primary" onClick={() => onViewStudents(link.id)}>
                  Ver alumnos →
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => copyLink(link)}>
                  {copiedId === link.id ? 'Copiado ✓' : `Copiar (${link.code})`}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setQrLink(link)}>
                  QR
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => toggleActive(link)}>
                  {link.active ? 'Desactivar' : 'Activar'}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setEditingLink(link)}>
                  Editar
                </button>
                <div className="link-card-actions-spacer" />
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => handleDelete(link)}
                  disabled={deletingId === link.id}
                >
                  {deletingId === link.id ? 'Eliminando…' : 'Eliminar'}
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {qrLink && <QrModal url={shareUrl(qrLink.code)} code={qrLink.code} onClose={() => setQrLink(null)} />}
    </div>
  );
}

function StudentsTab({ practiceId, linkId, onBackToLinks }) {
  const [roster, setRoster] = useState(null);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [showQr, setShowQr] = useState(false);

  useEffect(() => {
    if (!linkId) return;
    setRoster(null);
    setError('');
    api
      .get(`/practices/links/${linkId}/roster`)
      .then((res) => setRoster(res.data))
      .catch((err) => setError(apiErrorMessage(err, 'No se pudo cargar la lista de alumnos.')));
  }, [linkId]);

  async function handleExport() {
    setExporting(true);
    setError('');
    try {
      const res = await api.get(`/practices/links/${linkId}/roster/export`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `progreso-${roster.link.code}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(apiErrorMessage(err, 'No se pudo exportar el progreso.'));
    } finally {
      setExporting(false);
    }
  }

  if (!linkId) {
    return (
      <div className="empty-panel">
        <p className="muted">
          Elige un enlace desde la pestaña <strong>Enlaces</strong> y presiona “Ver alumnos” para consultar su lista.
        </p>
        <button type="button" className="btn btn-primary" onClick={onBackToLinks}>
          Ir a Enlaces
        </button>
      </div>
    );
  }

  if (error) return <p className="form-error">{error}</p>;
  if (!roster) return <div className="page-loading">Cargando…</div>;

  return (
    <div>
      <div className="roster-header">
        <button type="button" className="back-link" onClick={onBackToLinks}>
          ← Todos los enlaces
        </button>
        <h2 style={{ margin: 0 }}>{roster.link.name}</h2>
        {roster.link.description && <p className="muted" style={{ margin: 0 }}>{roster.link.description}</p>}
        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
          <span className="stat-pill">{roster.students.length} alumno(s)</span>
          <button type="button" className="btn btn-ghost" onClick={() => setShowQr(true)}>
            Ver QR para compartir
          </button>
        </div>
      </div>

      {showQr && (
        <QrModal url={shareUrl(roster.link.code)} code={roster.link.code} onClose={() => setShowQr(false)} />
      )}

      {roster.students.length === 0 ? (
        <p className="muted">Todavía no se ha unido ningún alumno a este enlace.</p>
      ) : (
        <div className="table-wrap">
          <div style={{ display: 'flex', justifyContent: 'flex-end', margin: '1rem 0' }}>
            <button type="button" className="btn" onClick={handleExport} disabled={exporting}>
              {exporting ? 'Exportando…' : 'Exportar progreso (CSV / Excel)'}
            </button>
          </div>
          <table className="roster-table">
            <thead>
              <tr>
                <th>Alumno</th>
                <th># Control</th>
                <th>Progreso</th>
                <th>Intentos</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {roster.students.map((s) => (
                <tr key={s.id}>
                  <td>{s.displayName}</td>
                  <td>{s.controlNumber}</td>
                  <td>
                    {s.completedCount} / {roster.exerciseCount}
                  </td>
                  <td>{s.totalAttempts}</td>
                  <td>
                    <Link to={`/docente/practices/${practiceId}/links/${linkId}/students/${s.id}`}>
                      Ver detalle →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function ManagePractice() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') || 'exercises';
  const linkParam = searchParams.get('link');
  const selectedLinkId = linkParam ? Number(linkParam) : null;
  const [editingInfo, setEditingInfo] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [savingInfo, setSavingInfo] = useState(false);
  const [infoError, setInfoError] = useState('');
  const navigate = useNavigate();

  function setTab(next) {
    setSearchParams(next === 'exercises' ? {} : { tab: next });
  }

  function viewStudentsForLink(linkId) {
    setSearchParams({ tab: 'students', link: String(linkId) });
  }

  function load() {
    api
      .get(`/practices/${id}`)
      .then((res) => setData(res.data))
      .catch((err) => setError(apiErrorMessage(err, 'No se pudo cargar la práctica.')));
  }

  useEffect(load, [id]);

  function startEditInfo() {
    setEditTitle(data.practice.title);
    setEditDescription(data.practice.description || '');
    setInfoError('');
    setEditingInfo(true);
  }

  async function saveInfo(e) {
    e.preventDefault();
    setInfoError('');
    setSavingInfo(true);
    try {
      await api.patch(`/practices/${id}`, { title: editTitle, description: editDescription });
      setEditingInfo(false);
      load();
    } catch (err) {
      setInfoError(apiErrorMessage(err, 'No se pudo guardar.'));
    } finally {
      setSavingInfo(false);
    }
  }

  if (error) {
    return (
      <div className="page-wide">
        <p className="form-error">{error}</p>
        <button type="button" className="btn" onClick={() => navigate('/docente')}>
          ← Mis prácticas
        </button>
      </div>
    );
  }
  if (!data) return <div className="page-loading">Cargando…</div>;

  return (
    <div className="page-wide">
      <Link to="/docente" className="back-link">
        ← Mis prácticas
      </Link>
      {editingInfo ? (
        <form onSubmit={saveInfo} className="exercise-form" style={{ maxWidth: 480, margin: '1rem 0' }}>
          <label>
            Título
            <input type="text" required value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
          </label>
          <label>
            Descripción
            <input type="text" value={editDescription} onChange={(e) => setEditDescription(e.target.value)} />
          </label>
          {infoError && <p className="form-error">{infoError}</p>}
          <div style={{ display: 'flex', gap: '0.6rem' }}>
            <button type="submit" className="btn btn-primary" disabled={savingInfo}>
              {savingInfo ? 'Guardando…' : 'Guardar'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setEditingInfo(false)}>
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0 }}>{data.practice.title}</h1>
            <button type="button" className="btn btn-ghost" onClick={startEditInfo}>
              Editar práctica
            </button>
          </div>
          {data.practice.description && <p className="muted">{data.practice.description}</p>}
        </>
      )}

      {tab !== 'students' && (
        <div className="tabs">
          <button type="button" className={tab === 'exercises' ? 'tab active' : 'tab'} onClick={() => setTab('exercises')}>
            Ejercicios
          </button>
          <button type="button" className={tab === 'links' ? 'tab active' : 'tab'} onClick={() => setTab('links')}>
            Enlaces
          </button>
        </div>
      )}

      {tab === 'exercises' && <ExercisesTab practiceId={id} exercises={data.exercises} onDeleted={load} />}
      {tab === 'links' && <LinksTab practiceId={id} onViewStudents={viewStudentsForLink} />}
      {tab === 'students' && (
        <StudentsTab practiceId={id} linkId={selectedLinkId} onBackToLinks={() => setTab('links')} />
      )}
    </div>
  );
}
