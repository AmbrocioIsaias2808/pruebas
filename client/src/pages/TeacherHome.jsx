import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, apiErrorMessage } from '../api';

export default function TeacherHome() {
  const [practices, setPractices] = useState(null);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [deletingId, setDeletingId] = useState(null);
  const navigate = useNavigate();

  function load() {
    api
      .get('/practices/mine')
      .then((res) => setPractices(res.data.practices))
      .catch(() => setError('No se pudieron cargar tus prácticas.'));
  }

  useEffect(load, []);

  async function onCreate(e) {
    e.preventDefault();
    setCreateError('');
    setCreating(true);
    try {
      const res = await api.post('/practices', { title, description });
      navigate(`/docente/practices/${res.data.practice.id}`);
    } catch (err) {
      setCreateError(apiErrorMessage(err, 'No se pudo crear la práctica.'));
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(practiceId, title) {
    if (
      !window.confirm(
        `¿Eliminar permanentemente la práctica "${title}"? Se borrará junto con el progreso de todos los alumnos inscritos. Esta acción no se puede deshacer.`
      )
    ) {
      return;
    }
    setError('');
    setDeletingId(practiceId);
    try {
      await api.delete(`/practices/${practiceId}`);
      load();
    } catch (err) {
      setError(apiErrorMessage(err, 'No se pudo eliminar la práctica.'));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="page-wide">
      <div className="page-header">
        <h1>Mis prácticas</h1>
      </div>

      <form className="practice-form" onSubmit={onCreate}>
        <h2>Nueva práctica</h2>
        <div className="practice-form-fields">
          <label>
            Título
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label>
            Descripción
            <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
        </div>
        {createError && <p className="form-error">{createError}</p>}
        <button type="submit" className="btn btn-primary" disabled={creating}>
          {creating ? 'Creando…' : 'Crear práctica'}
        </button>
      </form>

      {error && <p className="form-error">{error}</p>}
      {!practices && !error && <div className="page-loading">Cargando…</div>}

      {practices && practices.length === 0 && (
        <p className="muted">Todavía no has creado ninguna práctica.</p>
      )}

      {practices && practices.length > 0 && (
        <ul className="exercise-list">
          {practices.map((p) => (
            <li key={p.id} className="exercise-item">
              <div className="exercise-row" style={{ flexWrap: 'wrap' }}>
                <Link to={`/docente/practices/${p.id}`} className="exercise-title">
                  {p.title}
                </Link>
                <span className="stat-pill">
                  {p.exerciseCount} ejercicio(s) · {p.studentCount} alumno(s) · {p.linkCount} enlace(s)
                </span>
                <Link to={`/docente/practices/${p.id}?tab=links`} className="btn btn-ghost">
                  Gestionar enlaces
                </Link>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => handleDelete(p.id, p.title)}
                  disabled={deletingId === p.id}
                >
                  {deletingId === p.id ? 'Eliminando…' : 'Eliminar'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
