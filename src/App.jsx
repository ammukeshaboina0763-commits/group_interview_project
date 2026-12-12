import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import Layout from './components/Layout.jsx';
import KanbanBoardPage from './pages/KanbanBoardPage.jsx';
import EvaluateCandidatePage from './pages/EvaluateCandidatePage.jsx';
import AnalyticsPage from './pages/AnalyticsPage.jsx';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Navigate to="/candidates" replace />} />
            <Route path="/candidates" element={<KanbanBoardPage />} />
            <Route path="/candidates/:id" element={<KanbanBoardPage />} />
            <Route path="/candidates/:id/evaluate" element={<EvaluateCandidatePage />} />
            <Route path="/analytics/hiring" element={<AnalyticsPage />} />
            <Route path="*" element={<Navigate to="/candidates" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
