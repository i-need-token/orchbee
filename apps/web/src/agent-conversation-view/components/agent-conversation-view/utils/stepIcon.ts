import type { ProductIconName } from '@orchbee/ui/components';

import type { StepKind, StepPresentation } from '../../../../agent-conversation-policy';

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

/** The icon of a step's kind; a tool of an MCP server has the server's. */
export function stepIcon(presentation: StepPresentation): ProductIconName {
	return presentation.kind === 'tool' && presentation.server !== null
		? 'plug'
		: ICONS[presentation.kind];
}
