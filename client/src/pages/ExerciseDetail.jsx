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

const CONFETTI_COLORS = ['#5b8cff', '#3ecf8e', '#e3b341', '#f0546a'];

function CelebrationOverlay({ exerciseCount, onClose }) {
  return (
    <div className="celebration-overlay" onClick={onClose}>
      <div className="celebration-card" onClick={(e) => e.stopPropagation()}>
        {Array.from({ length: 16 }).map((_, i) => (
          <span
            key={i}
            className="confetti-piece"
            style={{
              left: `${(i * 61) % 100}%`,
              background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              animationDuration: `${1.8 + (i % 5) * 0.35}s`,
              animationDelay: `${(i % 7) * 0.12}s`,
            }}
          />
        ))}
        <div className="celebration-emoji">🎉</div>
        <h2>¡Felicidades!</h2>
        <p className="muted">Completaste los {exerciseCount} ejercicios de esta práctica.</p>
        <Link to="/" className="btn btn-primary" style={{ marginTop: '1rem', display: 'inline-block' }}>
          Volver a mis prácticas
        </Link>
      </div>
    </div>
  );
}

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
  const [resetting, setResetting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [celebrationDismissed, setCelebrationDismissed] = useState(false);
  const busy = running || submitting || resetting;

  useEffect(() => {
    if (!busy) return undefined;
    setElapsedSeconds(0);
    const start = Date.now();
    const interval = setInterval(() => setElapsedSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(interval);
  }, [busy]);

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
    setCelebrationDismissed(false);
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

  const handleReset = useCallback(async () => {
    if (
      !window.confirm(
        'Esto borrará tu código actual de este ejercicio y lo regresará al inicial. Tu avance en los demás ejercicios no se ve afectado. ¿Continuar?'
      )
    ) {
      return;
    }
    setActionError('');
    setRunOutcome(null);
    setSubmitOutcome(null);
    setResetting(true);
    try {
      const res = await api.post(`/exercises/${exerciseId}/reset`);
      setCode(res.data.code);
      setExercise((prev) => (prev ? { ...prev, status: res.data.status, attempts: res.data.attempts } : prev));
    } catch (err) {
      setActionError(apiErrorMessage(err, 'No se pudo reiniciar el ejercicio.'));
    } finally {
      setResetting(false);
    }
  }, [exerciseId]);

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
  const showCelebration =
    isSubmitResult && submitOutcome.allPassed && !submitOutcome.unlockedNextExerciseId && !celebrationDismissed;

  return (
    <div className="exercise-page">
      {showCelebration && (
        <CelebrationOverlay exerciseCount={exercise.orderIndex} onClose={() => setCelebrationDismissed(true)} />
      )}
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
          <button type="button" className="btn" onClick={handleRun} disabled={busy}>
            {running ? `Ejecutando… (${elapsedSeconds}s)` : 'Ejecutar casos de ejemplo'}
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSubmit} disabled={busy}>
            {submitting ? `Enviando… (${elapsedSeconds}s)` : 'Enviar solución'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={handleReset} disabled={busy}>
            {resetting ? 'Reiniciando…' : 'Reiniciar ejercicio'}
          </button>
        </div>
        {busy && elapsedSeconds >= 4 && (
          <p className="muted">Puede tardar unos segundos más si hay mucha actividad en el servidor.</p>
        )}
        {actionError && <p className="form-error">{actionError}</p>}
      </div>
    </div>
  );
}
