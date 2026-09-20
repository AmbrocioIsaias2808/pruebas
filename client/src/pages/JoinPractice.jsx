import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { api, apiErrorMessage } from '../api';

export default function JoinPractice() {
  const { code } = useParams();
  const { user, setSession } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [controlNumber, setControlNumber] = useState('');
  const [joinError, setJoinError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get(`/practices/by-code/${code}`)
      .then((res) => setData(res.data))
      .catch((err) => setLoadError(apiErrorMessage(err, 'No se pudo cargar la práctica.')));
  }, [code]);

  async function joinAsCurrentUser() {
    setJoinError('');
    setBusy(true);
    try {
      const res = await api.post(`/practices/by-code/${code}/join`);
      navigate(`/practices/${res.data.practiceId}`);
    } catch (err) {
      setJoinError(apiErrorMessage(err, 'No se pudo unir a la práctica.'));
    } finally {
      setBusy(false);
    }
  }

  async function quickJoin(e) {
    e.preventDefault();
    setJoinError('');
    setBusy(true);
    try {
      const res = await api.post(`/practices/by-code/${code}/join`, { controlNumber, displayName });
      setSession(res.data.token, res.data.user);
      navigate(`/practices/${res.data.practiceId}`);
    } catch (err) {
      setJoinError(apiErrorMessage(err, 'No se pudo unir a la práctica.'));
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <p className="form-error">{loadError}</p>
        </div>
      </div>
    );
  }
  if (!data) return <div className="page-loading">Cargando…</div>;

  const { practice, open, statusMessage } = data;

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>{practice.title}</h1>
        {practice.description && <p className="muted">{practice.description}</p>}
        <p className="muted">
          {practice.exerciseCount} ejercicio(s) · Publicado por {practice.ownerName}
        </p>

        {!open ? (
          <p className="form-error">{statusMessage}</p>
        ) : user ? (
          <>
            <button type="button" className="btn btn-primary" onClick={joinAsCurrentUser} disabled={busy}>
              {busy ? 'Uniéndome…' : `Unirme como ${user.displayName}`}
            </button>
            {joinError && <p className="form-error">{joinError}</p>}
          </>
        ) : (
          <>
            <form onSubmit={quickJoin} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <label>
                Nombre
                <input type="text" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
              </label>
              <label>
                Número de control
                <input
                  type="text"
                  required
                  value={controlNumber}
                  onChange={(e) => setControlNumber(e.target.value)}
                />
              </label>
              {joinError && <p className="form-error">{joinError}</p>}
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Entrando…' : 'Entrar a la práctica'}
              </button>
            </form>
            <p className="auth-switch">
              ¿Ya tienes cuenta? <Link to={`/login?next=${encodeURIComponent(`/p/${code}`)}`}>Inicia sesión</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
