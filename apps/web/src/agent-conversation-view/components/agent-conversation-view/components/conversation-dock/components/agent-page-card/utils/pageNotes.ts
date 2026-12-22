import {
	agentConversationPageMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';

import type { AgentPage } from '../../../../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../../../../agent-conversation-policy';
import { SIGN_IN_TEXTS, SIGN_IN_TROUBLES } from '../constants/sign-in-texts';

/** What a page says of itself or of what its box holds, in Orchbee's words where it has some. */
export interface PageNote {
	readonly text: string;
	/** Whether something is not as the person meant it to be. */
	readonly failed: boolean;
}

export interface PageNotes {
	/** Beside the title: how the last step went, or what the page holds; null for nothing. */
	readonly title: PageNote | null;
	/** Under the box of a form, on what that holds; null for nothing. */
	readonly field: PageNote | null;
}

const messages = agentConversationPageMessages;

type Words = readonly (readonly [RegExp, MessageDescriptor | null])[];

/**
 * What Antigravity CLI says where something is not as the person meant it to be. The edge of its
 * screen may cut any of it, so that each is told by how it starts, or by what is left of its end.
 */
const TROUBLES: Words = [
	...SIGN_IN_TROUBLES,
	[/^Directory does not contain plugin\.json\b/u, messages.noteNoPlugin],
	[/^Directory not found\b/u, messages.noteNoFolder],
	[/^Enter a project name\.$/u, messages.noteNoName],
	[/^Error: directory "/u, messages.noteNoPlugin],
	[/^Error: failed to parse plugin\.json: (.+)$/u, messages.noteBroken],
	[/^Error: plugin is in use by another process\b/u, messages.noteInUse],
	[/^Error: (.+)$/u, messages.noteError],
	[/^Not a directory$|\bis not a (?:directory|folder)$/u, messages.noteNotFolder],
	[/: (?:The system cannot find\b|no such file\b)/u, messages.noteNoFolder],
	[/^(?:CreateFile|GetFileAttributesEx|l?stat|open) /u, messages.noteNoAccess],
];

/** What it says of the box of a form where that holds what it should. */
const FINDINGS: Words = [
	[/^plugin\.json found: (.+?) \(installed\b/u, messages.noteInstalled],
	[/^plugin\.json found: (.+?)(?: — .*)?$/u, messages.noteFound],
	// It has no name for that plugin either.
	[/^plugin\.json found\b/u, null],
];

/** What it says beside the title of a page. */
const STATUSES: Words = [
	[/^"(.+?)" updated from\b/u, messages.noteUpdated],
	[/^(\S+) saved\b/u, messages.noteSaved],
	[/^Created (.+)$/u, messages.noteCreated],
	[/^Saved (.+)$/u, messages.noteStored],
	[/^MCP server (\d+) of (\d+)$/u, messages.noteServer],
	[/^Switch will fork the current conversation on exit$/u, messages.noteFork],
	[/^Workspace and artifact files are left untouched\.$/u, messages.noteRewind],
	[/^updating\.\.\.$/u, messages.noteUpdating],
	...SIGN_IN_TEXTS,
];

/** How much a page holds, which it says beside its title. */
const COUNTS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['file(s) changed', messages.noteFiles],
	['hook type', messages.noteHooks],
	['hook types', messages.noteHooks],
	['skill', messages.noteSkills],
	['skills', messages.noteSkills],
]);

/** What `said` says in the words that fit it, empty for none; null where none of them fits. */
function wordsFor(intl: IntlShape, said: string, table: Words): string | null {
	for (const [says, words] of table) {
		const found = says.exec(said);
		if (found === null) continue;
		if (words === null) return '';
		const [, first = '', total = ''] = found;
		const name = withoutDirectionControls(first).replace(/\.{3}$/u, '…');
		return intl.formatMessage(words, { at: name, name, said: name, total });
	}
	return null;
}

function countText(intl: IntlShape, said: string): string | null {
	const [, count = '', what = ''] = /^(\d+) (.+)$/u.exec(said) ?? [];
	const words = COUNTS.get(what);
	return words === undefined ? null : intl.formatMessage(words, { count: Number(count) });
}

/** One thing a page says, and whether that is about its box; null where Orchbee has no words. */
function worded(intl: IntlShape, said: string): (PageNote & { readonly box: boolean }) | null {
	const trouble = wordsFor(intl, said, TROUBLES);
	if (trouble !== null) return { box: true, failed: true, text: trouble };
	const finding = wordsFor(intl, said, FINDINGS);
	if (finding !== null) return { box: true, failed: false, text: finding };
	const text = wordsFor(intl, said, STATUSES) ?? countText(intl, said);
	return text === null ? null : { box: false, failed: false, text };
}

/** What a page says beside its title and under its box. */
export function pageNotes(intl: IntlShape, { field, note }: AgentPage): PageNotes {
	if (note === null) return { field: null, title: null };
	const form = field?.search === false;
	const whole = worded(intl, note);
	const parts =
		whole === null
			? note.split(' · ').map(
					(said) =>
						worded(intl, said) ?? {
							box: false,
							failed: false,
							text: withoutDirectionControls(said),
						},
				)
			: [whole];
	const told = parts.filter(({ text }) => text !== '');
	const beside = told.filter(({ box }) => !(form && box));
	return {
		field: told.find(({ box }) => form && box) ?? null,
		title:
			beside.length === 0
				? null
				: {
						failed: beside.some(({ failed }) => failed),
						text: beside.map(({ text }) => text).join(' · '),
					},
	};
}
