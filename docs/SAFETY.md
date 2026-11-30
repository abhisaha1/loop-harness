# Action ledger
Durable intent precedes action. Existing intent is ambiguous and must never be automatically replayed. Completed keys are deduplicated and payload changes rejected. Caller must enforce authorization and unique execution ownership. External actions remain disabled; pause/resume/cancel/retry orchestration still pending.
