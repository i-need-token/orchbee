import { AttachmentIdSchema, HostEpochSchema } from '@orchbee/terminal-protocol';
import {
	parseWorkbenchRequest,
	parseWorkbenchResponse,
	WorkbenchRequestIdSchema,
	type SettingChange,
	type SettingsSnapshot,
	type TerminalPresentationId,
	type WorkbenchRequest,
	type WorkbenchResponse,
} from '@orchbee/workbench-client-protocol';
import type { TuiPage, TuiPageStream, TuiPageViewer, TuiStreamMode } from '@orchbee/web-tui';
import { z } from 'zod';

import type { WorkbenchAgentConfirmation } from '../../../workbench';
import type { DemoTuiPageHandle, DemoTuiPlace } from '../programs';
import type { DemoStyleTable } from '../screen';
import { DemoTuiViewer, type DemoFrameClock, type DemoTerminal } from '../terminal';
import { DemoTuiReads, type DemoTuiReadSource } from './DemoTuiReads';

/** The simulated Session as the page that plays its Server for the terminal interface reads it. */
export interface DemoTuiPageSource extends Pick<
	DemoTuiReadSource,
	'agents' | 'git' | 'snapshot' | 'workerId'
> {
	readonly clock: DemoFrameClock;
	readonly styles: DemoStyleTable;
	/**
	 * The Server's records of answering the Agents' routine confirmations, by the Presentation whose
	 * terminal runs each Agent.
	 */
	confirmations(): ReadonlyMap<TerminalPresentationId, WorkbenchAgentConfirmation>;
	/** The last publication's revision, with its snapshot as the Server serves it, in JSON. */
	publication(): { readonly json: string; readonly revision: string } | null;
	/** A terminal by the identity the Server binds it by, with the Presentation that shows it. */
	terminal(
		terminalId: string,
	): { readonly presentationId: string; readonly terminal: DemoTerminal } | null;
	/** The identity and title of the terminal a Presentation shows, while the Session holds it. */
	presentation(
		presentationId: string,
	): { readonly terminalId: string; readonly title: string } | null;
	/** The Tab a Presentation stands in, while the Workbench holds it. */
	place(presentationId: string): DemoTuiPlace | null;
	settings(): SettingsSnapshot;
	editSettings(changes: readonly SettingChange[]): SettingsSnapshot;
	/**
	 * Hears every publication, report of an Agent, edit of the settings, terminal title change and
	 * change of the confirmation records.
	 */
	subscribe(listener: () => void): () => void;
}

/** What a stream sends: its first record, and the record that tells what changed since. */
interface DemoTuiFeed {
	readonly first: string | null;
	readonly next: () => string | null;
}

/** A read of the Panel Agent that answers with one row per Presentation it names. */
type DemoTuiRowsRequest = Extract<WorkbenchRequest, { readonly kind: 'workbench.panel-agent' }>;

type ConfirmationView = Extract<
	Extract<WorkbenchResponse, { kind: 'workbench.panel-agent.result' }>['outcome'],
	{ kind: 'confirmations' }
>['presentations'][number]['confirmation'];

/** The outcomes a request the page serves no part of may be refused with, by the result's shape. */
const REFUSALS: readonly Readonly<Record<string, string>>[] = [
	{ kind: 'denied' },
	{ kind: 'unavailable', reason: 'service-unavailable' },
	{ kind: 'failed', reason: 'unavailable' },
	{ kind: 'unavailable' },
];
/** The most UTF-8 bytes of a title a Server publishes. */
const MAXIMUM_TITLE_BYTES = 1_024;

/**
 * A read or change of the Session's Agents view, which the Workbench's own requests do not carry:
 * the terminal interface reads it around each read of the Session's Agents.
 */
const AgentViewRequestSchema = z.strictObject({
	action: z.looseObject({ kind: z.string() }),
	kind: z.literal('agent.view'),
	protocolVersion: z.literal(1),
	requestId: WorkbenchRequestIdSchema,
	sessionId: z.string(),
});

function readJson(text: string): unknown {
	try {
		const value: unknown = JSON.parse(text);
		return value;
	} catch {
		return null;
	}
}

function readRequest(value: unknown): WorkbenchRequest | null {
	try {
		return parseWorkbenchRequest(value);
	} catch {
		return null;
	}
}

function admitted(response: unknown): boolean {
	try {
		parseWorkbenchResponse(response);
		return true;
	} catch {
		return false;
	}
}

