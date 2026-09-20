import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, apiErrorMessage } from '../api';

const STATUS_LABEL = {
  locked: 'Bloqueado',
  unlocked: 'Disponible',
  completed: 'Completado',
};

const DIFFICULTY_LABEL = {
  facil: 'Fácil',
  media: 'Media',
  dificil: 'Difícil',
};

export default function PracticeExercises() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    setError('');
    api
      .get(`/practices/${id}/exercises`)
      .then((res) => setData(res.data))
      .catch((err) => setError(apiErrorMessage(err, 'No se pudieron cargar los ejercicios.')));
  }, [id]);

  useEffect(() => {
    // The exercise editor pulls in Monaco (~1MB+ gzipped). Fetching that chunk
    // in the background while the student is still browsing this list means
    // it's already cached by the time they click into an exercise.
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 200));
    const cancelIdle = window.cancelIdleCallback || clearTimeout;
    const handle = idle(() => import('./ExerciseDetail'));
    return () => cancelIdle(handle);
  }, []);

  if (error) return <p className="form-error">{error}</p>;
  if (!data) return <div className="page-loading">Cargando…</div>;

  const { practice, exercises } = data;
  const completedCount = exercises.filter((e) => e.status === 'completed').length;

  return (
    <div className="page">
      <Link to="/" className="back-link">
        ← Mis prácticas
      </Link>
      <h1>{practice.title}</h1>
      {practice.description && <p className="muted">{practice.description}</p>}
      <p className="muted">
        {completedCount} de {exercises.length} completados
      </p>
      <ul className="exercise-list">
        {exercises.map((ex) => {
          const locked = ex.status === 'locked';
          const content = (
            <>
              <span className={`status-dot status-${ex.status}`} aria-hidden="true" />
              <span className="exercise-title">
                {ex.orderIndex}. {ex.title}
              </span>
              <span className={`badge badge-${ex.difficulty}`}>
                {DIFFICULTY_LABEL[ex.difficulty] || ex.difficulty}
              </span>
              <span className="exercise-status">{STATUS_LABEL[ex.status]}</span>
            </>
          );
          return (
            <li key={ex.id} className={locked ? 'exercise-item locked' : 'exercise-item'}>
              {locked ? (
                <span className="exercise-row">{content}</span>
              ) : (
                <Link to={`/practices/${practice.id}/exercises/${ex.id}`} className="exercise-row">
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
