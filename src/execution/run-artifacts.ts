import { agentArtifactContext } from '../agent-artifact';
import { handoffArtifactLimit } from '../handoff/source';

export function runArtifactReader(
  find: (id: string) => { metadata: Record<string, unknown>; bytes: Buffer } | undefined,
  runId: string,
) {
  return (ids: string[], mode?: 'handoff') =>
    ids.flatMap((id) => {
      const artifact = find(id);
      if (!artifact || artifact.metadata.run !== runId) return [];
      if (mode === 'handoff' && artifact.bytes.length > handoffArtifactLimit) return [];
      const text = artifact.bytes.toString('utf8');
      return [
        {
          name: String(artifact.metadata.name),
          content:
            mode === 'handoff' ? text : agentArtifactContext(String(artifact.metadata.media), text),
        },
      ];
    });
}
