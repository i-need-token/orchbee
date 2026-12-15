import {
	panelPresentations,
	type WorkbenchPanelNode,
	type WorkbenchRequest,
	type WorkbenchSnapshot,
} from '@orchbee/workbench-client-protocol';

import type { WorkbenchAgentObservation, WorkbenchWorkspaceGit } from '../../../workbench';

/**
 * The epoch the page names for the host that serves the Session's terminals: the frames of every
 * viewer carry it, and so do the bindings of the Agents the page reports.
 */
const HOST_EPOCH = '00000000000000000000000000000001';
/** Each terminal of the Session is the only one its host ever made under its identity. */
const GENERATION = '00000000000000000000000000000001';

type Request<Kind extends WorkbenchRequest['kind']> = Extract<
	WorkbenchRequest,
	{ readonly kind: Kind }
>;

/** What the Session's Agent, metadata and Git reads take from it. */
export interface DemoTuiReadSource {
	/** The Worker every terminal of the Session runs on. */
	readonly workerId: string;
	/** The last publication; null before the Session first publishes. */
	snapshot(): WorkbenchSnapshot | null;
	/**
	 * The Agents the Server observes in the Session's terminals, by Presentation, under the revision
	 * of the reports that told it.
	 */
	agents(): {
		readonly presentations: ReadonlyMap<string, WorkbenchAgentObservation>;
		readonly revision: bigint;
	};
	/** The title of the terminal a Presentation shows, while the Session holds it. */
	title(presentationId: string): string | null;
	/** What Git reports for a Workspace's folder, as the Workbench shows it; null until it answers. */
	git(workspaceId: string): WorkbenchWorkspaceGit | null;
}

/** Where a Presentation stands in the last publication, and the terminal it shows. */
interface DemoTuiMember {
	readonly panelId: string;
	readonly binding: { readonly terminalId: string; readonly workerId: string } | null;
}

/** A terminal Agent's binding, as the Server reports it, which names its terminal on its host. */
interface DemoTuiAgentBinding {
	readonly generation: string;
	readonly hostEpoch: string;
	readonly hostTerminalId: string;
	readonly presentationId: string;
}

function membersOf(snapshot: WorkbenchSnapshot): Map<string, DemoTuiMember> {
	const members = new Map<string, DemoTuiMember>();
	const visit = (node: WorkbenchPanelNode): void => {
		if (node.kind === 'split') {
			for (const child of node.children) visit(child.node);
			return;
		}
		for (const presentation of panelPresentations(node)) {
			members.set(presentation.presentationId, {
				binding: presentation.binding,
				panelId: node.panelId,
			});
		}
	};
	for (const context of snapshot.terminalContexts) {
		for (const tab of context.tabs) visit(tab.root);
	}
	return members;
}

function agentBinding(presentationId: string, terminalId: string): DemoTuiAgentBinding {
	return {
		generation: GENERATION,
		hostEpoch: HOST_EPOCH,
		hostTerminalId: terminalId,
		presentationId,
	};
}

function sameBinding(left: DemoTuiAgentBinding, right: DemoTuiAgentBinding): boolean {
	return (
		left.presentationId === right.presentationId &&
		left.generation === right.generation &&
		left.hostEpoch === right.hostEpoch &&
		left.hostTerminalId === right.hostTerminalId
	);
}

/** A terminal's title as the Server observes it: stripped, and none where nothing printable is left. */
function observedTitle(title: string): string | null {
	const stripped = title.trim();
	return stripped.length === 0 || /\p{Cc}/u.test(stripped) ? null : stripped;
}

/**
 * The Session's answers to what the terminal interface reads of its Agents, their Panels' metadata
 * and its Workspaces' Git, as a Server answers them: each from the last publication, the Agents the
 * Workbench beside it shows and the Git it shows, so both windows read the same Session.
 */
