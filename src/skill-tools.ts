import type { AgentNode } from './engine';

export function applySkillRevision(content: string, revision?: AgentNode['skillRevision']) {
  if (!revision) return content;
  if (revision.mode === 'append')
    return (
      'Workflow-specific skill instructions:\n' +
      revision.instructions +
      '\n\nInstalled skill reference:\n' +
      content
    );
  const header = content.match(/^\s*---\s*\n[\s\S]*?\n---(?:\s*\n|$)/)?.[0] ?? '';
  return header + revision.instructions;
}

export function declaredSkillTools(content: string): string[] {
  const frontmatter = content.match(/^\s*---\s*\n([\s\S]*?)\n---(?:\s*\n|$)/)?.[1] ?? '';
  const declaration = frontmatter.match(/^allowed-tools:\s*(.+)$/m)?.[1];
  if (!declaration) return [];
  return [
    ...new Set(
      declaration
        .split(',')
        .map((item) => item.trim().replace(/\s*\(.*$/, ''))
        .filter((name) => /^[A-Za-z0-9_-]{1,80}$/.test(name)),
    ),
  ];
}

export function missingSkillTools(content: string, availableTools: string[]): string[] {
  return declaredSkillTools(content).filter((name) => !availableTools.includes(name));
}

export function skillToolBlocker(content: string, availableTools: string[]): string | undefined {
  const missing = missingSkillTools(content, availableTools);
  return missing.length
    ? 'Selected skill requires tool(s): ' +
        missing.join(', ') +
        '. Grant a capability that provides them and save the workflow.'
    : undefined;
}
