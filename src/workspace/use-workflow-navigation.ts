import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import type { SavedWorkflow } from './api';

type Props = {
  saved: SavedWorkflow[];
  setSaved: Dispatch<SetStateAction<SavedWorkflow[]>>;
  load: (item: SavedWorkflow, navigate?: boolean) => void;
  empty: (navigate?: boolean) => void;
  reset: () => void;
  setMessage: Dispatch<SetStateAction<string>>;
};

export function useWorkflowNavigation(props: Props) {
  const saved = useRef(props.saved);
  const load = useRef(props.load);
  const empty = useRef(props.empty);
  const reset = useRef(props.reset);
  saved.current = props.saved;
  load.current = props.load;
  empty.current = props.empty;
  reset.current = props.reset;

  useEffect(() => {
    function selectFromUrl() {
      const path = window.location.pathname;
      if (path === '/workflows/new') return empty.current(false);
      if (path === '/') return reset.current();
      const match = path.match(/^\/workflows\/([a-f0-9-]{36})$/i);
      const item = match && saved.current.find((entry) => entry.graph.id === match[1]);
      if (item) load.current(item, false);
    }
    function onNavigate(event: PopStateEvent) {
      if (event.state?.returningFromSettings) {
        const state = { ...event.state };
        delete state.returningFromSettings;
        window.history.replaceState(state, '');
        return;
      }
      selectFromUrl();
    }
    window.addEventListener('popstate', onNavigate);
    fetch('/api/workflows?trash=include')
      .then(async (response) => {
        if (!response.ok) throw Error('API unavailable');
        const items: SavedWorkflow[] = await response.json();
        saved.current = items;
        props.setSaved(items);
        selectFromUrl();
      })
      .catch(() => props.setMessage('Workflow API unavailable'));
    return () => window.removeEventListener('popstate', onNavigate);
  }, []);
}
