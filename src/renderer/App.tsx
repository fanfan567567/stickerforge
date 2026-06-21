import React from 'react';
import { Routes, Route } from 'react-router-dom';
import AppShell from './components/layout/AppShell';
import BrowsePage from './pages/BrowsePage';
import ConverterPage from './pages/ConverterPage';
import CollectionsPage from './pages/CollectionsPage';
import SettingsPage from './pages/SettingsPage';

const App: React.FC = () => {
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<BrowsePage />} />
        <Route path="/collection/:id" element={<BrowsePage />} />
        <Route path="/convert" element={<ConverterPage />} />
        <Route path="/collections" element={<CollectionsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Routes>
    </AppShell>
  );
};

export default App;
