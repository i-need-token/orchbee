import { AttachmentIdSchema, HostEpochSchema } from '@orchbee/terminal-protocol';
import {
	parseWorkbenchRequest,
	parseWorkbenchResponse,
	type SettingChange,
	type SettingsSnapshot,
	type WorkbenchRequest,
} from '@orchbee/workbench-client-protocol';
import type { TuiPage, TuiPageStream, TuiPageViewer, TuiStreamMode } from '@orchbee/web-tui';

import type { DemoTuiPageHandle, DemoTuiPlace } from '../programs';
import type { DemoStyleTable } from '../screen';
import { DemoTuiViewer, type DemoFrameClock, type DemoTerminal } from '../terminal';

/** The simulated Session as the page that plays its Server for the terminal interface reads it. */
export interface DemoTuiPageSource {
	readonly clock: DemoFrameClock;
	readonly styles: DemoStyleTable;
	/** The Worker every terminal of the Session runs on. */
	readonly workerId: string;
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
	/** Hears every publication, settings edit and terminal title change. */
	subscribe(listener: () => void): () => void;
}

/** What a stream sends: its first record, and the record that tells what changed since. */
interface DemoTuiFeed {
	readonly first: string | null;
	readonly next: () => string | null;
}

/** The outcomes a request the page serves no part of may be refused with, by the result's shape. */
const REFUSALS: readonly Readonly<Record<string, string>>[] = [
	{ kind: 'denied' },
	{ kind: 'unavailable', reason: 'service-unavailable' },
	{ kind: 'failed', reason: 'unavailable' },
	{ kind: 'unavailable' },
];
/** The most UTF-8 bytes of a title a Server publishes. */
const MAXIMUM_TITLE_BYTES = 1_024;

function readRequest(text: string): WorkbenchRequest | null {
	try {
		const value: unknown = JSON.parse(text);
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
 * Server: it answers what the interface reads of the Workbench and its settings at once, streams
 * each publication, settings edit and terminal title as it comes, and attaches the interface's
 * viewers to the Session's terminals. Settings live with the Session, apart from the Desktop
 * window's. Commands that would change the Workbench are refused as a Server that cannot serve
 * them refuses them, and so is any other request the page serves no part of.
 */
export class DemoTuiPage implements DemoTuiPageHandle {
	public readonly page: TuiPage;
	readonly #feeds = new Map<DemoTuiStream, () => string | null>();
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
		const request = readRequest(text);
		if (request === null || this.#disposed) return '';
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
			default:
				return this.#refuse(request);
		}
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
		const request = readRequest(text);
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
				let revision = this.#source.publication()?.revision ?? null;
				return {
					first: mode === 'state' ? record() : null,
					next: () => {
						const current = this.#source.publication()?.revision ?? null;
						if (current === revision) return null;
						revision = current;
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
				if (action.kind !== 'presentation-titles') return null;
				let last = '';
				const record = (): string | null => {
					const presentations = action.presentationIds.map((presentationId) =>
						this.#titleRow(presentationId),
					);
					const titles = JSON.stringify(presentations);
					if (titles === last) return null;
					last = titles;
					return encode({
						kind: 'workbench.panel-agent.result',
						outcome: { kind: 'presentation-titles', presentations },
						protocolVersion: 1,
						requestId: request.requestId,
						sessionId: request.sessionId,
					});
				};
				return { first: record(), next: record };
			}
			default:
				return null;
		}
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
