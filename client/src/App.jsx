import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import Navbar from './components/Navbar';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import ExerciseList from './pages/ExerciseList';

// Monaco is heavy; only load it once a student opens an exercise.
const ExerciseDetail = lazy(() => import('./pages/ExerciseDetail'));

export default function App() {
  return (
    <>
      <Navbar />
      <main>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <ExerciseList />
              </ProtectedRoute>
            }
          />
          <Route
            path="/exercises/:slug"
            element={
              <ProtectedRoute>
                <Suspense fallback={<div className="page-loading">Cargando…</div>}>
                  <ExerciseDetail />
                </Suspense>
              </ProtectedRoute>
            }
          />
        </Routes>
      </main>
    </>
  );
}
