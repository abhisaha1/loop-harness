import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { useWorkspace } from './workspace/use-workspace';
import { Sidebar } from './workspace/sidebar';
import { WorkspaceHeader } from './workspace/header';
import { WorkflowCanvas } from './workspace/canvas';
import { StepEditor } from './workspace/inspector';
import { ActivityPanel } from './workspace/activity';
import { CreateDialog } from './workspace/create-dialog';
import { SkillsDialog } from './workspace/skills-dialog';
import { useSettingsNavigation } from './workspace/settings/navigation';
import '@fontsource-variable/geist';
import '@xyflow/react/dist/style.css';
import './workspace.css';
const SettingsPage = lazy(() => import('./workspace/settings/page'));

function App() {
  const settings = useSettingsNavigation();
  const state = useWorkspace(settings.open);
  if (settings.open)
    return (
      <Suspense
        fallback={
          <p role="status" className="p-5 text-sm text-muted">
            Loading Settings…
          </p>
        }
      >
        <SettingsPage close={settings.close} />
      </Suspense>
    );
  return (
    <div className="flex h-dvh overflow-hidden bg-background text-foreground">
      <Sidebar {...state} showSettings={settings.show} />
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <WorkspaceHeader {...state} />
        <div className="flex min-h-0 min-w-0 flex-1">
          <WorkflowCanvas {...state} />
          <ActivityPanel {...state} />
        </div>
      </main>
      <StepEditor {...state} />
      <CreateDialog {...state} />
      <SkillsDialog
        open={state.skillsOpen}
        close={() => state.setSkillsOpen(false)}
        skills={state.skills}
        refresh={state.refreshSkills}
      />
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
