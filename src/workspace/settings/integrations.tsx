import { useEffect, useState } from 'react';
import { panelClass, settingsRequest } from './api';

type Integration = { name: string; source: string; configured: boolean };

export function IntegrationStatus() {
  const [items, setItems] = useState<Integration[]>([]);
  const [message, setMessage] = useState('');
  useEffect(() => {
    void settingsRequest<Integration[]>('integrations').then(setItems, (error: Error) =>
      setMessage(error.message),
    );
  }, []);
  return (
    <div className={panelClass}>
      <h2 className="font-semibold">Deployment-managed connections</h2>
      <dl className="mt-4 divide-y divide-border">
        {items.map((item) => (
          <div
            key={item.name}
            className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
          >
            <dt>{item.name}</dt>
            <dd className="text-muted">
              {item.configured ? 'Configured' : 'Unavailable'} · {item.source}
            </dd>
          </div>
        ))}
      </dl>
      <p role="status" className="text-sm text-muted">
        {message}
      </p>
    </div>
  );
}
