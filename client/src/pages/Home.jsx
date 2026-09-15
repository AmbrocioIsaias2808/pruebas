import { useAuth } from '../AuthContext';
import StudentHome from './StudentHome';
import TeacherHome from './TeacherHome';

export default function Home() {
  const { user } = useAuth();
  return user.role === 'docente' ? <TeacherHome /> : <StudentHome />;
}
