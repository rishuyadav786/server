import { config } from 'dotenv';

// override: true — without it, dotenv silently skips any var that's already
// set in the shell (e.g. a system-wide AWS_REGION from the AWS CLI), so
// server/.env would lose to values the developer never meant to use here.
//
// This must run — and finish — before anything below imports ./app.js.
// A static `import` of ./app.js would be hoisted and evaluated before this
// call ever executes (ES modules evaluate static imports before the
// importing module's own top-level statements), so claude.js would read
// process.env before dotenv populated it. The dynamic import() below is not
// hoisted, so it genuinely runs after config().
config({ override: true });

const { createApp } = await import('./app.js');

const PORT = Number(process.env.PORT) || 3000;

if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
  console.warn(
    '[rishubot-server] No ANTHROPIC_API_KEY set — copy server/.env.example to server/.env and add your key, ' +
      'or run `ant auth login`. Chat requests will fail until then.',
  );
}

const app = createApp();
app.listen(PORT, () => {
  console.log(`rishubot backend listening on http://localhost:${PORT}`);
});
