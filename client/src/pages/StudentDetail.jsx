import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, apiErrorMessage } from '../api';

const STATUS_LABEL = {
  locked: 'Bloqueado',
  unlocked: 'En progreso',
  completed: 'Completado',
};

export default function StudentDetail() {
  const { id: practiceId, linkId, userId } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(null);

  useEffect(() => {
    api
      .get(`/practices/links/${linkId}/students/${userId}`)
      .then((res) => setData(res.data))
      .catch((err) => setError(apiErrorMessage(err, 'No se pudo cargar el detalle del alumno.')));
  }, [linkId, userId]);

  if (error) return <p className="form-error">{error}</p>;
  if (!data) return <div className="page-loading">Cargando…</div>;

  return (
    <div className="page-wide">
      <Link to={`/docente/practices/${practiceId}?tab=students`} className="back-link">
        ← Volver a la práctica
      </Link>
      <h1>{data.student.displayName}</h1>
      <p className="muted"># de control: {data.student.controlNumber}</p>

      <ul className="exercise-list">
        {data.exercises.map((ex) => (
          <li key={ex.id} className="exercise-item">
            <div className="exercise-row" style={{ flexWrap: 'wrap' }}>
              <span className={`status-dot status-${ex.status}`} aria-hidden="true" />
              <span className="exercise-title">
                {ex.orderIndex}. {ex.title}
              </span>
              <span className="exercise-status">{STATUS_LABEL[ex.status]}</span>
              <span className="muted">{ex.attempts} intento(s)</span>
              {ex.lastCode && (
                <button type="button" className="btn btn-ghost" onClick={() => setExpanded(expanded === ex.id ? null : ex.id)}>
                  {expanded === ex.id ? 'Ocultar código' : 'Ver código'}
                </button>
              )}
            </div>
            {expanded === ex.id && ex.lastCode && (
              <pre className="student-code">{ex.lastCode}</pre>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
