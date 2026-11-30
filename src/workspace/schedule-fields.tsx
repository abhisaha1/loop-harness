import type { Workflow } from '../../packages/shared/index';
type Schedule = Workflow['schedule'];

export function ScheduleFields({
  schedule,
  change,
}: {
  schedule: Schedule;
  change: (value: Schedule) => void;
}) {
  function select(type: string) {
    if (type === 'daily')
      change({ type, time: '09:00', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    else if (type === 'interval') change({ type, seconds: 3600 });
    else if (type === 'manual' || type === 'continuous') change({ type });
  }
  return (
    <>
      <label>
        Schedule{' '}
        <select
          value={schedule.type}
          className="rounded bg-sidebar p-1"
          onChange={(event) => select(event.target.value)}
        >
          <option value="manual">Manual</option>
          <option value="continuous">Continuous</option>
          <option value="daily">Daily</option>
          <option value="interval">Interval</option>
          {schedule.type === 'cron' && (
            <option value="cron" disabled>
              Cron
            </option>
          )}
        </select>
      </label>
      {schedule.type === 'daily' && (
        <>
          <label>
            Time{' '}
            <input
              className="rounded bg-sidebar p-1"
              type="time"
              value={schedule.time}
              onChange={(event) => change({ ...schedule, time: event.target.value })}
            />
          </label>
          <label>
            Time zone{' '}
            <input
              className="rounded bg-sidebar p-1"
              value={schedule.timezone}
              onChange={(event) => change({ ...schedule, timezone: event.target.value })}
            />
          </label>
        </>
      )}
      {schedule.type === 'interval' && (
        <label>
          Seconds{' '}
          <input
            className="rounded bg-sidebar p-1"
            type="number"
            min="1"
            value={schedule.seconds || ''}
            onChange={(event) => change({ ...schedule, seconds: event.target.valueAsNumber })}
          />
        </label>
      )}
    </>
  );
}
