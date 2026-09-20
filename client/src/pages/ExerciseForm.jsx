import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import '../monacoSetup.js';
import { api, apiErrorMessage } from '../api';

function emptyTest() {
  return { name: '', stdin: '', expected: '', hidden: false };
}

export default function ExerciseForm() {
  const { id: practiceId, exerciseId } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(exerciseId);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [difficulty, setDifficulty] = useState('facil');
  const [starterCode, setStarterCode] = useState('#include <iostream>\n\nint main() {\n    \n    return 0;\n}\n');
  const [tests, setTests] = useState([emptyTest()]);
  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isEdit) return;
    api
      .get(`/practices/${practiceId}`)
      .then((res) => {
        const ex = res.data.exercises.find((e) => String(e.id) === exerciseId);
        if (!ex) {
          setLoadError('Ejercicio no encontrado.');
          return;
        }
        setTitle(ex.title);
        setDescription(ex.description);
        setDifficulty(ex.difficulty);
        setStarterCode(ex.starterCode);
        setTests(ex.tests.length ? ex.tests.map((t) => ({ ...t })) : [emptyTest()]);
      })
      .catch((err) => setLoadError(apiErrorMessage(err, 'No se pudo cargar el ejercicio.')))
      .finally(() => setLoading(false));
  }, [isEdit, practiceId, exerciseId]);

  function updateTest(i, patch) {
    setTests((prev) => prev.map((t, idx) => (idx === i ? { ...t, ...patch } : t)));
  }

  function addTest() {
    setTests((prev) => [...prev, emptyTest()]);
  }

  function removeTest(i) {
    setTests((prev) => prev.filter((_, idx) => idx !== i));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setSaveError('');
    setSaving(true);
    const payload = { title, description, difficulty, starterCode, tests };
    try {
      if (isEdit) {
        await api.patch(`/exercises/${exerciseId}`, payload);
      } else {
        await api.post(`/practices/${practiceId}/exercises`, payload);
      }
      navigate(`/docente/practices/${practiceId}`);
    } catch (err) {
      setSaveError(apiErrorMessage(err, 'No se pudo guardar el ejercicio.'));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="page-loading">Cargando…</div>;
  if (loadError) {
    return (
      <div className="page">
        <p className="form-error">{loadError}</p>
        <Link to={`/docente/practices/${practiceId}`}>← Volver</Link>
      </div>
    );
  }

  return (
    <div className="page" style={{ maxWidth: 960 }}>
      <Link to={`/docente/practices/${practiceId}`} className="back-link">
        ← Volver a la práctica
      </Link>
      <h1>{isEdit ? 'Editar ejercicio' : 'Nuevo ejercicio'}</h1>

      <form onSubmit={onSubmit} className="exercise-form">
        <label>
          Título
          <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          Descripción (instrucciones para el alumno)
          <textarea rows={3} required value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label>
          Dificultad
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
            <option value="facil">Fácil</option>
            <option value="media">Media</option>
            <option value="dificil">Difícil</option>
          </select>
        </label>

        <label>Código inicial (lo que verá el alumno para completar o corregir)</label>
        <div className="editor-panel" style={{ position: 'static' }}>
          <Editor
            height="30vh"
            defaultLanguage="cpp"
            theme="vs-dark"
            value={starterCode}
            onChange={(v) => setStarterCode(v ?? '')}
            options={{ minimap: { enabled: false }, fontSize: 14, automaticLayout: true }}
          />
        </div>

        <h2>Casos de prueba</h2>
        <p className="muted">
          Los casos marcados como ocultos no se muestran al alumno: solo se les informa si pasaron o no.
        </p>
        {tests.map((t, i) => (
          <div key={i} className="test-editor-row">
            <div className="test-editor-grid">
              <label>
                Nombre
                <input
                  type="text"
                  required
                  value={t.name}
                  onChange={(e) => updateTest(i, { name: e.target.value })}
                />
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={t.hidden}
                  onChange={(e) => updateTest(i, { hidden: e.target.checked })}
                />
                Oculto
              </label>
              <label>
                Entrada (stdin)
                <textarea rows={2} value={t.stdin} onChange={(e) => updateTest(i, { stdin: e.target.value })} />
              </label>
              <label>
                Salida esperada
                <textarea
                  rows={2}
                  required
                  value={t.expected}
                  onChange={(e) => updateTest(i, { expected: e.target.value })}
                />
              </label>
            </div>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => removeTest(i)}
              disabled={tests.length === 1}
            >
              Quitar caso
            </button>
          </div>
        ))}
        <button type="button" className="btn" onClick={addTest}>
          + Agregar caso de prueba
        </button>

        {saveError && <p className="form-error">{saveError}</p>}
        <div>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar ejercicio'}
          </button>
        </div>
      </form>
    </div>
  );
}
