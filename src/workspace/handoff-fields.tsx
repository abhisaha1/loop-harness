import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';

export type DraftField = {
  name: string;
  type: string;
  required: boolean;
  path?: string;
  description?: string;
};
export const emptyField: DraftField = { name: '', type: 'string', required: true };
export const handoffSelect = 'block min-h-9 w-full rounded border border-border bg-sidebar px-2';

export function HandoffFields({
  mode,
  fields,
  setFields,
}: {
  mode: 'fields' | 'extract';
  fields: DraftField[];
  setFields: (fields: DraftField[]) => void;
}) {
  const update = (index: number, patch: Partial<DraftField>) =>
    setFields(
      fields.map((field, position) => (position === index ? { ...field, ...patch } : field)),
    );
  return (
    <>
      {fields.map((field, index) => (
        <fieldset key={index} className="space-y-2 rounded border border-border p-2">
          <legend className="px-1">Field {index + 1}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <label>
              Name
              <Input
                value={field.name}
                onChange={(event) => update(index, { name: event.target.value })}
              />
            </label>
            <label>
              Type
              <select
                className={handoffSelect}
                value={field.type}
                onChange={(event) => update(index, { type: event.target.value })}
              >
                {(mode === 'fields'
                  ? ['string', 'number', 'boolean', 'object', 'array']
                  : ['string', 'number', 'boolean']
                ).map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
            </label>
          </div>
          {mode === 'fields' ? (
            <label className="block">
              JSON pointer
              <Input
                placeholder="/metrics/page_views"
                value={field.path ?? ''}
                onChange={(event) => update(index, { path: event.target.value })}
              />
            </label>
          ) : (
            <label className="block">
              What to extract
              <Input
                value={field.description ?? ''}
                onChange={(event) => update(index, { description: event.target.value })}
              />
            </label>
          )}
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={field.required}
                onChange={(event) => update(index, { required: event.target.checked })}
              />
              Required
            </label>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={fields.length === 1}
              onClick={() => setFields(fields.filter((_, position) => position !== index))}
            >
              Remove field
            </Button>
          </div>
        </fieldset>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={fields.length >= 8}
        onClick={() => setFields([...fields, emptyField])}
      >
        Add field
      </Button>
    </>
  );
}
