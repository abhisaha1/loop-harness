# Handoffs
Validated SQLite handoffs are scoped by workflow, run and step. The runtime records the step summary and artifact IDs, while next actions and unresolved questions remain empty until a provider emits structured fields. The workflow Activity panel lists recent handoffs; Hermes can read them for its configured workflow. No full transcript is stored.

## Workflow connections

Open the sending step and expand **Handoff** under **Step connections**. A handoff can take data from an agent or connector output and pass named, typed fields to the next agent. Choose **Use handoff**, save the step, then save the workflow version.

| Mode | What the receiving agent gets |
| --- | --- |
| Prior output | The existing summaries and artifact excerpts |
| Mapped fields | The selected output fields copied via JSON pointers in code |
| Fields extracted from text | Literal values extracted by the explicitly configured **Handoff mapper** under **Settings → Providers** |

Choose **Named artifact** for structured output that exceeds the step summary limit. For example, the pointer `/stats/pageview` can supply a numeric field called `page_views` without changing the sender. A response containing only the word `pageview` cannot supply a count. An unavailable or invalid required field blocks the receiver and names the field in the run log. Optional unavailable fields are omitted. An empty pointer copies the whole selected source.

With a finished run selected, **Preview** checks a draft against the recorded output. **Suggest handoff** asks the configured judge to propose a mapping from that output and the receiver’s instructions. A suggestion becomes part of the draft only after you apply it in the editor.

Evolution can propose **Map handoff** from a recorded run. Review the sample, test the candidate against the selected run and a successful regression run, then approve the workflow version. Recorded previews use a single sample. Replay checks the mapping against outputs produced during the candidate execution.
