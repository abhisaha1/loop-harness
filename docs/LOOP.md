# Loop policy
Pure serializable state machine with default ten iterations and three non-improving iterations. Delay is represented as resumeAt. Quota pause requires explicit operator recovery. JSON round-trip tests are not database restart tests; scheduler and engine integration remain pending.
