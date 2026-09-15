import { useEffect, useState, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import '../monacoSetup.js';
import { api, apiErrorMessage } from '../api';

const DIFFICULTY_LABEL = {
  facil: 'Fácil',
  media: 'Media',
  dificil: 'Difícil',
};

function TestResultRow({ result }) {
  const status = result.timedOut ? 'Tiempo excedido' : result.passed ? 'Correcto' : 'Incorrecto';
  return (
    <div className={`test-result ${result.passed ? 'pass' : 'fail'}`}>
      <div className="test-result-head">
        <span className={`badge ${result.passed ? 'badge-pass' : 'badge-fail'}`}>{status}</span>
        <span>{result.hidden ? 'Caso oculto' : result.name}</span>
      </div>
      {!result.hidden && (
        <div className="test-result-body">
          <div>
            <strong>Entrada</strong>
            <pre>{result.stdin || '(vacía)'}</pre>
          </div>
          <div>
            <strong>Esperado</strong>
            <pre>{result.expected || '(vacía)'}</pre>
          </div>
          <div>
            <strong>Obtenido</strong>
            <pre>{result.actual || '(vacía)'}</pre>
          </div>
          {result.stderr && (
            <div>
              <strong>Error</strong>
              <pre>{result.stderr}</pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ExerciseDetail() {
  const { id: practiceId, exerciseId } = useParams();
  const [exercise, setExercise] = useState(null);
  const [code, setCode] = useState('');
  const [loadError, setLoadError] = useState('');
  const [runOutcome, setRunOutcome] = useState(null);
  const [submitOutcome, setSubmitOutcome] = useState(null);
  const [running, setRunning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    setExercise(null);
    setCode('');
    setRunOutcome(null);
    setSubmitOutcome(null);
    setLoadError('');
    api
      .get(`/exercises/${exerciseId}`)
      .then((res) => {
        setExercise(res.data.exercise);
        setCode(res.data.exercise.code);
      })
      .catch((err) => setLoadError(apiErrorMessage(err, 'No se pudo cargar el ejercicio.')));
  }, [exerciseId]);

  const handleRun = useCallback(async () => {
    setActionError('');
    setSubmitOutcome(null);
    setRunning(true);
    try {
      const res = await api.post(`/exercises/${exerciseId}/run`, { code });
      setRunOutcome(res.data);
    } catch (err) {
      setActionError(apiErrorMessage(err, 'No se pudo ejecutar el código.'));
    } finally {
      setRunning(false);
    }
  }, [exerciseId, code]);

  const handleSubmit = useCallback(async () => {
    setActionError('');
    setRunOutcome(null);
    setSubmitting(true);
    try {
      const res = await api.post(`/exercises/${exerciseId}/submit`, { code });
      setSubmitOutcome(res.data);
    } catch (err) {
      setActionError(apiErrorMessage(err, 'No se pudo enviar la solución.'));
    } finally {
      setSubmitting(false);
    }
  }, [exerciseId, code]);

  if (loadError) {
    return (
      <div className="page">
        <p className="form-error">{loadError}</p>
        <Link to={`/practices/${practiceId}`}>Volver a los ejercicios</Link>
      </div>
    );
  }
  if (!exercise) return <div className="page-loading">Cargando…</div>;

  const outcome = submitOutcome || runOutcome;
  const isSubmitResult = Boolean(submitOutcome);

  return (
    <div className="exercise-page">
      <div className="exercise-panel">
        <Link to={`/practices/${practiceId}`} className="back-link">
          ← Todos los ejercicios
        </Link>
        <h1>
          {exercise.orderIndex}. {exercise.title}
        </h1>
        <span className={`badge badge-${exercise.difficulty}`}>
          {DIFFICULTY_LABEL[exercise.difficulty] || exercise.difficulty}
        </span>
        <p className="exercise-description">{exercise.description}</p>
        {exercise.hiddenTestCount > 0 && (
          <p className="muted">
            Además de los casos de ejemplo, tu solución se validará contra {exercise.hiddenTestCount}{' '}
            caso(s) oculto(s) al enviarla.
          </p>
        )}

        <h2>Casos de ejemplo</h2>
        {exercise.publicTests.map((t) => (
          <div key={t.name} className="sample-test">
            <strong>{t.name}</strong>
            <div className="test-result-body">
              <div>
                <strong>Entrada</strong>
                <pre>{t.stdin || '(vacía)'}</pre>
              </div>
              <div>
                <strong>Salida esperada</strong>
                <pre>{t.expected || '(vacía)'}</pre>
              </div>
            </div>
          </div>
        ))}

        {outcome && (
          <div className="results">
            <h2>{isSubmitResult ? 'Resultado del envío' : 'Resultado de la ejecución'}</h2>
            {outcome.compileError ? (
              <div className="compile-error">
                <strong>Error de compilación</strong>
                <pre>{outcome.compileError}</pre>
              </div>
            ) : (
              <>
                {outcome.results.map((r, i) => (
                  <TestResultRow key={i} result={r} />
                ))}
                {isSubmitResult && (
                  <div className={`submit-banner ${outcome.allPassed ? 'success' : 'fail'}`}>
                    {outcome.allPassed ? (
                      outcome.unlockedNextExerciseId ? (
                        <>
                          ¡Ejercicio completado! Se desbloqueó el siguiente.{' '}
                          <Link to={`/practices/${practiceId}/exercises/${outcome.unlockedNextExerciseId}`}>
                            Ir al siguiente →
                          </Link>
                        </>
                      ) : (
                        '¡Ejercicio completado! Has terminado todos los ejercicios de esta práctica.'
                      )
                    ) : (
                      'Todavía no pasa todos los casos. Revisa los resultados y vuelve a intentar.'
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      <div className="editor-panel">
        <Editor
          height="60vh"
          defaultLanguage="cpp"
          theme="vs-dark"
          value={code}
          onChange={(value) => setCode(value ?? '')}
          options={{ minimap: { enabled: false }, fontSize: 14, automaticLayout: true }}
        />
        <div className="editor-actions">
          <button type="button" className="btn" onClick={handleRun} disabled={running || submitting}>
            {running ? 'Ejecutando…' : 'Ejecutar casos de ejemplo'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSubmit}
            disabled={running || submitting}
          >
            {submitting ? 'Enviando…' : 'Enviar solución'}
          </button>
        </div>
        {actionError && <p className="form-error">{actionError}</p>}
      </div>
    </div>
  );
}
