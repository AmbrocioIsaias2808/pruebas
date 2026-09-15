import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, apiErrorMessage } from '../api';

export default function StudentHome() {
  const [practices, setPractices] = useState(null);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    api
      .get('/practices/mine')
      .then((res) => setPractices(res.data.practices))
      .catch(() => setError('No se pudieron cargar tus prácticas.'));
  }, []);

  function goToCode(e) {
    e.preventDefault();
    if (code.trim()) navigate(`/p/${code.trim().toUpperCase()}`);
  }

  return (
    <div className="page">
      <h1>Mis prácticas</h1>

      <form className="join-box" onSubmit={goToCode}>
        <input
          type="text"
          placeholder="Código de práctica (p. ej. K7XQ2P)"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <button type="submit" className="btn">
          Unirme
        </button>
      </form>

      {error && <p className="form-error">{error}</p>}
      {!practices && !error && <div className="page-loading">Cargando…</div>}

      {practices && practices.length === 0 && (
        <p className="muted">
          Todavía no estás en ninguna práctica. Pide a tu docente el enlace o código para unirte.
        </p>
      )}

      {practices && practices.length > 0 && (
        <ul className="exercise-list">
          {practices.map((p) => (
            <li key={p.id} className="exercise-item">
              <Link to={`/practices/${p.id}`} className="exercise-row">
                <span className="exercise-title">{p.title}</span>
                <span className="exercise-status">
                  {p.completedCount} / {p.exerciseCount} completados
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
