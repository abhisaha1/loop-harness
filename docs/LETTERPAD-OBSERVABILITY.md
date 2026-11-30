# Letterpad Newsroom read-only observability

The Newsroom worker in `letterpad/newsroom` stores its private SQLite state in
`data/newsroom.sqlite` by default (or `NEWSROOM_DB`). The `stories` table
records account, source, story status, draft ID and public URL. Loop Harness
reads **only those metadata columns**, not the private article payload.

On the Pi, mount the same named Newsroom volume read-only into the Loop Harness
container, for example:

```sh
docker run --rm -p 127.0.0.1:3000:3000 \
  -v letterpad-newsroom-data:/newsroom-data:ro \
  -e NEWSROOM_LEDGER_PATH=/newsroom-data/newsroom.sqlite \
  ...loop-harness-image...
```

The example is intentionally incomplete; add the existing Loop Harness runtime,
persistent database volume and server configuration. Do not mount the volume
read-write or expose the local API to the public internet. SQLite WAL snapshots
may require the existing `-wal` and `-shm` companion files to be readable.

Read `GET /api/newsroom/stories` for current story states. It returns
`configured:false` when the path is not set and HTTP 503 when the mounted
database cannot be read. **This adapter does not invoke Newsroom, publish posts,
or associate independent story receipts with a particular Loop Harness run.**
A later adapter will connect verified run receipts to the pinned run timeline.