/** `response` as its frame's payload, once it holds to the protocol; empty, read as lost, otherwise. */
function encode(response: unknown): string {
	try {
		parseWorkbenchResponse(response);
		return JSON.stringify(response);
	} catch (error) {
		reportError(error);
		return '';
	}
}

function snapshotResult(requestId: string, snapshot: string): string {
	return `{"kind":"workbench.snapshot.result","protocolVersion":1,"requestId":${JSON.stringify(requestId)},"outcome":{"kind":"available","snapshot":${snapshot}}}`;
}

/** A terminal's title as a Server publishes it: stripped, and none where nothing printable is left. */
function publishedTitle(title: string): string | null {
	const stripped = title.trim();
	if (stripped.length === 0 || /\p{Cc}/u.test(stripped)) return null;
	return new TextEncoder().encode(stripped).length <= MAXIMUM_TITLE_BYTES ? stripped : null;
}

class DemoTuiStream implements TuiPageStream {
	readonly #onClose: () => void;
	readonly #records: string[] = [];
	#closed = false;

	public constructor(onClose: () => void) {
		this.#onClose = onClose;
	}

	public push(record: string): void {
		if (!this.#closed) this.#records.push(record);
	}

	public next(): string | undefined {
		return this.#records.shift();
	}

	public close(): void {
		if (this.#closed) return;
		this.#closed = true;
		this.#records.length = 0;
		this.#onClose();
	}
}

/**
 * The page the terminal interface reaches the simulated Session through, in the place of its
 * Server: it answers what the interface reads of the Workbench, its Agents, its Git and its
 * settings at once, from what the Workbench beside it shows; streams each publication, report of an
 * Agent, settings edit, terminal title and record of answering an Agent's confirmations as it comes;
 * and attaches the interface's viewers to the Session's terminals. Its settings are the Session's,
 * which the Desktop window reads and edits too. Commands that would change the Workbench are
 * refused as a Server that cannot serve them refuses them, and so is any other request the page
 * serves no part of.
 */
export class DemoTuiPage implements DemoTuiPageHandle {
	public readonly hostEpoch: string;
	public readonly page: TuiPage;
	/** The Server answers the Agents' routine confirmations, which the interface then follows. */
	public readonly session: readonly string[] = ['agent-confirmation'];
	readonly #feeds = new Map<DemoTuiStream, () => string | null>();
	readonly #reads: DemoTuiReads;
	readonly #source: DemoTuiPageSource;
	readonly #stopListening: () => void;
	readonly #viewers = new Set<{
		readonly presentationId: string;
		readonly viewer: DemoTuiViewer;
	}>();
	readonly #wake: () => void;
	#disposed = false;

	public constructor(source: DemoTuiPageSource, wake: () => void) {
		this.#source = source;
		this.#wake = wake;
		this.#reads = new DemoTuiReads({
			agents: () => source.agents(),
			git: (workspaceId) => source.git(workspaceId),
			snapshot: () => source.snapshot(),
			title: (presentationId) => source.presentation(presentationId)?.title ?? null,
			workerId: source.workerId,
		});
		this.hostEpoch = this.#reads.hostEpoch;
		this.page = {
			attach: (terminal, attachment, hostEpoch) => this.#attach(terminal, attachment, hostEpoch),
			subscribe: (request, mode) => this.#subscribe(request, mode),
			workbench: (request) => this.#answer(request),
		};
		this.#stopListening = source.subscribe(() => this.#changed());
	}

	public shownTab(): DemoTuiPlace | null {
		let shown: DemoTuiPlace | null = null;
		for (const { presentationId, viewer } of this.#viewers) {
			const place = viewer.paused ? null : this.#source.place(presentationId);
			if (place === null) continue;
			if (
				shown !== null &&
				(shown.tabId !== place.tabId || shown.workspaceId !== place.workspaceId)
			) {
				return null;
			}
			shown = place;
		}
		return shown;
	}

	public dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#stopListening();
		for (const stream of this.#feeds.keys()) stream.close();
		for (const { viewer } of this.#viewers) viewer.detach();
	}

	#answer(text: string): string {
		if (this.#disposed) return '';
		const value = readJson(text);
		const view = AgentViewRequestSchema.safeParse(value);
		if (view.success) return this.#agentView(view.data);
		const request = readRequest(value);
		if (request === null) return '';
		switch (request.kind) {
			case 'workbench.snapshot.read': {
				const publication = this.#source.publication();
				return publication === null ? '' : snapshotResult(request.requestId, publication.json);
			}
			case 'workbench.publication.read': {
				const publication = this.#source.publication();
				if (publication === null) return '';
				return publication.revision === request.knownRevision
					? encode({
							kind: 'workbench.publication.result',
							outcome: { kind: 'current', revision: publication.revision },
							protocolVersion: 1,
							requestId: request.requestId,
						})
					: `{"kind":"workbench.publication.result","protocolVersion":1,"requestId":${JSON.stringify(request.requestId)},"outcome":{"kind":"published","publications":[${publication.json}]}}`;
			}
			case 'workbench.settings': {
				const { operation } = request;
				const snapshot =
					operation.kind === 'edit'
						? this.#source.editSettings(operation.changes)
						: this.#source.settings();
				return encode({
					kind: 'workbench.settings.result',
					outcome:
						operation.kind === 'edit'
							? { changed: true, outcome: 'edited', snapshot }
							: { outcome: 'current', snapshot },
					protocolVersion: 1,
					requestId: request.requestId,
					sessionId: request.sessionId,
				});
			}
			case 'workbench.command':
				return encode({
					kind: 'workbench.command.result',
					outcome: { kind: 'unavailable', reason: 'service-unavailable' },
					protocolVersion: 1,
					requestId: request.requestId,
				});
			case 'workbench.panel-agent':
				return this.#read(request, this.#reads.panelAgent(request));
			case 'workbench.panel-metadata':
				return this.#read(request, this.#reads.panelMetadata(request));
			case 'workbench.workspace-metadata':
				return this.#read(request, this.#reads.workspaceMetadata(request));
			case 'workbench.workspace-git':
				return this.#read(request, this.#reads.workspaceGit(request));
			default:
				return this.#refuse(request);
		}
	}

	/** `response` to `request`; a read the page serves no part of is refused. */
	#read(request: WorkbenchRequest, response: unknown): string {
		return response === null ? this.#refuse(request) : encode(response);
	}

	/**
	 * The Session's Agents view: the page plays no plugin, so the view is the built-in one, which
	 * nothing sets or clears.
	 */
	#agentView(request: z.infer<typeof AgentViewRequestSchema>): string {
		const snapshot = this.#source.snapshot();
		let outcome: Readonly<Record<string, unknown>>;
		if (snapshot?.sessionId !== request.sessionId) {
			outcome = { kind: 'failed', reason: 'sessionMismatch' };
		} else if (request.action.kind === 'read') {
			outcome = { kind: 'available', snapshot: { revision: '0', spec: null } };
		} else {
			outcome = { kind: 'failed', reason: 'unavailable' };
		}
		return JSON.stringify({
			kind: 'agent.view.result',
			outcome,
			protocolVersion: 1,
			requestId: request.requestId,
			sessionId: request.sessionId,
		});
	}

	/** Refuses a request the page serves no part of, with the first refusal its result admits. */
	#refuse(request: WorkbenchRequest): string {
		const correlation = {
			kind: `${request.kind}.result`,
			protocolVersion: 1,
			requestId: request.requestId,
			...('sessionId' in request ? { sessionId: request.sessionId } : {}),
		};
		for (const outcome of REFUSALS) {
			const response = { ...correlation, outcome };
			if (admitted(response)) return JSON.stringify(response);
		}
		return '';
	}

	#subscribe(text: string, mode: TuiStreamMode): TuiPageStream {
		const request = readRequest(readJson(text));
		const feed = request === null || this.#disposed ? null : this.#feed(request, mode);
		const stream = new DemoTuiStream(() => {
			this.#feeds.delete(stream);
		});
		if (feed === null) return stream;
		this.#feeds.set(stream, feed.next);
		if (feed.first !== null) stream.push(feed.first);
		return stream;
	}

	/** What a stream of `request` sends; null for a stream that stays silent. */
	#feed(request: WorkbenchRequest, mode: TuiStreamMode): DemoTuiFeed | null {
		switch (request.kind) {
			case 'workbench.snapshot.read': {
				const record = (): string | null => {
					const publication = this.#source.publication();
					return publication === null ? null : snapshotResult(request.requestId, publication.json);
				};
				// The Session's changes count every report of an Agent too, which is a change of the
				// Session that no publication carries.
				const revision = (): string =>
					`${this.#source.publication()?.revision ?? ''}:${mode === 'invalidations' ? this.#source.agents().revision : ''}`;
				let last = revision();
				return {
					first: mode === 'state' ? record() : null,
					next: () => {
						const current = revision();
						if (current === last) return null;
						last = current;
						return record();
					},
				};
			}
			case 'workbench.settings': {
				const record = (snapshot: SettingsSnapshot): string =>
					encode({
						kind: 'workbench.settings.result',
						outcome: { outcome: 'current', snapshot },
						protocolVersion: 1,
						requestId: request.requestId,
						sessionId: request.sessionId,
					});
				let revision = this.#source.settings().revision;
				return {
					first: record(this.#source.settings()),
					next: () => {
						const snapshot = this.#source.settings();
						if (snapshot.revision === revision) return null;
						revision = snapshot.revision;
						return record(snapshot);
					},
				};
			}
			case 'workbench.panel-agent': {
				const { action } = request;
				switch (action.kind) {
					case 'presentation-titles':
						return this.#rows(request, action.kind, action.presentationIds, (presentationId) =>
							this.#titleRow(presentationId),
						);
					case 'confirmations':
						return this.#rows(request, action.kind, action.presentationIds, (presentationId) =>
							this.#confirmationRow(presentationId),
						);
					default:
						return null;
				}
			}
			default:
				return null;
		}
	}

	/** A stream of a read's row for each Presentation it names, sent again as any row changes. */
	#rows(
		request: DemoTuiRowsRequest,
		kind: 'confirmations' | 'presentation-titles',
		presentationIds: readonly TerminalPresentationId[],
		row: (presentationId: TerminalPresentationId) => Record<string, unknown>,
	): DemoTuiFeed {
		let last = '';
		const record = (): string | null => {
			const presentations = presentationIds.map((presentationId) => row(presentationId));
			const rows = JSON.stringify(presentations);
			if (rows === last) return null;
			last = rows;
			return encode({
				kind: 'workbench.panel-agent.result',
				outcome: { kind, presentations },
				protocolVersion: 1,
				requestId: request.requestId,
				sessionId: request.sessionId,
			});
		};
		return { first: record(), next: record };
	}

	/** How the Server answers the confirmations of the Agent `presentationId` shows, as it says it. */
	#confirmationRow(presentationId: TerminalPresentationId): Record<string, unknown> {
		const shown = this.#source.presentation(presentationId);
		if (shown === null) return { binding: null, confirmation: null, presentationId };
		const view = this.#source.confirmations().get(presentationId);
		// Automatic answers are off in the demo. The wire format still needs the wait field.
		const confirmation: ConfirmationView = view === undefined ? null : { ...view, wait: null };
		return {
			binding: { terminalId: shown.terminalId, workerId: this.#source.workerId },
			confirmation,
			presentationId,
		};
	}

	#titleRow(presentationId: string): Record<string, unknown> {
		const shown = this.#source.presentation(presentationId);
		if (shown === null) return { binding: null, presentationId, title: { kind: 'unavailable' } };
		return {
			binding: { terminalId: shown.terminalId, workerId: this.#source.workerId },
			presentationId,
			title: { kind: 'observed', title: publishedTitle(shown.title) },
		};
	}

	#attach(terminalId: string, attachment: string, epoch: string): TuiPageViewer | undefined {
		const found = this.#disposed ? null : this.#source.terminal(terminalId);
		const attachmentId = AttachmentIdSchema.safeParse(attachment);
		const hostEpoch = HostEpochSchema.safeParse(epoch);
		if (found === null || found.terminal.disposed || !attachmentId.success || !hostEpoch.success) {
			return undefined;
		}
		const entry = {
			presentationId: found.presentationId,
			viewer: new DemoTuiViewer({
				attachmentId: attachmentId.data,
				clock: this.#source.clock,
				hostEpoch: hostEpoch.data,
				onDetach: () => {
					this.#viewers.delete(entry);
				},
				styles: this.#source.styles,
				terminal: found.terminal,
				wake: this.#wake,
			}),
		};
		this.#viewers.add(entry);
		return entry.viewer;
	}

	#changed(): void {
		let pushed = false;
		for (const [stream, next] of this.#feeds) {
			const record = next();
			if (record === null) continue;
			stream.push(record);
			pushed = true;
		}
		if (pushed) this.#wake();
	}
}
