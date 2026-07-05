import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Sidebar } from './components/Sidebar';
import { AuthPage } from './pages/AuthPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { OverviewPage } from './pages/OverviewPage';
import { QueuesPage } from './pages/QueuesPage';
import { QueueDetailPage } from './pages/QueueDetailPage';
import { JobDetailPage } from './pages/JobDetailPage';
import { WorkersPage } from './pages/WorkersPage';
import { DlqPage } from './pages/DlqPage';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return <Navigate to="/auth" replace />;
  return <>{children}</>;
}

function ProjectLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-ink-950">
      <Sidebar />
      <main className="flex-1 overflow-y-auto">{children}</main>
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/auth" element={<AuthPage />} />
          <Route
            path="/projects"
            element={
              <RequireAuth>
                <ProjectsPage />
              </RequireAuth>
            }
          />
          <Route
            path="/p/:projectId/overview"
            element={
              <RequireAuth>
                <ProjectLayout>
                  <OverviewPage />
                </ProjectLayout>
              </RequireAuth>
            }
          />
          <Route
            path="/p/:projectId/queues"
            element={
              <RequireAuth>
                <ProjectLayout>
                  <QueuesPage />
                </ProjectLayout>
              </RequireAuth>
            }
          />
          <Route
            path="/p/:projectId/queues/:queueId"
            element={
              <RequireAuth>
                <ProjectLayout>
                  <QueueDetailPage />
                </ProjectLayout>
              </RequireAuth>
            }
          />
          <Route
            path="/p/:projectId/queues/:queueId/jobs/:jobId"
            element={
              <RequireAuth>
                <ProjectLayout>
                  <JobDetailPage />
                </ProjectLayout>
              </RequireAuth>
            }
          />
          <Route
            path="/p/:projectId/queues/:queueId/dlq"
            element={
              <RequireAuth>
                <ProjectLayout>
                  <DlqPage />
                </ProjectLayout>
              </RequireAuth>
            }
          />
          <Route
            path="/p/:projectId/workers"
            element={
              <RequireAuth>
                <ProjectLayout>
                  <WorkersPage />
                </ProjectLayout>
              </RequireAuth>
            }
          />
          <Route path="/" element={<Navigate to="/projects" replace />} />
          <Route path="*" element={<Navigate to="/projects" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
