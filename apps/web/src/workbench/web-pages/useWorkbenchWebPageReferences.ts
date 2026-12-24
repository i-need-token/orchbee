import {
	createTypedActionRuntime,
	type ActionInvocationSource,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import * as React from 'react';

import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from '../actions/workbench-action-ids';
import { useAgentSnapshot } from '../hooks/useAgentSnapshot';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import {
	findWorkbenchAgentDestination,
	type WorkbenchAgentNavigationInput,
} from '../model/project-workbench-agent-overview';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchAgentSource,
	WorkbenchAgentState,
} from '../types/workbench-agent-observation';
import type {
	WorkbenchWorkspaceAgentOverviewView,
	WorkbenchWorkspaceAgentRowView,
} from '../types/workbench-agent-overview';
import type { WorkbenchMachineMarks } from '../types/workbench-other-machines';
import type { WorkbenchWebContentProfileChoice } from '../types/workbench-web-contents';
import type {
	WorkbenchWebPagePicked,
	WorkbenchWebPageProfiles,
	WorkbenchWebPageReferenceAgent,
	WorkbenchWebPageReferences,
	WorkbenchWebPages,
} from '../types/workbench-web-pages';
import { findWorkbenchWebPage } from './findWorkbenchWebPage';
import { formatWebPageReference } from './formatWebPageReference';
import {
	registerWebPageReferenceActions,
	type WebPageReferenceWay,
} from './registerWebPageReferenceActions';
import type { WorkbenchWebPeekView } from './useWorkbenchWebPeek';
import { webPageProfileName } from './webPageProfileName';

interface UseWorkbenchWebPageReferencesOptions {
	readonly actionRuntime: ActionRuntime;
	/** Each Workspace's Agents, as the Sidebar's rows name them. */
	readonly agentOverviews: readonly WorkbenchWorkspaceAgentOverviewView[];
	/** The Server's Agent observations, which say whether an Agent takes a reference. */
	readonly agentSource: WorkbenchAgentSource | undefined;
	readonly machineMarks: WorkbenchMachineMarks | null;
	readonly navigateAgent: (input: WorkbenchAgentNavigationInput) => void;
	/** The window's Peek, whose page moves beside the Agent a reference goes to. */
	readonly peek: WorkbenchWebPeekView;
	/** The Session's browser profiles, which name the Peek's. */
	readonly profiles: WorkbenchWebPageProfiles | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** Gives the keyboard back to what covers the terminal, else the terminal; false where none takes it. */
	readonly returnKeyboard: () => boolean;
	/** The Workbench's scope, where the references' Actions are registered and run. */
	readonly scope: ActionScope;
	/** The Workspace the window shows; null while it shows none. */
	readonly shownWorkspaceId: string | null;
	readonly webPages: WorkbenchWebPages | undefined;
}

/** A reference that did not go to its Agent, which the status line offers to copy instead. */
interface WebPageReferenceRefusal {
	readonly agent: string;
	readonly contentId: string;
	/** Whether the Agent did not take it, rather than the reference failing to reach it. */
	readonly notTaken: boolean;
	/** What is copied, made while the window held the page, which may close before the person copies. */
	readonly reference: string;
}

/** Where references to the elements the person picks in pages go, and what the status line offers. */
interface WorkbenchWebPageReferencesView {
	/**
	 * The status line's offer to copy a reference that did not go to its Agent, and the page it is
	 * about; null while none.
	 */
	readonly offer: {
		readonly contentId: string;
		readonly copy: () => void;
		readonly message: string;
	} | null;
	readonly references: WorkbenchWebPageReferences;
}

/**
 * How an Agent takes a reference in each state: one that waits at its input, and one at work or
 * after an error, which may ask something any moment. One that asks, or whose screen says nothing
 * yet, takes none.
 */
const WAYS: Readonly<Record<WorkbenchAgentState, WebPageReferenceWay | null>> = {
	blocked: null,
	done: 'paste',
	error: 'bracketed-paste',
	idle: 'paste',
	opening: null,
	unknown: null,
	working: 'bracketed-paste',
};
/** How many Agents the window remembers having used, the latest first. */
const RECENT_CAPACITY = 32;
/** Where the status line shows an offer, whose own buttons do not end it. */
const OFFER = '[data-slot="workbench-status-offer"]';

/** The shown Workspace's Agents in the Sidebar's order: each Panel's main Agent, then its sub-Agents. */
function shownAgentRows(
	overviews: readonly WorkbenchWorkspaceAgentOverviewView[],
	workspaceId: string | null,
): readonly WorkbenchWorkspaceAgentRowView[] {
	const rows: WorkbenchWorkspaceAgentRowView[] = [];
	const overview = overviews.find((each) => each.workspaceId === workspaceId);
	for (const { main, subRows } of overview?.mainRows ?? []) {
		if (main.kind === 'agent') rows.push(main);
		rows.push(...subRows);
	}
	return rows;
}

