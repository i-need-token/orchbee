import type { ConversationEarlier } from '../../../../../../../agent-conversation-view-ports';
import { markdownWords } from '../../../../../utils/conversation-format';

/** How much of what was said last a row holds, in characters: more than any row shows. */
const SAID_LENGTH = 240;

/** A conversation as its row tells of it and as a search finds it. */
export interface EarlierEntry {
	readonly conversation: ConversationEarlier;
	/** What was said there last, as plain words in one line; null where nothing can be told. */
	readonly said: { readonly by: 'agent' | 'person'; readonly text: string } | null;
	/** Its title and the last exchange in it, in lower case. */
	readonly searched: string;
}

/** The days a group of conversations was last active on, counted back from today. */
export type EarlierDays = 'month' | 'older' | 'today' | 'week' | 'yesterday';

export interface EarlierGroup {
	readonly days: EarlierDays;
	readonly entries: readonly EarlierEntry[];
}

const DAYS = ['today', 'yesterday', 'week', 'month', 'older'] as const;

function saidLast(answer: string, message: string): EarlierEntry['said'] {
	if (answer !== '') return { by: 'agent', text: answer.slice(0, SAID_LENGTH) };
	return message === '' ? null : { by: 'person', text: message.slice(0, SAID_LENGTH) };
}

export function earlierEntry(conversation: ConversationEarlier): EarlierEntry {
	const { last, title } = conversation;
	const answer = markdownWords(last?.answer ?? '');
	const message = (last?.message ?? '').replace(/\s+/gu, ' ').trim();
	return {
		conversation,
		said: saidLast(answer, message),
		searched: `${title ?? ''}\n${message}\n${answer}`.toLocaleLowerCase(),
	};
}

/** The entries that hold every word of `query`, in whatever case and order; all of them for none. */
export function matchingEntries(
	entries: readonly EarlierEntry[],
	query: string,
): readonly EarlierEntry[] {
	const words = query
		.toLocaleLowerCase()
		.split(/\s+/u)
		.filter((word) => word !== '');
	return words.length === 0
		? entries
		: entries.filter(({ searched }) => words.every((word) => searched.includes(word)));
}

/**
 * The entries by the days they were last active on in the person's own calendar, `now` being today;
 * days without any are left out.
 */
export function groupedByDays(
	entries: readonly EarlierEntry[],
	now: number,
): readonly EarlierGroup[] {
	const daysAgo = (count: number): number => {
		const day = new Date(now);
		day.setHours(0, 0, 0, 0);
		// By the calendar, as a day in which the clocks change is no 24 hours long.
		return day.setDate(day.getDate() - count);
	};
	const since = { month: daysAgo(30), today: daysAgo(0), week: daysAgo(7), yesterday: daysAgo(1) };
	const daysOf = (time: number): EarlierDays => {
		if (time >= since.today) return 'today';
		if (time >= since.yesterday) return 'yesterday';
		if (time >= since.week) return 'week';
		return time >= since.month ? 'month' : 'older';
	};
	return DAYS.map((days) => ({
		days,
		entries: entries.filter(({ conversation }) => daysOf(conversation.lastActive) === days),
	})).filter((group) => group.entries.length > 0);
}
