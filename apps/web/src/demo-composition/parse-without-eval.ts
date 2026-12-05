import { z } from 'zod';

// A website's policy forbids running generated code, so Zod parses without compiling either way.
// Saying so before any schema exists skips the probe that the page's console reports as a policy
// violation; the entry imports this module first, ahead of every module that builds a schema.
z.config({ jitless: true });
