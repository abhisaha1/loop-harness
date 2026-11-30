# MCP tool authorization
Initial transport-independent gateway validates input and derives workflow scope from hashed bearer credentials, never caller input. Explicit per-tool grants. Mutation proposals are requests, not direct edits. This is not yet an MCP protocol server: transport, token lifecycle, handler wiring, bounded outputs and integration tests remain pending. Do not expose publicly.
