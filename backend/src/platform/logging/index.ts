/**
 * The server log of every API of the platform (Cloud Run → Cloud Logging). In main.ts:
 *
 *   const logger = new AppLogger(loggingOptions('kadry-api'));
 *   logProcessFailures(logger);
 *   const app = await NestFactory.create(AppModule, { logger });
 *   app.use(requestLogger(logger));          // before the other middleware
 *
 * LOG_FORMAT=json|pretty, LOG_LEVEL=debug|log|warn|error. The messages are English; personal data and secrets
 * are masked (redact.ts) — still, a log line names an account by its id, never by its email.
 */
export { AppLogger, loggingOptions, type LoggingOptions, type Severity } from './app-logger.js';
export { logProcessFailures } from './process.js';
export { redact, safePath } from './redact.js';
export { requestContext, parseTrace, type RequestContext } from './request-context.js';
export { requestLogger, routeOf, type RequestLogOptions } from './request-logger.js';
export { logServerError } from './server-error.js';
