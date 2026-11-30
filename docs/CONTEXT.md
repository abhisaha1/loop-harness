# Context budget
Initial prompt builder uses a conservative character heuristic (three UTF-16 units per estimated token), not a tokenizer or provider hard limit. Prioritizes objective, instructions, handoff, then learning. Truncation is reported. Adapter tool-result and subsequent-call budgets and integration remain pending.
