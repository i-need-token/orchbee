import { type IntlShape, usagePageMessages } from '@orchbee/i18n';

import type { ShownUsage } from '../hooks/useShownUsage';
import { dayStart, MINUTES_A_DAY } from '../model/usage-clock';
import { stepEnd, type UsageMoment } from '../model/usage-range';
import type { UsageDimension, UsageMember, UsageTable } from '../model/usage-table';
import { formatNames } from './formatNames';
import { formatDay, formatDays, formatSpan } from './time-format';
import { formatTokens } from './usage-format';

/**
 * What the numbers are compared with, and what they leave out. When the records begin is only known
 * once they are `complete`.
 */
export function usageNotes(
	intl: IntlShape,
	{ before, filters, span, time, view }: ShownUsage,
	table: UsageTable,
	{ first, now }: UsageMoment,
	complete: boolean,
	nameOf: (dimension: UsageDimension, member: UsageMember) => string,
): readonly string[] {
	const notes: string[] = [];
	if (view.total.requests === 0) return notes;
	if (before !== null) {
		const running = span.to > stepEnd(now);
		notes.push(
			intl.formatMessage(usagePageMessages.noteCompared, {
				running: String(running),
				time: running ? formatDays(intl, before.span, now) : formatSpan(intl, before.span, now),
			}),
		);
	}
	const everything = time.kind === 'preset' && time.preset === 'all';
	if (complete && !everything && span.from < first - MINUTES_A_DAY) {
		notes.push(
			intl.formatMessage(usagePageMessages.noteFirst, { day: formatDay(intl, first, now) }),
		);
	}
	const unpriced = view.shares.model.filter(
		({ member, sums }) => sums.unpriced > 0 && filters.model?.has(member.key) !== false,
	);
	if (view.total.unpriced > 0) {
		notes.push(
			intl.formatMessage(usagePageMessages.noteUnpriced, {
				amount: formatTokens(intl, view.total.unpriced),
				models: formatNames(
					intl,
					unpriced.map(({ member }) => nameOf('model', member)),
				),
			}),
		);
	}
	// The latest day of each Agent holds for all machines that it deleted records on.
	const missing = new Map<number, number>();
	const counted = (dimension: 'agent' | 'machine', place: number): boolean =>
		filters[dimension]?.has(table.members[dimension][place]?.key ?? '') !== false;
	for (const { agent, before: until, machine } of table.missing) {
		if (until <= Math.max(span.from, first)) continue;
		if (!counted('agent', agent) || !counted('machine', machine)) continue;
		missing.set(agent, Math.max(until, missing.get(agent) ?? 0));
	}
	for (const [agent, until] of missing) {
		const member = table.members.agent[agent];
		if (member === undefined) continue;
		notes.push(
			intl.formatMessage(usagePageMessages.noteMissing, {
				agent: nameOf('agent', member),
				day: formatDay(intl, dayStart(until), now),
			}),
		);
	}
	return notes;
}
