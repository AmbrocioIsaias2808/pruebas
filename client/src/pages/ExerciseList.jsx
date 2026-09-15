import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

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

export default function ExerciseList() {
  const [exercises, setExercises] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/exercises')
      .then((res) => setExercises(res.data.exercises))
      .catch(() => setError('No se pudieron cargar los ejercicios.'));
  }, []);

  if (error) return <p className="form-error">{error}</p>;
  if (!exercises) return <div className="page-loading">Cargando…</div>;

  const completedCount = exercises.filter((e) => e.status === 'completed').length;

  return (
    <div className="page">
      <h1>Ejercicios</h1>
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
                {ex.order}. {ex.title}
              </span>
              <span className={`badge badge-${ex.difficulty}`}>{DIFFICULTY_LABEL[ex.difficulty] || ex.difficulty}</span>
              <span className="exercise-status">{STATUS_LABEL[ex.status]}</span>
            </>
          );
          return (
            <li key={ex.slug} className={locked ? 'exercise-item locked' : 'exercise-item'}>
              {locked ? (
                <span className="exercise-row">{content}</span>
              ) : (
                <Link to={`/exercises/${ex.slug}`} className="exercise-row">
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
