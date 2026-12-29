import { useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import Sidebar from '@/components/Sidebar';
import TopBar from '@/components/TopBar';
import { AuthProvider, useAuth } from '@/lib/auth';
import AuthPage from '@/pages/AuthPage';
import LandingPage from '@/pages/LandingPage';
import DashboardPage from '@/pages/DashboardPage';
import DocumentsPage from '@/pages/DocumentsPage';
import EssaysPage from '@/pages/EssaysPage';
import PlannerPage from '@/pages/PlannerPage';
import TimetablePage from '@/pages/TimetablePage';
import NotesPage from '@/pages/NotesPage';
import GpaPage from '@/pages/GpaPage';
import PracticePage from '@/pages/PracticePage';
import AudioRecapPage from '@/pages/AudioRecapPage';
import SyllabusPage from '@/pages/SyllabusPage';
import SnapSolvePage from '@/pages/SnapSolvePage';
import ProfilePage from '@/pages/ProfilePage';

function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-ink-50">
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} mobile />
      <Sidebar open={false} onClose={() => undefined} mobile={false} />
      <div className="lg:pl-72">
        <TopBar onMenuClick={() => setMenuOpen(true)} />
        <main className="p-4 md:p-8">
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/documents" element={<DocumentsPage />} />
            <Route path="/essays" element={<EssaysPage />} />
            <Route path="/planner" element={<PlannerPage />} />
            <Route path="/timetable" element={<TimetablePage />} />
            <Route path="/notes" element={<NotesPage />} />
            <Route path="/gpa" element={<GpaPage />} />
            <Route path="/practice" element={<PracticePage />} />
            <Route path="/audio-recap" element={<AudioRecapPage />} />
            <Route path="/syllabus" element={<SyllabusPage />} />
            <Route path="/snap-solve" element={<SnapSolvePage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="*" element={<Navigate to="/app" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-brand-600" /></div>;
  return user ? <>{children}</> : <Navigate to="/signin" replace state={{ from: location }} />;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/signin" element={<AuthPage mode="signin" />} />
        <Route path="/signup" element={<AuthPage mode="signup" />} />
        <Route path="/app/*" element={<RequireAuth><AppLayout /></RequireAuth>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
