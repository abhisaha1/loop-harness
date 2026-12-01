import { useEffect, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import { setWorkflowTrash, type SavedWorkflow } from './api';

export function WorkflowTrashDialog({
  item,
  close,
  changed,
}: {
  item: SavedWorkflow;
  close: () => void;
  changed: (item: SavedWorkflow) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const action = item.archived ? 'Restore workflow' : 'Delete workflow';
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function submit() {
    setPending(true);
    setError('');
    try {
      changed(await setWorkflowTrash(item, !item.archived));
      close();
    } catch (problem) {
      setError(
        problem instanceof Error ? problem.message : 'Could not change workflow Trash status.',
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      onClose={close}
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
      aria-labelledby="workflow-trash-title"
      className="m-auto w-[min(90vw,28rem)] space-y-4 rounded-xl border border-border bg-background p-5 text-foreground shadow-xl backdrop:bg-black/65"
    >
      <h2 id="workflow-trash-title" className="font-semibold">
        {action}
      </h2>
      <p className="break-words text-sm font-medium">{item.graph.goal}</p>
      <p className="text-sm text-muted">
        {item.archived
          ? 'The workflow will return to your list with its schedule paused.'
          : 'This moves the workflow to Trash and cancels queued runs. Its history and artifacts stay available.'}
      </p>
      {error && (
        <p className="text-sm text-red-300" role="alert">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={pending} onClick={close}>
          Cancel
        </Button>
        <Button
          type="button"
          disabled={pending}
          variant={item.archived ? 'default' : 'secondary'}
          onClick={() => void submit()}
        >
          {pending ? 'Saving…' : action}
        </Button>
      </div>
    </dialog>
  );
}
