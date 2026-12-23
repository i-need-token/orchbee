import type { GraphMenuItem } from '../types/graph-menu';
import { GRAPH_ACT_LOOKS } from './constants/graph-act-looks';
import type { GraphWords } from './describe/graphWords';
import type { GraphActKind } from './types/graph-act';
import type { GraphActAvailability } from './types/graph-act-availability';

interface GraphMenuRow extends Pick<GraphMenuItem, 'label' | 'run'> {
	readonly able: GraphActAvailability;
	readonly act: GraphActKind;
	/** Shown instead of the act's own. */
	readonly icon?: GraphMenuItem['icon'] | undefined;
	/** The act it looks like, where another one does the same in its place. */
	readonly like?: GraphActKind | undefined;
}

/** An act as a row of a menu, with why it cannot run now; null where it makes no sense. */
export function graphMenuRow(
	{ able, act, icon, label, like = act, run }: GraphMenuRow,
	say: GraphWords['say'],
): GraphMenuItem | null {
	if (able.kind === 'hidden') return null;
	const look = GRAPH_ACT_LOOKS[like];
	const hint = look.word === undefined ? '' : say(look.word);
	return {
		destructive: look.destructive,
		disabled: able.kind === 'disabled' ? say(able.reason, able.values) : undefined,
		// A label that has Git's word already need not say it twice.
		hint: hint === '' || label.toLowerCase().includes(hint.toLowerCase()) ? undefined : hint,
		icon: icon ?? look.icon,
		id: act,
		label,
		run,
	};
}
