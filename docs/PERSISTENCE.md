# Persistence
Node 22.13+ built-in SQLite with WAL and foreign keys. Migration 001 runs transactionally once. Records are keyed by workflow and record ID. Payloads are JSON; detailed relational graph constraints and typed repositories remain to be implemented. Restart/isolation test added, not yet executed.
