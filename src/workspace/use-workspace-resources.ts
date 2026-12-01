import { useEffect, useState } from 'react';
import {
  listExecutorCapabilities,
  listExecutorSecrets,
  listSkills,
  type ExecutorCapability,
  type SkillSummary,
} from './api';

export function useWorkspaceResources(
  setMessage: (message: string) => void,
  settingsOpen: boolean,
) {
  const [skills, setSkills] = useState<SkillSummary[]>([]);
  const [capabilities, setCapabilities] = useState<ExecutorCapability[]>([]);
  const [executorSecrets, setExecutorSecrets] = useState<string[]>([]);

  async function refreshSkills() {
    setSkills(await listSkills());
  }

  useEffect(() => {
    void refreshSkills().catch(() => setMessage('Skill library unavailable'));
  }, []);

  useEffect(() => {
    if (settingsOpen) return;
    void Promise.all([listExecutorCapabilities(), listExecutorSecrets()])
      .then(([available, secrets]) => {
        setCapabilities(available);
        setExecutorSecrets(secrets);
      })
      .catch(() => setMessage('Executor settings unavailable'));
  }, [settingsOpen]);

  return { skills, capabilities, executorSecrets, refreshSkills };
}
