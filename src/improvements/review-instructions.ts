export const improvementOperations = [
  'Choose the smallest change that addresses the observed cause. Prefer a workflow, skill, handoff, or connector change when the evidence points to those resources.',
  'Use {kind:"split_step",step,firstStep,firstInstructions,remainingInstructions} to separate one agent into two. The existing step keeps its artifact, skill and access. Use {kind:"move_step",step,before} to move a linear step without external writes.',
  'Use {kind:"change_handoff",step,from,instructions?} to select one direct predecessor’s outputs as the downstream agent’s input.',
  'Use {kind:"revise_skill",step,mode:"append"|"replace",instructions} for a workflow-specific revision of the attached installed skill. Preserve required tool grants. Use configure_agents with a skill ID to attach an installed skill.',
  'Use {kind:"configure_action",step,input:{...}} to change listed editable inputs. Use {kind:"switch_action",step,action,input:{...}} to switch to a configured connector, or {kind:"add_action",step,before?,after?,action,input:{...}} to insert one. Match the available action IDs and input fields exactly.',
  'If a fix needs a missing integration, credential, tool grant, or external write permission, use {kind:"request_access",resource:"integration"|"credential"|"capability"|"external_write",id} with the known resource ID. Explain what the operator must configure or approve. Never invent credentials or install a connector.',
  'Use {kind:"markdown_report",step,instructions} only for a terminal report intended for people. Preserve required facts, links, and evidence in the new Markdown instructions. Keep structured outputs when consumed by other steps. Ask for approval before changing any external consumer. ',
  'Raise a budget only when the evidence supports an increase after considering less tool work or smaller outputs.',
].join(' ');
