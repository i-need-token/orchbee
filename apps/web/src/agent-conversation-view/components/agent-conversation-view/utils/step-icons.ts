import type { ProductIconName } from '@orchbee/ui/components';

import type {
	FoldCategory,
	StepCounts,
	StepKind,
	StepPresentation,
} from '../../../../agent-conversation-policy';

const ICONS: Readonly<Record<StepKind, ProductIconName>> = {
	ask: 'question',
	background: 'play',
	change: 'edit',
	find: 'search',
	generate: 'preview',
	image: 'preview',
	list: 'folder',
	message: 'output',
	monitor: 'target',
	plan: 'checklist',
	read: 'eye',
	run: 'terminal',
	schedule: 'bell',
	search: 'search',
	skill: 'book',
	stop: 'stop',
	subagent: 'agent',
	tool: 'tools',
	wait: 'history',
	'web-open': 'globe',
	'web-search': 'globe',
};

const CATEGORY_ICONS: Readonly<Record<FoldCategory, ProductIconName>> = {
	change: ICONS.change,
	message: ICONS.message,
	read: ICONS.read,
	run: ICONS.run,
	search: ICONS.search,
	subagent: ICONS.subagent,
	tool: ICONS.tool,
	wait: ICONS.wait,
	web: ICONS['web-open'],
};

/** The icon of steps summed up in one line: that of the kind the line names first. */
export function summaryIcon({ counts }: StepCounts): ProductIconName {
	const [first] = counts;
	return first === undefined ? ICONS.tool : CATEGORY_ICONS[first.category];
}

/** The icon of a step's kind; a tool of an MCP server has the server's. */
export function stepIcon(presentation: StepPresentation): ProductIconName {
	return presentation.kind === 'tool' && presentation.server !== null
		? 'plug'
		: ICONS[presentation.kind];
}
