import { screenText, type AgentScreen } from '../../agent-conversation-model';
import type { WorkbenchClientBuild } from '../types/workbench-client-build';

const NEW_ISSUE_URL = 'https://github.com/i-need-token/orchbee/issues/new';
const SYSTEMS: Readonly<Record<WorkbenchClientBuild['system'], string>> = {
	linux: 'Linux',
	macos: 'macOS',
	windows: 'Windows',
};

function windowLine(build: WorkbenchClientBuild | undefined): string {
	if (build === undefined) return 'Orchbee';
	const { distribution, system, version } = build;
	const kind = distribution === 'release' ? '' : `, ${distribution} build`;
	return `Orchbee ${version ?? '(unknown version)'}${kind}, on ${SYSTEMS[system]}`;
}

/**
 * What a person puts into an issue about a screen of `agent`'s that its conversation cannot read, in
 * English as the project's issues are: the versions, the terminal's size and what the screen shows.
 */
export function agentScreenReport(
	agent: string,
	{ rows, size, version }: AgentScreen,
	build: WorkbenchClientBuild | undefined,
): string {
	const text = screenText(rows).trimEnd();
	const runs = [...text.matchAll(/`+/gu)].map(([run]) => run.length);
	// Longer than any the screen shows, which would end the block.
	const fence = '`'.repeat(Math.max(3, ...runs.map((length) => length + 1)));
	return [
		`- ${windowLine(build)}`,
		`- ${agent} ${version ?? '(unknown version)'}`,
		...(size === null ? [] : [`- Terminal of ${size.columns} columns and ${size.rows} rows`]),
		'',
		`${fence}text`,
		text,
		fence,
		'',
	].join('\n');
}

/**
 * The page of a new issue for that report, which the person pastes there themselves. Opening an
 * address already sends it, so it holds the same words whatever the screen shows.
 */
export function agentScreenIssueUrl(agent: string): string {
	const url = new URL(NEW_ISSUE_URL);
	url.searchParams.set('title', `Conversation view: a screen of ${agent} that isn’t supported yet`);
	url.searchParams.set(
		'body',
		'Paste here what Orchbee copied, and take out anything private before you submit it.',
	);
	return url.href;
}
