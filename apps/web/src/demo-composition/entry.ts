import '@orchbee/ui/styles.css';
import '@orchbee/tab-strip/styles.css';

import { z } from 'zod';

import { startDemoRenderer } from './startDemoRenderer';

// A website's policy forbids running generated code, so Zod parses without compiling either way;
// saying so up front skips the probe that the page's console would report as a violation.
z.config({ jitless: true });

startDemoRenderer(window);
