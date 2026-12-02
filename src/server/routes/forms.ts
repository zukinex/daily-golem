import { Hono } from 'hono';

// No custom forms yet. Kept as a mounted (empty) router so
// src/server/index.ts stays unchanged if a form is added later.
export const forms = new Hono();
