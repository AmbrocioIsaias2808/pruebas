import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import Navbar from './components/Navbar';
import ProtectedRoute from './components/ProtectedRoute';
import TeacherRoute from './components/TeacherRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import JoinPractice from './pages/JoinPractice';
import Home from './pages/Home';
import PracticeExercises from './pages/PracticeExercises';
import ManagePractice from './pages/ManagePractice';
import StudentDetail from './pages/StudentDetail';

// Monaco is heavy; only load the pages that embed the editor once needed.
const ExerciseDetail = lazy(() => import('./pages/ExerciseDetail'));
const ExerciseForm = lazy(() => import('./pages/ExerciseForm'));

function EditorFallback() {
  return <div className="page-loading">Cargando…</div>;
}

export default function App() {
  return (
    <>
      <Navbar />
      <main>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/p/:code" element={<JoinPractice />} />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Home />
              </ProtectedRoute>
            }
          />
          <Route
            path="/practices/:id"
            element={
              <ProtectedRoute>
                <PracticeExercises />
              </ProtectedRoute>
            }
          />
          <Route
            path="/practices/:id/exercises/:exerciseId"
            element={
              <ProtectedRoute>
                <Suspense fallback={<EditorFallback />}>
                  <ExerciseDetail />
                </Suspense>
              </ProtectedRoute>
            }
          />

          <Route
            path="/docente"
            element={
              <TeacherRoute>
                <Home />
              </TeacherRoute>
            }
          />
          <Route
            path="/docente/practices/:id"
            element={
              <TeacherRoute>
                <ManagePractice />
              </TeacherRoute>
            }
          />
          <Route
            path="/docente/practices/:id/exercises/new"
            element={
              <TeacherRoute>
                <Suspense fallback={<EditorFallback />}>
                  <ExerciseForm />
                </Suspense>
              </TeacherRoute>
            }
          />
          <Route
            path="/docente/practices/:id/exercises/:exerciseId/edit"
            element={
              <TeacherRoute>
                <Suspense fallback={<EditorFallback />}>
                  <ExerciseForm />
                </Suspense>
              </TeacherRoute>
            }
          />
          <Route
            path="/docente/practices/:id/links/:linkId/students/:userId"
            element={
              <TeacherRoute>
                <StudentDetail />
              </TeacherRoute>
            }
          />
        </Routes>
      </main>
    </>
  );
}
