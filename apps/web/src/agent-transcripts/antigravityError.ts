import type { ConversationErrorCause } from '../agent-conversation-model';
import { errorCause } from './errorCause';

/** What Antigravity CLI puts before the error of its model's service, in its record and on its screen. */
const PREFIX =
	/^(?:API error \(attempt \d+\)|agent executor error): (?:generating and executing: )?/u;
/** A try of a request that agy makes again unless it gave up or the person stopped it. */
const TRY = /^API error \(attempt \d+\): /u;
/** The error of its model's service, as agy writes one. */
const SERVICE = /\bError (\d{3}), Message: (.*?), Status: ([^,]*), Details: .*$/su;
/** In how long a used-up quota is back, such as 3h12m5s. */
const RESETS =
	/\b(?:resets?|retry) (?:after|in) (?:(\d{1,3})d)?(?:(\d{1,4})h)?(?:(\d{1,4})m)?(?:(\d{1,6}(?:\.\d{1,9})?)s)?/iu;

const SECONDS = [86_400, 3_600, 60, 1] as const;

/** An error of Antigravity CLI's, read out of the words it writes it in. */
export interface AntigravityError {
	readonly cause: ConversationErrorCause;
	/** How long after the error a used-up quota is back, in milliseconds; null where it does not say. */
	readonly resetsAfter: number | null;
	/** Whether it is of one try at a request that agy goes on to make again. */
	readonly tried: boolean;
	/** What the service said, or all agy wrote but for what only names its own parts. */
	readonly words: string;
}

function resetTime(text: string): number | null {
	const match = RESETS.exec(text);
	if (match === null) return null;
	let seconds = 0;
	SECONDS.forEach((unit, index) => {
		seconds += Number(match[index + 1] ?? 0) * unit;
	});
	return seconds === 0 ? null : Math.ceil(seconds) * 1000;
}

/** Reads an error as Antigravity CLI writes it into its record, or shows it on its screen. */
export function antigravityError(text: string): AntigravityError {
	const service = SERVICE.exec(text);
	const [, code = '', message = '', status = ''] = service ?? [];
	const words =
		message.trim() === ''
			? text.replace(PREFIX, '').trim()
			: `${message.trim()} (${[code, status.trim()].filter((part) => part !== '').join(' ')})`;
	return {
		cause: errorCause(service === null ? text : `${code} ${status} ${message}`),
		resetsAfter: resetTime(text),
		tried: TRY.test(text),
		words: words === '' ? text : words,
	};
}
