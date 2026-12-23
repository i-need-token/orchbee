import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { GraphMenuGroup, GraphMenuTarget } from '../types/graph-menu';
import type { GraphWords } from './describe/graphWords';
import { dropOffers, type DropDeed } from './facts/dropOffers';
import type { GraphActGround } from './facts/graphActAvailability';
import { graphMenuRow } from './graphMenuRow';
import type { GraphActKind, GraphActTarget } from './types/graph-act';
import type { GraphMessage } from './types/graph-act-availability';

const messages = gitGraphOperationsMessages;

/** Each names both sides, so that nobody has to know which way round a drop goes. */
const LABELS: Readonly<Record<DropDeed, GraphMessage>> = {
	back: messages.dropBack,
	compare: messages.dropCompare,
	forward: messages.dropForward,
	merge: messages.dropMerge,
	move: messages.dropMove,
	pick: messages.dropPick,
	pull: messages.dropPull,
	push: messages.dropPush,
	rebase: messages.dropRebase,
	update: messages.dropUpdate,
};

interface DropMenuOptions {
	readonly ground: GraphActGround;
	readonly run: (act: GraphActKind, target: GraphActTarget) => void;
	readonly words: Pick<GraphWords, 'point' | 'say'>;
}

/** What can be made of a drop, for the menu that asks; empty where nothing makes sense. */
export function dropMenu(
	{ ground, run, words: { point, say } }: DropMenuOptions,
	drop: Extract<GraphMenuTarget, { kind: 'drop' }>,
): readonly GraphMenuGroup[] {
	const rows = dropOffers(ground, drop).map(({ able, act, asks, deed, from, target, to }) =>
		graphMenuRow(
			{
				able,
				act,
				label: say(LABELS[deed], {
					asks: String(asks),
					count: target.kind === 'commits' ? target.commits.length : 1,
					name: point(from),
					onto: point(to),
				}),
				like: deed === 'forward' ? 'forward' : act,
				run: () => run(act, target),
			},
			say,
		),
	);
	const shown = rows.filter((row) => row !== null);
	return [
		shown.filter(({ id }) => id !== 'compare'),
		shown.filter(({ id }) => id === 'compare'),
	].filter((group) => group.length > 0);
}