/** An Agent as its Sidebar row names it: its title and machine, then its product where titled. */
function agentLabel(
	row: WorkbenchWorkspaceAgentRowView,
	marks: WorkbenchMachineMarks | null,
): string {
	const title = row.titleLabel === '' ? row.agentLabel : row.titleLabel;
	const machine = marks?.agents[row.presentationId]?.name;
	const named = machine === undefined ? title : `${title} @${machine}`;
	return row.titleLabel === '' ? named : `${named} · ${row.agentLabel}`;
}

/**
 * Where references to the elements the person picks in pages go: Send Reference and Copy Reference,
 * and the shown Workspace's Agents they go to, the ones this window used last first, each named as
 * its Sidebar row names it, ready unless it asks something or its state can't be told. A reference
 * names its page by its handle and its address, with the machine its address bar names and the
 * profile the page uses but Default. One copied has no element number, which only the Agent it was
 * made for resolves. A reference that did not go stays offered for copying on the status line until
 * the next press or key elsewhere.
 */
export function useWorkbenchWebPageReferences({
	actionRuntime,
	agentOverviews,
	agentSource,
	machineMarks,
	navigateAgent,
	peek,
	profiles,
	projectWorkspaceRuntime: runtime,
	reportActionOutcome,
	returnKeyboard,
	scope,
	shownWorkspaceId,
	webPages,
}: UseWorkbenchWebPageReferencesOptions): WorkbenchWebPageReferencesView {
	const intl = useOrchbeeIntl();
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<WorkbenchActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	const agentSnapshot = useAgentSnapshot(agentSource);
	const rows = React.useMemo(
		() => shownAgentRows(agentOverviews, shownWorkspaceId),
		[agentOverviews, shownWorkspaceId],
	);
	// The Agents the person used, by their terminals, the latest first: each Agent whose terminal
	// becomes the shown one, as a reference sent to it makes it.
	const [recent, setRecent] = React.useState<readonly string[]>([]);
	const current = rows.find((row) => row.current)?.presentationId;
	if (current !== undefined && recent[0] !== current) {
		setRecent([current, ...recent.filter((id) => id !== current)].slice(0, RECENT_CAPACITY));
	}
	const list = React.useMemo((): readonly WorkbenchWebPageReferenceAgent[] => {
		const byId = new Map<string, WorkbenchWorkspaceAgentRowView>(
			rows.map((row) => [row.presentationId, row]),
		);
		const used = recent.flatMap((presentationId) => byId.get(presentationId) ?? []);
		const usedIds = new Set(recent);
		const rest = rows.filter((row) => !usedIds.has(row.presentationId));
		return [...used, ...rest].map((row) => {
			const state = agentSnapshot.presentations.get(row.presentationId)?.state;
			return {
				label: agentLabel(row, machineMarks),
				presentationId: row.presentationId,
				ready: state !== undefined && WAYS[state] !== null,
				status: row.status,
			};
		});
	}, [agentSnapshot, machineMarks, recent, rows]);
	const [listeners] = React.useState(() => new Set<() => void>());
	const agents = useMemoizedFn(() => list);
	React.useEffect(() => {
		for (const listener of listeners) listener();
	}, [list, listeners]);
	const subscribe = useMemoizedFn((listener: () => void) => {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	});

	/** The Workspace the window shows now. */
	const shownWorkspace = (): string | null => {
		const location = runtime.getSnapshot().activeLocation;
		return location.kind === 'workspace' ? location.workspaceId : null;
	};
	const way = useMemoizedFn((presentationId: string): WebPageReferenceWay | null => {
		const destination = findWorkbenchAgentDestination(runtime, presentationId);
		if (destination === null || destination.workspaceId !== shownWorkspace()) return null;
		const state = agentSource?.getSnapshot().presentations.get(presentationId)?.state;
		return state === undefined ? null : WAYS[state];
	});
	const show = useMemoizedFn((presentationId: string): boolean => {
		const destination = findWorkbenchAgentDestination(runtime, presentationId);
		const workspaceId = shownWorkspace();
		if (destination === null || destination.workspaceId !== workspaceId) return false;
		navigateAgent({ presentationId: destination.presentationId, workspaceId });
		return true;
	});
	const peekPage = (contentId: string): WorkbenchWebContentProfileChoice | null => {
		const shown = peek.peek?.getSnapshot() ?? null;
		return shown?.phase === 'shown' && shown.contentId === contentId ? shown.request.profile : null;
	};
	const inPeek = useMemoizedFn((contentId: string): boolean => peekPage(contentId) !== null);
	const holds = useMemoizedFn(
		(contentId: string): boolean =>
			findWorkbenchWebPage(runtime, contentId) !== null || inPeek(contentId),
	);
	/** The name of the profile the Peek's page uses, as its Profile button would name it. */
	const peekProfileName = (profile: WorkbenchWebContentProfileChoice): string | null => {
		switch (profile.kind) {
			case 'default':
				return null;
			case 'named': {
				const named = profiles?.catalog
					.getSnapshot()
					.find((each) => each.profileId === profile.profileId);
				return named === undefined || named.name === '' ? null : named.name;
			}
			case 'temporary':
				return intl.formatMessage(webPageMessages.temporaryProfile);
		}
	};
	const format = useMemoizedFn(
		(contentId: string, picked: WorkbenchWebPagePicked, element: number | null): string | null => {
			const place = findWorkbenchWebPage(runtime, contentId);
			if (place !== null) {
				const page = {
					contentId,
					machine: machineMarks?.pages[contentId]?.name,
					profile: webPageProfileName(place.content.profile, intl),
				};
				return formatWebPageReference(intl, page, picked, element);
			}
			const profile = peekPage(contentId);
			if (profile === null) return null;
			const page = { contentId, machine: peek.mark?.name, profile: peekProfileName(profile) };
			return formatWebPageReference(intl, page, picked, element);
		},
	);
	React.useEffect(() => {
		const registrations = registerWebPageReferenceActions({
			clipboard: { writeText: (text) => navigator.clipboard.writeText(text) },
			format,
			holds,
			inPeek,
			runtime: actionRuntime,
			scope,
			show,
			typedRuntime,
			way,
			webPages,
		});
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionRuntime, format, holds, inPeek, scope, show, typedRuntime, way, webPages]);

	const [refusal, setRefusal] = React.useState<WebPageReferenceRefusal | null>(null);
	// The offer lasts until the next press or key anywhere but on it.
	React.useEffect(() => {
		if (refusal === null) return undefined;
		const end = (event: Event): void => {
			if (event.target instanceof Element && event.target.closest(OFFER) !== null) return;
			setRefusal(null);
		};
		window.addEventListener('pointerdown', end, true);
		window.addEventListener('keydown', end, true);
		const stopPages = webPages?.listen((event) => {
			if (event.kind === 'pressed') setRefusal(null);
		});
		return () => {
			window.removeEventListener('pointerdown', end, true);
			window.removeEventListener('keydown', end, true);
			stopPages?.();
		};
	}, [refusal, webPages]);
	const copyReference = useMemoizedFn((source: ActionInvocationSource, reference: string): void => {
		reportActionOutcome(
			source,
			() =>
				typedRuntime.execute(
					WORKBENCH_ACTION_IDS.copyWebPageReference,
					{ reference },
					{ scope, source },
				),
			webPageMessages.referenceCopyFailed,
		);
	});
	const copy = useMemoizedFn((contentId: string, picked: WorkbenchWebPagePicked): void => {
		const reference = format(contentId, picked, null);
		if (reference !== null) copyReference('menu', reference);
	});
	const send = useMemoizedFn(
		async (
			contentId: string,
			picked: WorkbenchWebPagePicked,
			agent: WorkbenchWebPageReferenceAgent,
		): Promise<boolean> => {
			setRefusal(null);
			const reference = format(contentId, picked, null);
			const result = await typedRuntime.execute(
				WORKBENCH_ACTION_IDS.sendWebPageReference,
				{ contentId, picked, presentationId: agent.presentationId },
				{ scope, source: 'menu' },
			).completion;
			if (result.kind === 'completed') return true;
			if (
				result.kind === 'cancelled' ||
				(result.kind === 'blocked' && result.code === 'duplicate-action-execution')
			) {
				return false;
			}
			const notTaken =
				result.kind === 'blocked' &&
				(result.code === 'action-unavailable' || result.code === 'reference-not-taken');
			if (reference !== null) {
				setRefusal({ agent: agent.label, contentId, notTaken, reference });
			}
			return false;
		},
	);
	const references = React.useMemo<WorkbenchWebPageReferences>(
		() => ({ agents, copy, send, subscribe }),
		[agents, copy, send, subscribe],
	);
	const offer = React.useMemo(
		() =>
			refusal === null
				? null
				: {
						contentId: refusal.contentId,
						copy: () => {
							setRefusal(null);
							copyReference('button', refusal.reference);
							// The offer leaves with the button a key pressed, and a press on it took the keyboard
							// from a page that had it.
							const active = document.activeElement;
							if (
								(active === null || active === document.body || active.closest(OFFER) !== null) &&
								!returnKeyboard()
							) {
								webPages?.focus(refusal.contentId);
							}
						},
						message: intl.formatMessage(
							refusal.notTaken
								? webPageMessages.referenceNotTaken
								: webPageMessages.referenceSendFailed,
							{ agent: refusal.agent },
						),
					},
		[copyReference, intl, refusal, returnKeyboard, webPages],
	);
	return { offer, references };
}
