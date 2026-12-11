import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useStudio } from './context/StudioContext';
import AuthPage from './pages/AuthPage';
import ShelfPage from './pages/ShelfPage';
import SetupPage from './pages/SetupPage';
import WorkbenchPage from './pages/WorkbenchPage';
import ConsolePage from './pages/ConsolePage';
import ArchitectPage from './pages/ArchitectPage';
import BlueprintPage from './pages/BlueprintPage';
import RulesPage from './pages/RulesPage';
import SagaEnginePage from './pages/SagaEnginePage';
import { LorePage, EntityDetailPage, TimelineScrubberPage } from './pages/WorldAndTimelinePages';
import { FolioPage, ReviewPage, CanonExportPage, SearchArcsPage, SettingsPage } from './pages/GovernancePages';
import { SyllabusPage, LessonStudioPage, AssessmentPage } from './pages/CurriculumPages';
import {
  ValidationReportsPage, ContextPacketPage, SourcesPage,
  EventsPage, TeamPage, EconomicsPage, PublishPage
} from './pages/ProvenanceAndAdminPages';
import { WalkthroughPage, SystemGuidePage } from './pages/GuidePages';

function Protected({ children }) {
  const { loading, authenticated } = useStudio();
  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--serif)', fontSize: 18, color: 'var(--ink-muted)' }}>
        Opening PALIMPSEST Continuity Studio…
      </div>
    );
  }
  if (!authenticated) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  const { authenticated } = useStudio();

  return (
    <Routes>
      <Route path="/login" element={authenticated ? <Navigate to="/" replace /> : <AuthPage defaultMode="login" />} />
      <Route path="/register" element={authenticated ? <Navigate to="/" replace /> : <AuthPage defaultMode="register" />} />

      <Route path="/" element={<Protected><ShelfPage /></Protected>} />
      <Route path="/setup" element={<Protected><SetupPage /></Protected>} />
      <Route path="/walkthrough" element={<Protected><WalkthroughPage /></Protected>} />
      <Route path="/guide" element={<Protected><SystemGuidePage /></Protected>} />

      {/* Studio v3.0 4-Mode Primary Hub Routes */}
      <Route path="/p/:pid/codex" element={<Protected><BlueprintPage /></Protected>} />
      <Route path="/p/:pid/workbench" element={<Protected><WorkbenchPage /></Protected>} />
      <Route path="/p/:pid/gate" element={<Protected><ReviewPage /></Protected>} />
      <Route path="/p/:pid/ops" element={<Protected><PublishPage /></Protected>} />

      {/* Narrative & Shared Studio Sub-Routes (All housed cleanly inside the 4-Mode Shell) */}
      <Route path="/p/:pid/folio" element={<Protected><FolioPage /></Protected>} />
      <Route path="/p/:pid/blueprint" element={<Protected><BlueprintPage /></Protected>} />
      <Route path="/p/:pid/architect" element={<Protected><ArchitectPage /></Protected>} />
      <Route path="/p/:pid/manuscript" element={<Protected><WorkbenchPage /></Protected>} />
      <Route path="/p/:pid/console" element={<Protected><ConsolePage /></Protected>} />
      <Route path="/p/:pid/lore" element={<Protected><LorePage /></Protected>} />
      <Route path="/p/:pid/entity/:eid" element={<Protected><EntityDetailPage /></Protected>} />
      <Route path="/p/:pid/graph" element={<Protected><TimelineScrubberPage /></Protected>} />
      <Route path="/p/:pid/rules" element={<Protected><RulesPage /></Protected>} />
      <Route path="/p/:pid/saga" element={<Protected><SagaEnginePage /></Protected>} />
      <Route path="/p/:pid/doubt" element={<Protected><ReviewPage /></Protected>} />
      <Route path="/p/:pid/validation" element={<Protected><ValidationReportsPage /></Protected>} />
      <Route path="/p/:pid/commit" element={<Protected><CanonExportPage /></Protected>} />
      <Route path="/p/:pid/publish" element={<Protected><PublishPage /></Protected>} />
      <Route path="/p/:pid/retrieval" element={<Protected><SearchArcsPage /></Protected>} />
      <Route path="/p/:pid/arcs" element={<Protected><SearchArcsPage /></Protected>} />
      <Route path="/p/:pid/sources" element={<Protected><SourcesPage /></Protected>} />
      <Route path="/p/:pid/context" element={<Protected><ContextPacketPage /></Protected>} />
      <Route path="/p/:pid/events" element={<Protected><EventsPage /></Protected>} />
      <Route path="/p/:pid/team" element={<Protected><TeamPage /></Protected>} />
      <Route path="/p/:pid/economics" element={<Protected><EconomicsPage /></Protected>} />
      <Route path="/p/:pid/settings" element={<Protected><SettingsPage /></Protected>} />

      {/* Curriculum Studio Routes */}
      <Route path="/p/:pid/syllabus" element={<Protected><SyllabusPage /></Protected>} />
      <Route path="/p/:pid/lesson" element={<Protected><LessonStudioPage /></Protected>} />
      <Route path="/p/:pid/assessment" element={<Protected><AssessmentPage /></Protected>} />

      <Route path="/p/:pid" element={<Protected><WorkbenchPage /></Protected>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
