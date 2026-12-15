import { HashRouter, Routes, Route } from 'react-router-dom';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import ConnectScreen from './components/ConnectScreen';
import Room from './components/Room';
import SoundsScreen from './components/SoundsScreen';
import SettingsScreen from './components/SettingsScreen';
import WelcomeScreen from './components/WelcomeScreen';
import { useEffect } from 'react';
import { useSettings } from './lib/settings';
import { checkForUpdate } from './lib/update';

export default function App() {
  const settings = useSettings();
  useEffect(() => {
    void checkForUpdate();
  }, []);

  return (
    <TooltipProvider>
      {settings.nickname ? (
        <HashRouter>
          <Routes>
            <Route path="/" element={<ConnectScreen />} />
            <Route path="/Room" element={<Room />} />
            <Route path="/Sounds" element={<SoundsScreen />} />
            <Route path="/Settings" element={<SettingsScreen />} />
          </Routes>
        </HashRouter>
      ) : (
        <WelcomeScreen />
      )}
      <Toaster position="bottom-center" />
    </TooltipProvider>
  );
}
