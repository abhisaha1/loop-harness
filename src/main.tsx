import { createRoot } from 'react-dom/client';
import { useWorkspace } from './workspace/use-workspace';
import { Sidebar } from './workspace/sidebar';
import { WorkspaceHeader } from './workspace/header';
import { WorkflowCanvas } from './workspace/canvas';
import { JobInspector } from './workspace/inspector';
import { ActivityPanel } from './workspace/activity';
import { CreateDialog } from './workspace/create-dialog';
import { SkillsDialog } from './workspace/skills-dialog';
import { ProviderSettingsDialog } from './workspace/provider-settings-dialog';
import '@fontsource-variable/geist';
import '@xyflow/react/dist/style.css';
import './workspace.css';
function App() {
  const state = useWorkspace();
  return (
    <div className="flex h-dvh min-h-[560px] overflow-hidden bg-background text-foreground">
      <Sidebar {...state} />
      <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <WorkspaceHeader {...state} />
        <div className="flex min-h-0 min-w-0 flex-1">
          <WorkflowCanvas {...state} />
          <JobInspector {...state} />
        </div>
        <ActivityPanel {...state} />
      </main>
      <CreateDialog {...state} />
      <SkillsDialog
        open={state.skillsOpen}
        close={() => state.setSkillsOpen(false)}
        skills={state.skills}
        refresh={state.refreshSkills}
      />
      <ProviderSettingsDialog
        open={state.providerSettingsOpen}
        close={() => state.setProviderSettingsOpen(false)}
      />
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
