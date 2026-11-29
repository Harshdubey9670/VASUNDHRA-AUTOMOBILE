import React, { useState } from 'react';
import { ThemeProvider } from './context/ThemeContext';
import { AppLayout } from './components/layout/AppLayout';
import { FoundationDashboard } from './pages/FoundationDashboard';
import { SystemHealth } from './pages/SystemHealth';
import { UIComponentsGallery } from './pages/UIComponentsGallery';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<string>('foundation');

  return (
    <ThemeProvider>
      <AppLayout activeTab={activeTab} onSelectTab={setActiveTab}>
        {activeTab === 'foundation' && <FoundationDashboard onNavigate={setActiveTab} />}
        {activeTab === 'health' && <SystemHealth />}
        {activeTab === 'gallery' && <UIComponentsGallery />}
      </AppLayout>
    </ThemeProvider>
  );
};

export default App;
