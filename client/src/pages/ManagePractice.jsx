import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, apiErrorMessage } from '../api';

const DIFFICULTY_LABEL = {
  facil: 'Fácil',
  media: 'Media',
  dificil: 'Difícil',
};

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

function StudentsTab({ practiceId }) {
  const [roster, setRoster] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get(`/practices/${practiceId}/roster`)
      .then((res) => setRoster(res.data))
      .catch((err) => setError(apiErrorMessage(err, 'No se pudo cargar la lista de alumnos.')));
  }, [practiceId]);

  if (error) return <p className="form-error">{error}</p>;
  if (!roster) return <div className="page-loading">Cargando…</div>;

  if (roster.students.length === 0) {
    return <p className="muted">Todavía no se ha unido ningún alumno. Comparte el enlace de la práctica.</p>;
  }

  return (
    <div className="table-wrap">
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
                <Link to={`/docente/practices/${practiceId}/students/${s.id}`}>Ver detalle →</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ManagePractice() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('exercises');
  const [editingInfo, setEditingInfo] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [savingInfo, setSavingInfo] = useState(false);
  const [infoError, setInfoError] = useState('');
  const navigate = useNavigate();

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
      <div className="page">
        <p className="form-error">{error}</p>
        <button type="button" className="btn" onClick={() => navigate('/docente')}>
          ← Mis prácticas
        </button>
      </div>
    );
  }
  if (!data) return <div className="page-loading">Cargando…</div>;

  const shareUrl = `${window.location.origin}/p/${data.practice.code}`;

  return (
    <div className="page">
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
      <p className="muted">
        Enlace para compartir: <a href={`/p/${data.practice.code}`}>{shareUrl}</a>
      </p>

      <div className="tabs">
        <button
          type="button"
          className={tab === 'exercises' ? 'tab active' : 'tab'}
          onClick={() => setTab('exercises')}
        >
          Ejercicios
        </button>
        <button
          type="button"
          className={tab === 'students' ? 'tab active' : 'tab'}
          onClick={() => setTab('students')}
        >
          Alumnos
        </button>
      </div>

      {tab === 'exercises' ? (
        <ExercisesTab practiceId={id} exercises={data.exercises} onDeleted={load} />
      ) : (
        <StudentsTab practiceId={id} />
      )}
    </div>
  );
}
