type Fields = Record<string, unknown>;

function line(level: string, msg: string, fields?: Fields) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg,
    ...fields,
  };
  // Structured JSON to stdout/stderr — pipe into whatever log aggregator
  // you like (CloudWatch, Loki, ELK) without touching application code.
  const stream = level === 'error' ? console.error : console.log;
  stream(JSON.stringify(entry));
}

export const logger = {
  info: (msg: string, fields?: Fields) => line('info', msg, fields),
  warn: (msg: string, fields?: Fields) => line('warn', msg, fields),
  error: (msg: string, fields?: Fields) => line('error', msg, fields),
  debug: (msg: string, fields?: Fields) => {
    if (process.env.LOG_LEVEL === 'debug') line('debug', msg, fields);
  },
};
