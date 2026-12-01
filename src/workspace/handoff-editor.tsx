import { previewHandoff } from './handoff-api';
import { useState } from 'react';
import { handoffMapping, type Handoff } from '../../packages/shared/index';
import type { HandoffPreview } from '../handoff/recorded';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { HandoffSample } from './handoff-preview';
import { emptyField, HandoffFields, handoffSelect, type DraftField } from './handoff-fields';

type Props = {
  from: string;
  to: string;
  workflowId?: string;
  runId?: string;
  current?: Handoff;
  onChange: (value: Handoff | undefined) => void;
};

type Mode = Handoff['mode'] | 'default';

export function HandoffEditor({ from, to, workflowId, runId, current, onChange }: Props) {
  const [mode, setMode] = useState<Mode>(current?.mode ?? 'default');
  const [sourceKind, setSourceKind] = useState(current?.source.kind ?? 'summary');
  const [artifact, setArtifact] = useState(
    current?.source.kind === 'artifact' ? current.source.name : '',
  );
  const [fields, setFields] = useState<DraftField[]>(current?.fields ?? [emptyField]);
  const [preview, setPreview] = useState<HandoffPreview>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  function readDraft() {
    const source =
      sourceKind === 'artifact'
        ? { kind: sourceKind, name: artifact.trim() }
        : { kind: sourceKind };
    return handoffMapping.safeParse({
      mode,
      source,
      fields: fields.map(({ name, required, type, path, description }) => ({
        name: name.trim(),
        required,
        type,
        ...(mode === 'fields' ? { path: path ?? '' } : { description: description ?? '' }),
      })),
    });
  }

  function apply() {
    if (mode === 'default') onChange(undefined);
    else {
      const result = readDraft();
      if (!result.success) {
        setMessage(result.error.issues[0].message);
        return;
      }
      onChange(result.data);
    }
    setMessage('Handoff updated. Save the step and workflow to keep it.');
  }

  async function check(suggest: boolean) {
    if (!workflowId || !runId) return;
    let config: Handoff | undefined;
    if (!suggest) {
      const result = readDraft();
      if (!result.success) {
        setMessage(result.error.issues[0].message);
        return;
      }
      config = result.data;
    }
    setBusy(true);
    setPreview(undefined);
    setMessage('');
    try {
      const result = await previewHandoff(workflowId, { from, to, runId, handoff: config });
      const proposed = handoffMapping.safeParse(result.handoff);
      if (suggest && proposed.success) {
        const value = proposed.data;
        setMode(value.mode);
        setSourceKind(value.source.kind);
        setArtifact(value.source.kind === 'artifact' ? value.source.name : '');
        setFields(value.fields);
      }
      if (!result.preview) setMessage('The recorded output did not support a suggested handoff.');
      else setPreview(result.preview);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to preview handoff.');
    } finally {
      setBusy(false);
    }
  }

  function changeDraft(update: () => void) {
    update();
    setPreview(undefined);
    setMessage('');
  }

  return (
    <details className="border-t border-border p-2">
      <summary className="cursor-pointer">Handoff · {current ? 'Mapped' : 'Prior output'}</summary>
      <fieldset disabled={busy} className="space-y-3 pt-3">
        <label className="block">
          What the next step receives
          <select
            className={handoffSelect}
            value={mode}
            onChange={(event) =>
              changeDraft(() => {
                const next = event.target.value as Mode;
                setMode(next);
                if (next === 'extract')
                  setFields((items) =>
                    items.map((item) =>
                      item.type === 'array' || item.type === 'object'
                        ? { ...item, type: 'string' }
                        : item,
                    ),
                  );
              })
            }
          >
            <option value="default">Prior output</option>
            <option value="fields">Mapped fields</option>
            <option value="extract">Fields extracted from text</option>
          </select>
        </label>
        {mode !== 'default' && (
          <>
            <label className="block">
              Source
              <select
                className={handoffSelect}
                value={sourceKind}
                onChange={(event) =>
                  changeDraft(() => setSourceKind(event.target.value as typeof sourceKind))
                }
              >
                <option value="summary">Step output</option>
                <option value="artifact">Named artifact</option>
              </select>
            </label>
            {sourceKind === 'artifact' && (
              <label className="block">
                Artifact name
                <Input
                  value={artifact}
                  onChange={(event) => changeDraft(() => setArtifact(event.target.value))}
                />
              </label>
            )}
            <p className="text-muted">
              {mode === 'fields'
                ? 'Leave the pointer empty to map the whole output. Missing required fields stop the run.'
                : 'Uses the Handoff mapper in Settings. Missing required fields stop the run.'}
            </p>
            <HandoffFields
              mode={mode}
              fields={fields}
              setFields={(items) => changeDraft(() => setFields(items))}
            />
          </>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={apply} disabled={mode === 'default' && !current}>
            Use handoff
          </Button>
          {mode !== 'default' && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!runId}
              onClick={() => void check(false)}
            >
              Preview
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!runId}
            onClick={() => void check(true)}
          >
            Suggest handoff
          </Button>
        </div>
        {!runId && <p className="text-muted">Select a finished run to use its recorded output.</p>}
        {busy && <p role="status">Checking recorded output…</p>}
        {message && <p role="status">{message}</p>}
        {preview && <HandoffSample preview={preview} />}
      </fieldset>
    </details>
  );
}
