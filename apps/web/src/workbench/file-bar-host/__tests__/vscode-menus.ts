/** A condition over a menu's context keys, as VS Code writes its `when` and `precondition`. */
type VSCodeCondition<Key extends string> =
	| { readonly and: readonly VSCodeCondition<Key>[] }
	| { readonly equals: string; readonly key: Key }
	| { readonly key: Key }
	| { readonly key: Key; readonly notEquals: number }
	| { readonly not: VSCodeCondition<Key> }
	| { readonly or: readonly VSCodeCondition<Key>[] };

export interface VSCodeMenuItem<Key extends string> {
	readonly command: string;
	readonly group: string;
	readonly orchbee:
		| { readonly action: string; readonly kind: 'offered' }
		| { readonly action: string; readonly kind: 'content' }
		| { readonly kind: 'excluded'; readonly reason: string };
	readonly order: number;
	readonly precondition?: VSCodeCondition<Key>;
	readonly title: string;
	readonly when?: VSCodeCondition<Key>;
}

/** What a context key is set to where a menu opens. */
export type VSCodeContext<Key extends string> = (key: Key) => boolean | number | string;

/** One item as a menu shows it: its Action, label and whether it is greyed. */
export interface ShownMenuItem {
	readonly action: string;
	readonly disabled: boolean;
	readonly label: string;
}

/**
 * VS Code's menu order: the `navigation` group first, an ungrouped item last and the other groups by
 * locale order, then by order, then by title.
 */
export function compareVSCodeMenuItems<Key extends string>(
	first: VSCodeMenuItem<Key>,
	second: VSCodeMenuItem<Key>,
): number {
	if (first.group !== second.group) {
		if (first.group === '') return 1;
		if (second.group === '') return -1;
		if (first.group === 'navigation') return -1;
		if (second.group === 'navigation') return 1;
		const groups = first.group.localeCompare(second.group);
		if (groups !== 0) return groups;
	}
	if (first.order !== second.order) return first.order - second.order;
	return first.title.localeCompare(second.title);
}

function holds<Key extends string>(
	condition: VSCodeCondition<Key> | undefined,
	context: VSCodeContext<Key>,
): boolean {
	if (condition === undefined) return true;
	if ('and' in condition) return condition.and.every((part) => holds(part, context));
	if ('or' in condition) return condition.or.some((part) => holds(part, context));
	if ('not' in condition) return !holds(condition.not, context);
	const value = context(condition.key);
	if ('notEquals' in condition) return value !== condition.notEquals;
	return 'equals' in condition ? value === condition.equals : value === true;
}

/** The items of a VS Code menu that Orchbee offers and VS Code shows in a context, group by group. */
export function expectedGroups<Key extends string>(
	menu: readonly VSCodeMenuItem<Key>[],
	context: VSCodeContext<Key>,
): ShownMenuItem[][] {
	const groups = new Map<string, ShownMenuItem[]>();
	for (const item of menu) {
		if (item.orchbee.kind !== 'offered' || !holds(item.when, context)) continue;
		const shown = {
			action: item.orchbee.action,
			disabled: !holds(item.precondition, context),
			// Where VS Code writes three dots, Orchbee writes an ellipsis.
			label: item.title.replace(/\.\.\.$/u, '…'),
		};
		groups.set(item.group, [...(groups.get(item.group) ?? []), shown]);
	}
	return [...groups.values()];
}
