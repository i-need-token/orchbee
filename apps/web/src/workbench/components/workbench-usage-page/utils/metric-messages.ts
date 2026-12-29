import { type MessageDescriptor, usagePageMessages } from '@orchbee/i18n';

import type { UsageMetric } from '../model/usage-view';

export const METRIC_MESSAGES: Readonly<Record<UsageMetric, MessageDescriptor>> = {
	'cache-rate': usagePageMessages.metricCacheRate,
	conversations: usagePageMessages.metricConversations,
	cost: usagePageMessages.metricCost,
	requests: usagePageMessages.metricRequests,
	tokens: usagePageMessages.metricTokens,
};
