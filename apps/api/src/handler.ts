import { createApp } from './create-app';

// The Express app without a port listener, for serverless hosts (bundled by tsup.vercel.config.ts).
export default createApp();
