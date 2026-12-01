import { useEffect, useState } from 'react';

const isSettings = () => window.location.pathname === '/settings';

export function useSettingsNavigation() {
  const [open, setOpen] = useState(isSettings);
  useEffect(() => {
    const sync = () => setOpen(isSettings());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  function show() {
    window.history.replaceState({ ...window.history.state, returningFromSettings: true }, '');
    window.history.pushState({ settingsFromWorkspace: true }, '', '/settings');
    setOpen(true);
  }
  function close() {
    if (window.history.state?.settingsFromWorkspace) {
      window.history.back();
    } else {
      window.history.replaceState(null, '', '/');
      setOpen(false);
    }
  }
  return { open, show, close };
}