export class DemoTuiReads {
	/** The epoch of the host that serves the Session's terminals, which the Agents' bindings carry. */
	public readonly hostEpoch = HOST_EPOCH;
	readonly #source: DemoTuiReadSource;
	#members: {
		readonly members: Map<string, DemoTuiMember>;
		readonly of: WorkbenchSnapshot;
	} | null = null;
	/** Each terminal's title as last read, with the revision it was read under. */
	readonly #titles = new Map<
		string,
		{ readonly revision: bigint; readonly title: string | null }
	>();
	#titleRevision = 0n;

	public constructor(source: DemoTuiReadSource) {
		this.#source = source;
	}

	/** The answer to a Panel Agent read; null for an action the page serves no part of. */
	public panelAgent(request: Request<'workbench.panel-agent'>): unknown {
		const { action } = request;
		switch (action.kind) {
			case 'states':
				return this.#answer(request, 'workbench.panel-agent.result', (snapshot, members) =>
					this.#states(snapshot, members, action.presentationIds),
				);
			case 'titles':
				return this.#answer(request, 'workbench.panel-agent.result', (snapshot, members) => ({
					kind: 'titles',
					presentations: action.bindings.map((binding) => ({
						binding,
						observation: this.#title(members, binding),
					})),
					workbenchRevision: snapshot.revision,
				}));
			case 'read-presentations':
				return this.#answer(request, 'workbench.panel-agent.result', (snapshot, members) =>
					this.#reports(snapshot, members, action.presentationIds),
				);
			default:
				return null;
		}
	}

	/** The answer to a Panel metadata read; null for an action the page serves no part of. */
	public panelMetadata(request: Request<'workbench.panel-metadata'>): unknown {
		const { action } = request;
		if (action.kind !== 'read-presentations') return null;
		return this.#answer(request, 'workbench.panel-metadata.result', (snapshot, members) => {
			const presentations = [];
			for (const presentationId of action.presentationIds) {
				const member = members.get(presentationId);
				if (member === undefined) return { kind: 'failed', reason: 'not-found' };
				// The demo's programs report no metadata, so every Panel's is empty.
				presentations.push({
					panel: {
						binding: member.binding,
						panelId: member.panelId,
						presentations: [],
						tokens: {},
					},
					presentationId,
				});
			}
			return {
				kind: 'presentations-read',
				metadataRevision: '0',
				presentations,
				workbenchRevision: snapshot.revision,
			};
		});
	}

	/** The answer to a Workspace metadata read; null for an action the page serves no part of. */
	public workspaceMetadata(request: Request<'workbench.workspace-metadata'>): unknown {
		const { action } = request;
		if (action.kind !== 'read') return null;
		return this.#answer(request, 'workbench.workspace-metadata.result', (snapshot) => {
			const known = new Set(snapshot.navigation.workspaces.map((each) => each.workspaceId));
			if (action.workspaceIds.some((workspaceId) => !known.has(workspaceId))) {
				return { kind: 'failed', reason: 'not-found' };
			}
			return {
				kind: 'read',
				metadataRevision: '0',
				workbenchRevision: snapshot.revision,
				workspaces: action.workspaceIds.map((workspaceId) => ({ tokens: {}, workspaceId })),
			};
		});
	}

	/** The answer to a Workspace's Git read. */
	public workspaceGit(request: Request<'workbench.workspace-git'>): unknown {
		const snapshot = this.#source.snapshot();
		if (snapshot === null) return null;
		const correlation = {
			kind: 'workbench.workspace-git.result',
			protocolVersion: request.protocolVersion,
			requestId: request.requestId,
			sessionId: request.sessionId,
			workspaceId: request.workspaceId,
		};
		if (request.sessionId !== snapshot.sessionId) {
			return { ...correlation, outcome: { kind: 'failed', reason: 'denied' } };
		}
		if (!snapshot.navigation.workspaces.some((each) => each.workspaceId === request.workspaceId)) {
			return { ...correlation, outcome: { kind: 'failed', reason: 'not-found' } };
		}
		const git = this.#source.git(request.workspaceId);
		if (git === null) return { ...correlation, outcome: { kind: 'failed', reason: 'unavailable' } };
		return {
			...correlation,
			outcome: {
				branch: git.branch,
				divergence: git.branch === null ? null : git.divergence,
				kind: 'observed',
				workbenchRevision: snapshot.revision,
			},
		};
	}

	/**
	 * The result of `request`, whose outcome `outcome` gives from the last publication; a request for
	 * another Session fails, and none is answered before the first publication.
	 */
	#answer(
		request: {
			readonly protocolVersion: 1;
			readonly requestId: string;
			readonly sessionId: string;
		},
		kind: string,
		outcome: (snapshot: WorkbenchSnapshot, members: Map<string, DemoTuiMember>) => unknown,
	): unknown {
		const snapshot = this.#source.snapshot();
		if (snapshot === null) return null;
		return {
			kind,
			outcome:
				request.sessionId === snapshot.sessionId
					? outcome(snapshot, this.#membersOf(snapshot))
					: { kind: 'failed', reason: 'session-mismatch' },
			protocolVersion: request.protocolVersion,
			requestId: request.requestId,
			sessionId: request.sessionId,
		};
	}

	#membersOf(snapshot: WorkbenchSnapshot): Map<string, DemoTuiMember> {
		if (this.#members?.of === snapshot) return this.#members.members;
		const members = membersOf(snapshot);
		this.#members = { members, of: snapshot };
		for (const presentationId of this.#titles.keys()) {
			if (!members.has(presentationId)) this.#titles.delete(presentationId);
		}
		return members;
	}

	/** What runs in each terminal of `presentationIds`, under one revision of the Agents' reports. */
	#states(
		snapshot: WorkbenchSnapshot,
		members: Map<string, DemoTuiMember>,
		presentationIds: readonly string[],
	): unknown {
		const agents = this.#source.agents();
		const presentations = [];
		for (const presentationId of presentationIds) {
			const member = members.get(presentationId);
			if (member === undefined) return { kind: 'failed', reason: 'not-found' };
			const { binding } = member;
			if (binding === null) {
				presentations.push({ presentationId, snapshot: null });
				continue;
			}
			const observed = this.#observed(agents.presentations, presentationId, binding.terminalId);
			presentations.push({
				presentationId,
				snapshot: {
					agent: observed?.agent ?? null,
					binding: agentBinding(presentationId, binding.terminalId),
					completion: observed?.completion ?? 'none',
					sequence: (observed?.sequence ?? 0n).toString(),
					state: observed?.state ?? 'unknown',
				},
			});
		}
		return {
			kind: 'states',
			presentations,
			reportRevision: agents.revision.toString(),
			workbenchRevision: snapshot.revision,
		};
	}

	/** Each Presentation's Panel with the report of the Agent its terminal runs. */
	#reports(
		snapshot: WorkbenchSnapshot,
		members: Map<string, DemoTuiMember>,
		presentationIds: readonly string[],
	): unknown {
		const agents = this.#source.agents();
		const presentations = [];
		for (const presentationId of presentationIds) {
			const member = members.get(presentationId);
			if (member === undefined) return { kind: 'failed', reason: 'not-found' };
			const { binding, panelId } = member;
			const observed =
				binding === null
					? undefined
					: this.#observed(agents.presentations, presentationId, binding.terminalId);
			presentations.push({
				panel: {
					binding,
					panelId,
					report:
						binding === null
							? null
							: {
									agent: observed?.agent ?? null,
									authoritySource: null,
									completion: observed?.completion ?? 'none',
									message: null,
									state: observed?.state ?? 'unknown',
								},
				},
				presentationId,
			});
		}
		return {
			kind: 'presentations-read',
			presentations,
			reportRevision: agents.revision.toString(),
			workbenchRevision: snapshot.revision,
		};
	}

	/** The Agent the Server observes in a Presentation's terminal, while it still shows that one. */
	#observed(
		agents: ReadonlyMap<string, WorkbenchAgentObservation>,
		presentationId: string,
		terminalId: string,
	): WorkbenchAgentObservation | undefined {
		const observed = agents.get(presentationId);
		return observed?.binding === `${this.#source.workerId}:${terminalId}` ? observed : undefined;
	}

	/** The title of the terminal `binding` names, while the Session still shows it there. */
	#title(members: Map<string, DemoTuiMember>, binding: DemoTuiAgentBinding): unknown {
		const member = members.get(binding.presentationId);
		const title = this.#source.title(binding.presentationId);
		if (
			member === undefined ||
			member.binding === null ||
			title === null ||
			!sameBinding(binding, agentBinding(binding.presentationId, member.binding.terminalId))
		) {
			return { kind: 'unavailable' };
		}
		const observed = observedTitle(title);
		const known = this.#titles.get(binding.presentationId);
		if (known?.title === observed) {
			return { kind: 'observed', revision: known.revision.toString(), title: observed };
		}
		this.#titleRevision += 1n;
		this.#titles.set(binding.presentationId, { revision: this.#titleRevision, title: observed });
		return { kind: 'observed', revision: this.#titleRevision.toString(), title: observed };
	}
}
