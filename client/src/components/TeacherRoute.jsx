import { Navigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';

export default function TeacherRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) return <div className="page-loading">Cargando…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'docente') return <Navigate to="/" replace />;
  return children;
}
