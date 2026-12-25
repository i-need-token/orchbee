import type { TerminalPresentation } from '../components/workbench-panel-workspace/model/panel-layout-types';
import type { WorkbenchAgentNames } from '../types/workbench-agent-observation';

/** What an Agent row may be named from: its terminal's names as this window holds them. */
export type WorkbenchAgentTitleSource = Pick<
	TerminalPresentation,
	'conversationTitle' | 'creationLabel' | 'customTitle' | 'naturalTask' | 'shownConversation'
>;

/** What the Server reports for the Agent's current terminal incarnation, if it was read. */
type WorkbenchAgentReportedNames = Pick<
	WorkbenchAgentNames,
	'name' | 'reportedTitle' | 'terminalTitle'
>;

const AUTOMATIC_NUMBER = /^\d+$/u;

/**
 * What names an Agent ahead of its provider, by the TUI Agent row's rule: the name a person gave
 * the Agent; then a Panel name a person chose, or else the title an Agent report or Panel metadata
 * gives the terminal; then the title of the conversation the Agent holds; then what the terminal's
 * own title names; then the label the Server gave the terminal at creation. Where the Session sends
 * no title of the conversation, the one this window read as it shows that stands in, which the TUI
 * has none of. A Panel name fixes the title, so later terminal titles leave it be. The terminal's
 * title is the one the Server reports for every terminal, as the TUI reads it, and until that first
 * report the one this window last saw. Blank text, an automatic number and text that only names the
 * provider, as an Agent's idle title does, name nothing, and so does the terminal's title when
 * `terminalTitleNames` is false, for an Agent whose title only reports its state; null leaves the
 * provider alone.
 */
export function resolveWorkbenchAgentTitle(
	{
		conversationTitle,
		creationLabel,
		customTitle,
		naturalTask,
		shownConversation,
	}: WorkbenchAgentTitleSource,
	reported: WorkbenchAgentReportedNames | undefined,
	providerNames: readonly string[],
	terminalTitleNames = true,
): string | null {
	const providerKeys = new Set(providerNames.map(nameKey));
	const terminalTitle =
		reported?.terminalTitle === undefined ? naturalTask : reported.terminalTitle;
	const candidates: ReadonlyArray<readonly [string | null | undefined, boolean]> = [
		[reported?.name, false],
		[customTitle === undefined ? reported?.reportedTitle : customTitle, true],
		[conversationTitle ?? shownConversation?.title, false],
		[terminalTitleNames ? terminalTitle : undefined, false],
		[customTitle === undefined ? creationLabel : undefined, true],
	];
	for (const [candidate, numbered] of candidates) {
		const text = candidate?.trim() ?? '';
		if (text === '' || (numbered && AUTOMATIC_NUMBER.test(text))) continue;
		if (!providerKeys.has(nameKey(text))) return text;
	}
	return null;
}

/** Compares names ignoring case, spacing and punctuation, so `Claude Code` names `claude-code`. */
function nameKey(name: string): string {
	return name.replaceAll(/[^\p{Alphabetic}\p{N}]/gu, '').toLowerCase();
}
