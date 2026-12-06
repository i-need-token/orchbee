import type {
	ActionDiscoveryResult,
	ActionMessageDescriptor,
	ActionRuntime,
	ActionScope,
	PreparedActionInvocation,
	UnboundActionInvocation,
} from '@orchbee/actions';
import type { IntlShape, MessageDescriptor } from '@orchbee/i18n';

import { alternateIntl } from '../../../../search-match';
import { TERMINAL_ACTION_IDS } from '../../../actions/terminal-action-contracts';
import { WORKBENCH_ACTION_IDS } from '../../../actions/workbench-action-ids';
import type {
	WorkbenchSearchArgumentPicker,
	WorkbenchSearchCatalog,
	WorkbenchSearchResult,
} from './workbench-search-result';

interface ProjectWorkbenchSearchCatalogOptions {
	/** Pickers the composition supplies for Actions whose choices only it can read. */
	readonly argumentPickerForAction: (actionId: string) => WorkbenchSearchArgumentPicker | undefined;
	/** The scope in focus, whose copy is listed of an Action several scopes register; null for none. */
	readonly focusScopeId: string | null;
	readonly intl: IntlShape;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
}

/** What Search offers before anything is typed, in this order, to someone new to the window. */
const SUGGESTED_ACTION_IDS: readonly string[] = [
	WORKBENCH_ACTION_IDS.openAgentStart,
	WORKBENCH_ACTION_IDS.createWorkspace,
	WORKBENCH_ACTION_IDS.goToFile,
	WORKBENCH_ACTION_IDS.openSettings,
	WORKBENCH_ACTION_IDS.openShortcuts,
];

/** The order of the categories an unsearched list of Actions groups them by. */
const CATEGORY_ORDER: readonly string[] = ['navigation', 'terminal', 'tabs', 'panels', 'view'];

export function projectWorkbenchSearchCatalog({
	argumentPickerForAction,
	focusScopeId,
	intl,
	runtime,
	scope,
	shortcutLabelForAction,
}: ProjectWorkbenchSearchCatalogOptions): WorkbenchSearchCatalog {
	const discovery = oneCopyEach(
		runtime
			.discover({ scope, source: 'command-surface' }, { includeDescendants: true })
			// Search lists no row that opens Search itself.
			.filter((result) => result.descriptor.id !== WORKBENCH_ACTION_IDS.openSearch),
		focusScopeId,
	);
	const alternate = alternateIntl(intl);
	const actionResults = discovery.flatMap((result, order) =>
		projectActionResult(
			result,
			order,
			intl,
			alternate,
			shortcutLabelForAction,
			argumentPickerForAction,
		),
	);

	const terminalFind = discovery.find(
		(result) => result.descriptor.id === TERMINAL_ACTION_IDS.findOpen,
	);
	return {
		actionResults,
		openSetting: unboundAction(discovery, WORKBENCH_ACTION_IDS.openSetting),
		placeActions: {
			activateWorkspace: unboundAction(discovery, WORKBENCH_ACTION_IDS.activateWorkspace),
			navigateAgent: unboundAction(discovery, WORKBENCH_ACTION_IDS.navigateAgent),
		},
		terminalFind:
			terminalFind?.availability.kind === 'enabled' && inFocus(terminalFind.scope, focusScopeId)
				? terminalFind.scope
				: null,
	};
}

/** The find of a terminal's scope, opened with a text; null once the terminal cannot find. */
export function prepareWorkbenchSearchTerminalFind(
	runtime: ActionRuntime,
	scope: ActionScope,
	query: string,
): PreparedActionInvocation | null {
	const found = runtime
		.discover(
			{ scope, source: 'command-surface' },
			{ inputByActionId: { [TERMINAL_ACTION_IDS.findOpen]: { query } } },
		)
		.find(
			(result) =>
				result.descriptor.id === TERMINAL_ACTION_IDS.findOpen && result.scope.id === scope.id,
		);
	return found?.kind === 'ready' && found.availability.kind === 'enabled' ? found.invocation : null;
}

