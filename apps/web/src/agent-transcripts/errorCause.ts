import type { ConversationErrorCause } from '../agent-conversation-model';

const ERROR_CAUSES: readonly (readonly [RegExp, ConversationErrorCause])[] = [
	// The request never got through, whatever numbers its address holds, or its connection closed with
	// no answer, as `Get "https://…": unexpected EOF`.
	[
		/dial tcp|": (?:unexpected )?eof\b|no such host|connectex|wsa(?:send|recv)|i\/o timeout|tls handshake|proxyconnect|error sending request|request failed: post|network (?:error|issue)|connection (?:error|refused|reset)|unable to connect|fetch failed|context deadline exceeded|client\.timeout|\be(?:ai_again|connrefused|connreset|notfound|timedout)\b/iu,
		'network',
	],
	[
		/usage limit|rate.?limit|hit your limit|limit reached|quota|too many requests|resource_exhausted/iu,
		'usage-limit',
	],
	[
		/too long|context.(?:length|window)|maximum context|too many tokens|maximum number of tokens/iu,
		'too-long',
	],
	[
		/billing|credit balance|payment|subscription|not allowed for (?:this|your) org|not eligible|api key not valid|invalid api key|permission_denied/iu,
		'account',
	],
	[
		/log ?in again|sign.?in|re-?authenticat|unauth(?:ori[sz]|enticat)ed|token (?:has )?expired|\b401\b/iu,
		'sign-in',
	],
	[
		/overloaded|server error|internal error|service unavailable|stream disconnected|\b5\d\d\b/iu,
		'server',
	],
];

/** What an error an Agent told only in its own words was, by the words it uses. */
export function errorCause(text: string): ConversationErrorCause {
	const head = text.slice(0, 500);
	for (const [pattern, cause] of ERROR_CAUSES) if (pattern.test(head)) return cause;
	return 'other';
}
