import type { Workflow } from '../../packages/shared/index';

type Schedule = Workflow['schedule'];

export function nextOccurrence(
  schedule: Schedule,
  after: number,
  previousDue?: number,
): number | null {
  if (schedule.type === 'manual' || schedule.type === 'continuous') return null;
  if (schedule.type === 'interval') return after + schedule.seconds * 1000;
  if (schedule.type === 'cron') throw Error('Cron activation is not supported yet');
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: schedule.timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const days = new Intl.DateTimeFormat('en-CA', {
    timeZone: schedule.timezone,
    dateStyle: 'short',
  });
  const previousDay = previousDue === undefined ? undefined : days.format(previousDue);
  const first = Math.floor(after / 60000) * 60000 + 60000;
  for (let offset = 0; offset < 49 * 60; offset++) {
    const candidate = first + offset * 60000;
    if (clock.format(candidate) === schedule.time && days.format(candidate) !== previousDay)
      return candidate;
  }
  throw Error('Daily schedule could not be resolved');
}