/** An Action that needs its target before it runs, which Search binds to each result it lists. */
function unboundAction(
	discovery: readonly ActionDiscoveryResult[],
	actionId: string,
): UnboundActionInvocation | null {
	const found = discovery.find((result) => result.descriptor.id === actionId);
	return found?.kind === 'requires-input' ? found.invocation : null;
}

/**
 * An Action several scopes register, as every mounted terminal registers its own, is listed once: the
 * copy in the scope in focus, so it acts where the person was, or else the first found.
 */
function oneCopyEach(
	discovery: readonly ActionDiscoveryResult[],
	focusScopeId: string | null,
): readonly ActionDiscoveryResult[] {
	const kept = new Map<string, ActionDiscoveryResult>();
	for (const result of discovery) {
		const held = kept.get(result.descriptor.id);
		if (
			held === undefined ||
			(!inFocus(held.scope, focusScopeId) && inFocus(result.scope, focusScopeId))
		) {
			kept.set(result.descriptor.id, result);
		}
	}
	return discovery.filter((result) => kept.get(result.descriptor.id) === result);
}

function inFocus(scope: ActionScope, focusScopeId: string | null): boolean {
	for (let each: ActionScope | null = scope; each !== null; each = each.parent) {
		if (each.id === focusScopeId) return true;
	}
	return false;
}

/**
 * An Action as one result: its name in both languages, its keywords in both as aliases, and its
 * category after the name. One that needs a choice Search cannot offer is no result: it could never
 * run from here.
 */
function projectActionResult(
	result: ActionDiscoveryResult,
	order: number,
	intl: IntlShape,
	alternate: IntlShape,
	shortcutLabelForAction: (actionId: string) => string | undefined,
	argumentPickerForAction: (actionId: string) => WorkbenchSearchArgumentPicker | undefined,
): readonly WorkbenchSearchResult[] {
	const { descriptor } = result;
	const picker =
		result.kind === 'requires-input' ? argumentPickerForAction(descriptor.id) : undefined;
	if (result.kind === 'requires-input' && picker === undefined) return [];
	const invocation =
		result.kind === 'ready'
			? { kind: 'ready' as const, prepared: result.invocation }
			: {
					kind: 'requires-input' as const,
					...(picker === undefined ? {} : { picker }),
					unbound: result.invocation,
				};
	const categoryId = descriptor.category.id;
	const category = formatWorkbenchActionMessage(intl, descriptor.category.title);
	const label = formatWorkbenchActionMessage(intl, descriptor.title);
	const alternateLabel = formatWorkbenchActionMessage(alternate, descriptor.title);
	const keywords = descriptor.keywords ?? [];
	const shortcut = shortcutLabelForAction(descriptor.id);
	const categoryPlace = CATEGORY_ORDER.indexOf(categoryId);
	const suggestion = SUGGESTED_ACTION_IDS.indexOf(descriptor.id);
	return [
		{
			actionId: descriptor.id,
			aliases: [
				...keywords.map((keyword) => formatWorkbenchActionMessage(intl, keyword)),
				...keywords.map((keyword) => formatWorkbenchActionMessage(alternate, keyword)),
			],
			...(alternateLabel === label ? {} : { alternateLabel }),
			availability: result.availability,
			description: category,
			groupId: categoryId,
			groupLabel: category,
			groupOrder: categoryPlace < 0 ? CATEGORY_ORDER.length : categoryPlace,
			icon: { kind: 'product', name: 'action' },
			id: `action:${descriptor.id}`,
			invocation,
			kind: 'actions',
			label,
			order,
			providerId: 'actions',
			...(shortcut === undefined ? {} : { shortcut }),
			...(suggestion < 0 ? {} : { suggestion }),
		},
	];
}

export function formatWorkbenchActionMessage(
	intl: IntlShape,
	message: ActionMessageDescriptor,
): string {
	const descriptor: MessageDescriptor = {
		...(message.defaultMessage === undefined ? {} : { defaultMessage: message.defaultMessage }),
		...(message.description === undefined ? {} : { description: message.description }),
		...(message.id === undefined ? {} : { id: message.id }),
	};
	return intl.formatMessage(descriptor, message.values);
}
