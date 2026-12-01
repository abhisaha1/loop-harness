# Workflow improvements

Open **Activity → Improvements** on a successful, failed, or blocked run of the
active workflow version. **Analyze this run** generates a proposal and cites
recorded evidence. The active workflow is untouched until you apply a tested
change.

## Changes you can review

- Insert, split, move, or remove supported steps and pin a handoff to an
  immediately preceding step.
- Attach an installed skill or draft an append or replacement revision of an
  attached skill. A revision belongs to its agent step and is saved with the
  workflow version. The installed skill and its tool requirements are preserved.
- Insert or switch to a configured connector action or edit its declared
  settings. Missing integrations and additional access appear as requirements
  for the operator. New access and external writes require separate authorization.
- Convert a terminal JSON report to Markdown. Confirm any external consumer can
  accept the new format before applying. Learning suggestions embedded in JSON
  are still available through JSON artifacts.

## Testing and applying

Choose a separate successful run of the same version as the regression case.
Optionally set text inputs for each case. The workflow's configured evaluation
input is used for empty fields. Replay runs the baseline and proposed workflow
with the same inputs and rubric within each case. The comparison shows pass
status, score, and step count. The candidate must fix or improve the selected
case and preserve the known-good case before **Apply tested change** is enabled.

Replay uses temporary artifacts and recorded data from supported connectors.
Current coverage includes text agents, installed skills without live tools,
conditions, local actions, recorded Google report snapshots, and Search
opportunity. A Google snapshot must match the connector inputs that read it.
Steps requiring live browser tools, scripts, secrets, timers, Codex CLI, or
external writes report missing replay coverage. Replay never invokes those
capabilities. Model calls use the configured providers.

Automatic evolution is configured separately under **Evolution settings** and
still requires an eligible text-only workflow. Existing recorded reviews can be
loaded, and applying a change requires a passing replay of the current proposal.

When a proposal cannot be replayed, **Save draft copy** creates a separate
manual workflow for inspection and deliberate testing. It leaves the original
workflow and schedule intact.

## Review context

Review analysis prioritizes the affected step and adjacent handoffs, deduplicates
recorded excerpts, and limits the evidence sent to the reviewer. To summarize
larger cases, select an existing connection for **Context summarizer** under
**Settings → Providers**. The optional model receives selected excerpts only
when their serialized size exceeds 12,000 characters. Its notes point to
original excerpts the reviewer can cite. Cached notes expire after seven days
and are tied to the run, evidence, summarization prompt, and connection. If
summarization fails, review continues with bounded original excerpts.

Replay judgments receive the final output once and a short trace of
intermediate steps. Replay execution still uses the configured agent provider
for each workflow variant.
