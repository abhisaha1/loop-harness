# UI design specification
## Direction
Developer-focused, compact, neutral interface inspired by node editors and execution consoles. Support light and dark themes; dark is the suggested default. Use React Flow, Tailwind and shadcn/ui. Color communicates state, not decoration. Avoid expensive animations on Pi 5.
## Desktop shell
Left navigation: Workflows, Runs, Memory, Artifacts, Models, Settings. Main workspace: workflow title, status, version, iteration, Run/Pause controls and tabs (Canvas, Runs, History, Learnings). Collapsible right inspector; resizable bottom execution panel.
## Canvas
Nodes show job name, short responsibility, adapter/model, status and last duration. Directed edges show routing; loop-back edges visibly distinguish iteration boundaries. Support drag, connect, zoom, fit, auto-layout and keyboard navigation. Selecting a node opens inspector. Provide standalone Run Job without cascading by default.
## Job inspector
Tabs: Overview, Instructions, Context, History. Show provider, token target, timeout, retries, actual/estimated usage, current activity and run controls. Bottom panel tabs: Logs, Handoff, Learnings, Artifacts. Show unknown progress as indeterminate; never fabricate percentage completion.
## Mission control
Workflow list with status, last/next execution, iteration and version. Timeline of runs with timestamps, duration, adapter and outcome. Show quota pauses, failures and pending approvals. Cost panel distinguishes subscription usage, free requests, known paid spend and unknown cost.
## Evolution
Version history with before/after graph diff, added/removed nodes and edges, rationale, proposer, validation result and rollback action. Surface automatic mutations in activity feed.
## Responsive behavior
On narrow screens use list/timeline as primary view, canvas as optional full-screen view, inspector as drawer. Ensure keyboard accessibility, visible focus, readable contrast and status text alongside color.
## Implementation
Issues #20–#24 cover these screens. Use mock data first; connect to persisted state and SSE when available. Virtualize long logs and histories; paginate artifacts and memory. No mandatory external UI services. This is a design specification, not a finished implementation or pixel-exact mockup.
