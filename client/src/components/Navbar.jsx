import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <header className="navbar">
      <Link to="/" className="navbar-brand">
        &lt;/&gt; C++ Judge
      </Link>
      {user && (
        <div className="navbar-user">
          <span>
            {user.displayName}
            <span className="role-tag">{user.role === 'docente' ? 'Docente' : 'Alumno'}</span>
          </span>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              logout();
              navigate('/login');
            }}
          >
            Salir
          </button>
        </div>
      )}
    </header>
  );
}
