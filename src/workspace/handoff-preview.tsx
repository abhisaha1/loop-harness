import type { HandoffPreview } from '../handoff/recorded';

export function HandoffSample({ preview }: { preview: HandoffPreview }) {
  return (
    <div className="space-y-2 rounded border border-border p-3" aria-live="polite">
      <p className="font-medium">Recorded sample · {preview.source}</p>
      {preview.sample && (
        <details>
          <summary className="cursor-pointer text-muted">Source excerpt</summary>
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words">
            {preview.sample}
          </pre>
        </details>
      )}
      {preview.error && <p className="text-red-300">{preview.error}</p>}
      {preview.mapped && (
        <>
          <p className="text-muted">Values passed to the next step</p>
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words">
            {preview.mapped}
          </pre>
        </>
      )}
      {preview.evidence && (
        <details>
          <summary className="cursor-pointer text-muted">Source evidence</summary>
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words">
            {preview.evidence}
          </pre>
        </details>
      )}
    </div>
  );
}
