import React, { useEffect } from 'react';
import { Routes, Route } from 'react-router-dom';
import AppShell from './components/layout/AppShell';
import BrowsePage from './pages/BrowsePage';
import ConverterPage from './pages/ConverterPage';
import CreatePage from './pages/CreatePage';
import CollectionsPage from './pages/CollectionsPage';
import SettingsPage from './pages/SettingsPage';
import { useUiStore } from './stores/ui-store';

const App: React.FC = () => {
  const init = useUiStore(s => s.init);

  useEffect(() => {
    void init();
  }, [init]);

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<BrowsePage />} />
        <Route path="/collection/:id" element={<BrowsePage />} />
        <Route path="/convert" element={<ConverterPage />} />
        <Route path="/create" element={<CreatePage />} />
        <Route path="/collections" element={<CollectionsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Routes>
    </AppShell>
  );
};

export default App;
