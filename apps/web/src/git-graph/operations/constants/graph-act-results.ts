import type { ActionResult } from '@orchbee/actions';

export const COMPLETED = { kind: 'completed' } as const satisfies ActionResult<void>;
export const UNCHANGED = { kind: 'unchanged' } as const satisfies ActionResult<void>;
export const CANCELLED = { kind: 'cancelled' } as const satisfies ActionResult<void>;
