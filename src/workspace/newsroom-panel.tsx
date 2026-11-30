import { useEffect, useState } from 'react';
import type { NewsroomStory } from '../integrations/newsroom-ledger';

export function NewsroomPanel() {
  const [stories, setStories] = useState<NewsroomStory[]>([]);
  const [message, setMessage] = useState('Loading Newsroom receipts…');
  useEffect(() => {
    fetch('/api/newsroom/stories')
      .then(async (response) => {
        if (!response.ok) throw Error('Read-only ledger unavailable');
        const result = await response.json();
        if (!result.configured) {
          setMessage('Mount Newsroom SQLite read-only to see real Letterpad receipts.');
          return;
        }
        setStories(result.stories);
        setMessage(result.stories.length ? '' : 'Newsroom ledger has no recorded stories.');
      })
      .catch(() => setMessage('Read-only Newsroom ledger unavailable'));
  }, []);
  return (
    <section className="space-y-2 border-b border-border px-5 py-3 text-xs">
      <div className="font-medium text-foreground">Letterpad Newsroom · read-only</div>
      {message && <p className="text-muted">{message}</p>}
      {stories.slice(0, 10).map((story) => (
        <div key={story.id} className="border-t border-border pt-2">
          <div className="font-medium">{story.title}</div>
          <div className="mt-1 text-muted">
            {story.account} · {story.state} · {new Date(story.createdAt).toLocaleString()}
          </div>
          {story.draftId && <div className="text-muted">Draft ID: {story.draftId}</div>}
          {story.publishedUrl && (
            <a
              href={story.publishedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline"
            >
              Published post
            </a>
          )}
        </div>
      ))}
    </section>
  );
}
