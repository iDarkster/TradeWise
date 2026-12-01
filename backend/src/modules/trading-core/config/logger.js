import { getLogger } from '../context.js';

/**
 * Logger adapter.
 *
 * The source project used pino directly. The host application only logs with
 * `console`, so this adapter delegates to the logger injected through the
 * module context when one is provided and falls back to `console` otherwise.
 * The shape stays pino-compatible because the ported code calls
 * `logger.info(object, message)` and `logger.error({ err, ... }, message)`.
 */

const LEVELS = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'];

function consoleFor(level) {
  if (level === 'trace' || level === 'debug') return console.debug.bind(console);
  if (level === 'info') return console.info.bind(console);
  if (level === 'warn') return console.warn.bind(console);
  return console.error.bind(console);
}

function emit(level, args) {
  const injected = getLogger();
  const method = injected && typeof injected[level] === 'function' ? injected[level] : null;

  if (method) {
    method.apply(injected, args);
    return;
  }

  const write = consoleFor(level);
  write(...args);
}

const logger = {};
for (const level of LEVELS) {
  logger[level] = (...args) => emit(level, args);
}

/**
 * pino's `child()` returns a logger with bound fields. The ported code only
 * uses it in the market scheduler, which is not part of this phase, but the
 * shim keeps the API honest: the child simply forwards its fields.
 */
logger.child = (bindings) => {
  const child = {};
  for (const level of LEVELS) {
    child[level] = (...args) => emit(level, [bindings, ...args]);
  }
  child.child = logger.child;
  return child;
};

export { logger };
