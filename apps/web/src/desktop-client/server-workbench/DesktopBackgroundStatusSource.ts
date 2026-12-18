import type {
	DesktopBackgroundAgentTarget,
	DesktopBackgroundStatusSummary,
} from '@orchbee/desktop-client-protocol';
import {
	panelPresentations,
	type WorkbenchPanelNode,
	type WorkbenchPresentation,
	type WorkbenchSnapshot,
	workspaceTerminalContexts,
} from '@orchbee/workbench-client-protocol';
import { createOrchbeeIntl, type IntlShape } from '@orchbee/i18n';

import type { ApplicationLocaleSource } from '../../application-locale';
import {
	resolveWorkbenchAgentDisplayState,
	resolveWorkbenchAgentRowName,
	type WorkbenchAgentNameSource,
	type WorkbenchAgentNavigationInput,
	type WorkbenchAgentSource,
	type WorkbenchProjectWorkspaceRuntime,
} from '../../workbench';
import type { ServerWorkbenchSession } from '../../workbench-client';

interface DesktopBackgroundStatusSourceOptions {
	readonly agents: WorkbenchAgentSource;
	readonly locale: ApplicationLocaleSource;
	readonly names: WorkbenchAgentNameSource;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	readonly session: ServerWorkbenchSession;
}

/**
 * The window's Session as Main's notification-area or menu-bar icon shows it: its terminal counts
 * for Quit All, and the Agents that need attention, which the tray can open.
 */
export class DesktopBackgroundStatusSource {
	readonly #listeners = new Set<() => void>();
	readonly #options: DesktopBackgroundStatusSourceOptions;
	readonly #stops: (() => void)[] = [];

	constructor(options: DesktopBackgroundStatusSourceOptions) {
		this.#options = options;
		const notify = (): void => {
			for (const listener of this.#listeners) listener();
		};
		this.#stops.push(
			options.agents.subscribe(notify),
			options.names.subscribe(notify),
			options.runtime.subscribe(notify),
			options.session.subscribe(notify),
			options.locale.subscribe(notify),
		);
	}

	/** Terminal counts for Quit All and the Agents the tray can open. */
	status(): DesktopBackgroundStatusSummary {
		const { agents, locale, names, runtime, session } = this.#options;
		const summary: DesktopBackgroundStatusSummary = {
			attentionAgents: [],
			hasUnseenCompletion: false,
			runningTerminals: runtime.countRunningTerminals(),
			workingAgents: 0,
		};
		addAgentStatus(summary, createOrchbeeIntl(locale.current()), session.snapshot, agents, names);
		return summary;
	}

	/** Resolves a tray selection against the Session and its exact terminal incarnation. */
	resolveAgentNavigation(
		target: DesktopBackgroundAgentTarget,
	): WorkbenchAgentNavigationInput | null {
		const { agents, session } = this.#options;
		if (session.ended !== null) return null;
		const { binding, presentationId } = target;
		if (agents.getSnapshot().presentations.get(presentationId)?.binding !== binding) return null;
		const destination = findDestination(session.snapshot, presentationId);
		return destination === null
			? null
			: { binding, presentationId, workspaceId: destination.workspaceId };
	}

	subscribe(listener: () => void): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	dispose(): void {
		for (const stop of this.#stops.splice(0)) stop();
		this.#listeners.clear();
	}
}

function addAgentStatus(
	summary: DesktopBackgroundStatusSummary,
	intl: IntlShape,
	snapshot: WorkbenchSnapshot,
	agents: WorkbenchAgentSource,
	names: WorkbenchAgentNameSource,
): void {
	const observations = agents.getSnapshot().presentations;
	if (observations.size === 0) return;
	const namesByPresentation = names.getSnapshot();
	for (const { presentation } of destinations(snapshot)) {
		const { presentationId } = presentation;
		const observation = observations.get(presentationId);
		if (observation === undefined) continue;
		const state = resolveWorkbenchAgentDisplayState(observation);
		if (state === 'working') summary.workingAgents += 1;
		if (state === 'done') summary.hasUnseenCompletion = true;
		if (state !== 'blocked' && state !== 'error') continue;
		// The menu names an Agent as the Sidebar's list does, by its conversation's title too: like that
		// list, it is Orchbee's own, and only the person opens it.
		const { agentLabel, titleLabel } = resolveWorkbenchAgentRowName(
			intl,
			{
				conversationTitle: presentation.conversationTitle,
				creationLabel: presentation.label,
				customTitle: presentation.customLabel ?? undefined,
			},
			observation,
			namesByPresentation.get(presentationId),
		);
		summary.attentionAgents.push({
			name: titleLabel === '' ? agentLabel : `${titleLabel} · ${agentLabel}`,
			state,
			target: { binding: observation.binding, presentationId },
		});
	}
}

interface AgentDestination {
	readonly presentation: WorkbenchPresentation;
	readonly workspaceId: string;
}

/** Every Presentation of the Session with its Workspace, whose Areas hold it, in reading order. */
function* destinations(snapshot: WorkbenchSnapshot): IterableIterator<AgentDestination> {
	const contexts = new Map(
		snapshot.terminalContexts.map((context) => [context.terminalContextId, context]),
	);
	for (const workspace of snapshot.navigation.workspaces) {
		const { workspaceId } = workspace;
		for (const terminalContextId of workspaceTerminalContexts(workspace)) {
			for (const tab of contexts.get(terminalContextId)?.tabs ?? []) {
				for (const panel of panelLeaves(tab.root)) {
					for (const presentation of panelPresentations(panel)) {
						yield { presentation, workspaceId };
					}
				}
			}
		}
	}
}

function findDestination(
	snapshot: WorkbenchSnapshot,
	presentationId: string,
): AgentDestination | null {
	for (const destination of destinations(snapshot)) {
		if (destination.presentation.presentationId === presentationId) return destination;
	}
	return null;
}

/** A Tab's Panels in reading order. */
function panelLeaves(
	node: WorkbenchPanelNode,
): Extract<WorkbenchPanelNode, { readonly kind: 'panel' }>[] {
	if (node.kind === 'panel') return [node];
	return [...panelLeaves(node.children[0].node), ...panelLeaves(node.children[1].node)];
}
