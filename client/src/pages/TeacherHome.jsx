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
  const [copiedCode, setCopiedCode] = useState('');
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

  function shareUrl(code) {
    return `${window.location.origin}/p/${code}`;
  }

  async function copyLink(code) {
    try {
      await navigator.clipboard.writeText(shareUrl(code));
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(''), 1500);
    } catch {
      // Clipboard API may be unavailable; the link is still visible to copy manually.
    }
  }

  return (
    <div className="page">
      <h1>Mis prácticas</h1>

      <form className="auth-card" onSubmit={onCreate} style={{ margin: '1rem 0' }}>
        <h2 style={{ margin: 0 }}>Nueva práctica</h2>
        <label>
          Título
          <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          Descripción
          <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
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
                <span className="muted">
                  {p.exerciseCount} ejercicio(s) · {p.studentCount} alumno(s)
                </span>
                <button type="button" className="btn btn-ghost" onClick={() => copyLink(p.code)}>
                  {copiedCode === p.code ? 'Copiado ✓' : `Copiar enlace (${p.code})`}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
