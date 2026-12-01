import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { PromptSettings } from './prompts';
import { ProviderSettings } from './providers';
import { CredentialSettings } from './credentials';
import { McpIntegrations } from './mcp-integrations';
import { IntegrationStatus } from './integrations';

const sections = ['Prompts', 'Providers', 'Credentials', 'Integrations'] as const;
type Section = (typeof sections)[number];

export default function SettingsPage({ close }: { close: () => void }) {
  const [section, setSection] = useState<Section>('Prompts');
  return (
    <main className="h-dvh overflow-y-auto bg-background text-foreground">
      <header className="border-b border-border bg-sidebar">
        <div className="mx-auto flex max-w-6xl items-center gap-5 px-4 py-4 sm:px-7">
          <Button variant="ghost" size="sm" onClick={close}>
            <ArrowLeft size={16} /> Workflows
          </Button>
          <h1 className="border-l border-border pl-5 text-lg font-semibold">Settings</h1>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-5 sm:px-7 md:grid-cols-[170px_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="flex flex-wrap gap-1 md:flex-col">
          {sections.map((name) => (
            <Button
              key={name}
              variant={name === section ? 'secondary' : 'ghost'}
              className="justify-start"
              aria-current={name === section ? 'page' : undefined}
              onClick={() => setSection(name)}
            >
              {name}
            </Button>
          ))}
        </nav>
        <section aria-label={section} className="min-w-0">
          {section === 'Prompts' && <PromptSettings />}
          {section === 'Providers' && <ProviderSettings />}
          {section === 'Credentials' && <CredentialSettings />}
          {section === 'Integrations' && (
            <div className="space-y-4">
              <McpIntegrations />
              <IntegrationStatus />
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
