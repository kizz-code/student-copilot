// Vercel entrypoint: Vercel's Express support runs the default-exported app as a function, and
// only treats a file as the entrypoint when it imports express itself (hence the import below).
// The app is pre-bundled by `npm run vercel-build` (tsup.vercel.config.ts) because Node cannot
// load the per-file compiled sources directly. src/server.ts stays the entrypoint for local and
// long-running hosts (it listens on a port, warms up models and runs the housekeeping timer).
import 'express';

export { default } from './dist-vercel/handler.js';
