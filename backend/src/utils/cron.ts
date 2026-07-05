import parser from 'cron-parser';

export function isValidCron(expression: string): boolean {
  try {
    parser.parseExpression(expression);
    return true;
  } catch {
    return false;
  }
}

/** Returns the next fire time strictly after `from`. */
export function nextCronFireTime(expression: string, from: Date, timezone = 'UTC'): Date {
  const interval = parser.parseExpression(expression, { currentDate: from, tz: timezone });
  return interval.next().toDate();
}
