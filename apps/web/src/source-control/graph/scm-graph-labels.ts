import type { ProductIconName } from '@orchbee/ui/components';

import type { ScmGraphBadge, ScmGraphColor } from './scm-graph-lanes';
import type { ScmGraphDecoration } from './scm-graph-references';

/** A badge of a row: a reference, or how many of one color and kind it stands for. */
export interface ScmGraphLabel {
	readonly color: ScmGraphColor | null;
	readonly count: number;
	readonly icon: ProductIconName;
	/** The reference's name; null where the badge shows none. */
	readonly name: string | null;
}

const ICONS = {
	head: 'git-branch',
	'remote-head': 'cloud',
	tag: 'tag',
} as const satisfies Record<ScmGraphDecoration['kind'], ProductIconName>;

function iconOf({ current, kind }: ScmGraphDecoration): ProductIconName {
	return current ? 'target' : ICONS[kind];
}

/** A commit's references as its hover lists them, each with its name. */
export function scmGraphReferenceLabels(
	references: readonly ScmGraphBadge<ScmGraphDecoration>[],
): readonly ScmGraphLabel[] {
	return references.map((reference) => ({
		color: reference.color,
		count: 1,
		icon: iconOf(reference),
		name: reference.name,
	}));
}

/**
 * The badges VS Code's `scm.graph.badges` of `filter` shows on a row: the first reference with its
 * name, then one for each color and kind of the others. References the filter leaves out show none.
 */
export function scmGraphLabels(
	references: readonly ScmGraphBadge<ScmGraphDecoration>[],
): readonly ScmGraphLabel[] {
	const [first, ...others] = scmGraphReferenceLabels(references);
	if (first === undefined) return [];
	const groups = new Map<ScmGraphColor, Map<ProductIconName, number>>();
	for (const { color, icon } of first.color === null ? [first, ...others] : others) {
		if (color === null) continue;
		const counts = groups.get(color) ?? new Map<ProductIconName, number>();
		counts.set(icon, (counts.get(icon) ?? 0) + 1);
		groups.set(color, counts);
	}
	const grouped = [...groups].flatMap(([color, counts]) =>
		[...counts].map(([icon, count]): ScmGraphLabel => ({ color, count, icon, name: null })),
	);
	return first.color === null ? grouped : [first, ...grouped];
}
