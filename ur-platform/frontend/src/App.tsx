import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { useAuth } from './context/AuthContext';
import { LoginPage } from './pages/LoginPage';
import { WorklistPage } from './pages/WorklistPage';
import { ReviewPage } from './pages/ReviewPage';
import { DashboardPage } from './pages/DashboardPage';
import { PlatformsPage } from './pages/PlatformsPage';
import { AuditPage } from './pages/AuditPage';

function Protected({ children }: { children: React.ReactElement }) {
  const { token } = useAuth();
  if (!token) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <Protected>
            <Layout />
          </Protected>
        }
      >
        <Route index element={<Navigate to="/worklist" replace />} />
        <Route path="worklist" element={<WorklistPage />} />
        <Route path="review/:id" element={<ReviewPage />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="platforms" element={<PlatformsPage />} />
        <Route path="audit" element={<AuditPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/worklist" replace />} />
    </Routes>
  );
}
