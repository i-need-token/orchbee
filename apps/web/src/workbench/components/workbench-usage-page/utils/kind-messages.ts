import { type MessageDescriptor, usagePageMessages } from '@orchbee/i18n';

import type { UsageCostKind } from '../model/usage-table';

/** What the kinds of tokens are called, and of what was paid for beside them. */
export const KIND_MESSAGES: Readonly<Record<UsageCostKind, MessageDescriptor>> = {
	cacheRead: usagePageMessages.kindCacheRead,
	cacheWrite: usagePageMessages.kindCacheWrite,
	input: usagePageMessages.kindInput,
	other: usagePageMessages.kindOther,
	output: usagePageMessages.kindOutput,
};
