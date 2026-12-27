import { gitGraphMessages, type IntlShape } from '@orchbee/i18n';

import type { GraphReference } from '../model/graphReferences';
import { hiddenWith, scopeWith, type GraphViewOptions } from '../model/graph-view-options';
import { remoteFolder } from '../model/shown-history';
import type { GraphMenuGroup, GraphMenuItem } from '../types/graph-menu';

interface BranchViewRequest {
	readonly onOptions: (change: Partial<GraphViewOptions>) => void;
	readonly options: GraphViewOptions;
	readonly reference: GraphReference;
}

/**
 * The rows of a branch's menu that change what the graph shows and nothing in the repository: the
 * branch alone or beside the ones picked out, and left out or back in while every branch shows.
 * They do what the buttons on its row in the list of branches do; a tag has none.
 */
export function branchViewRows(
	intl: IntlShape,
	{ onOptions, options, reference }: BranchViewRequest,
): GraphMenuGroup {
	const { hidden, remotes, scope } = options;
	const { kind, name, remote } = reference;
	if (kind === 'tag') return [];
	const picked = scope.kind === 'refs' ? scope.refs : [];
	const join =
		picked.length === 0 ? gitGraphMessages.branchMenuOnly : gitGraphMessages.branchMenuAlso;
	// Without the last one picked out, every branch shows again.
	const leave =
		picked.length === 1 ? gitGraphMessages.branchMenuAll : gitGraphMessages.branchMenuHide;
	const pick: GraphMenuItem = {
		icon: 'filter',
		id: 'view-only',
		label: intl.formatMessage(picked.includes(name) ? leave : join),
		run: () => onOptions({ scope: scopeWith(scope, name) }),
	};
	// A branch is left out by its own name only while every branch shows, and not where its remote is
	// left out as a whole, which its own name would not bring back.
	const whole =
		kind === 'remote-branch' && (!remotes || hidden.includes(remoteFolder(remote ?? '')));
	if (scope.kind !== 'all' || whole) return [pick];
	const out = hidden.includes(name);
	return [
		pick,
		{
			icon: out ? 'eye' : 'eye-closed',
			id: 'view-hide',
			label: intl.formatMessage(
				out ? gitGraphMessages.branchMenuShow : gitGraphMessages.branchMenuHide,
			),
			run: () => onOptions({ hidden: hiddenWith(hidden, name) }),
		},
	];
}
