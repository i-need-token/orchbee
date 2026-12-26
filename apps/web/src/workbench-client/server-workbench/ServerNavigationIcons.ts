import {
	WORKBENCH_PROTOCOL_VERSION,
	parseWorkbenchRequest,
	type WorkbenchNavigationIcons as PublishedNavigationIcons,
	type WorkbenchRequest,
	type WorkbenchResponse,
} from '@orchbee/workbench-client-protocol';

import {
	navigationIconSymbolId,
	parseNavigationIconColor,
	type NavigationIconChoice,
} from '../../navigation-icon';
import type {
	WorkbenchNavigationIconChoices,
	WorkbenchNavigationIconRefusal,
	WorkbenchNavigationIcons,
	WorkbenchNavigationIconTarget,
} from '../../workbench';
import { notifyEachListener } from '../contained-client-fault';
import {
	decodeWorkbenchResponse,
	encodeWorkbenchRequest,
	type ServerConnection,
	type ServerSubscription,
} from '../server-connection';
import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import type { ServerWorkbenchAnswer, ServerWorkbenchSession } from './ServerWorkbenchSession';

/** The Server answers a choice at once, so a later answer was lost. */
const REPLY_MILLISECONDS = 10_000;
/** The least time between two choices sent: a color dragged across its area sends a few of them. */
const SEND_SPACING_MILLISECONDS = 250;

type Choices = Readonly<Record<string, NavigationIconChoice>>;
type PublishedChoice = PublishedNavigationIcons['workspaces'][number]['choice'];
type IconsResult = Extract<
	WorkbenchResponse,
	{ readonly kind: 'workbench.navigation-icons.result' }
>;
type FailureReason = Extract<IconsResult['outcome'], { readonly kind: 'failed' }>['reason'];

/** What the Session answered a choice with. */
type Answer =
	| { readonly kind: 'chosen'; readonly revision: bigint }
	/** The Project or Workspace is gone, and its row with it: there is nothing to say. */
	| { readonly kind: 'gone' }
	| { readonly kind: 'refused'; readonly reason: WorkbenchNavigationIconRefusal['reason'] };

/** How each of the Session's refusals reads to the person; null where there is nothing to say. */
const REFUSALS: Readonly<Record<FailureReason, WorkbenchNavigationIconRefusal['reason'] | null>> = {
	denied: 'failed',
	full: 'images-full',
	'image-too-large': 'image-too-large',
	'invalid-choice': 'unusable',
	'not-found': null,
	unavailable: 'failed',
};

/** A choice the person made that the Session's stream does not show yet. */
interface PendingChoice {
	/** Null returns the icon to what it is without a choice. */
	readonly choice: NavigationIconChoice | null;
	/** The revision of the Session's icons that holds the choice, once the Session took it. */
	revision: bigint | null;
	sent: boolean;
	readonly target: WorkbenchNavigationIconTarget;
}

interface ServerNavigationIconsOptions {
	readonly connection: Pick<ServerConnection, 'subscribe'>;
	readonly session: Pick<ServerWorkbenchSession, 'ask'>;
	readonly sessionId: string;
}

function targetKey(target: WorkbenchNavigationIconTarget): string {
	return target.kind === 'project'
		? `project:${target.projectId}`
		: `workspace:${target.workspaceId}`;
}

function samePicture(
	first: NavigationIconChoice['picture'],
	second: NavigationIconChoice['picture'],
): boolean {
	if (first === undefined || second === undefined) return first === second;
	if (first.kind === 'letters') return second.kind === 'letters' && first.text === second.text;
	if (first.kind === 'symbol') return second.kind === 'symbol' && first.symbol === second.symbol;
	if (first.kind === 'shape') return second.kind === 'shape' && first.shape === second.shape;
	return second.kind === 'image' && first.source === second.source;
}

function sameChoice(
	first: NavigationIconChoice | null,
	second: NavigationIconChoice | null,
): boolean {
	if (first === null || second === null) return first === second;
	return first.color === second.color && samePicture(first.picture, second.picture);
}

/** Whether two sets of choices hold the same objects for the same identifiers. */
function sameChoices(first: Choices, second: Choices): boolean {
	const identifiers = Object.keys(first);
	return (
		identifiers.length === Object.keys(second).length &&
		identifiers.every((identifier) => first[identifier] === second[identifier])
	);
}

/**
 * A picture the Session publishes as this window draws it. A symbol this build has no drawing for,
 * as one a newer Client chose, is left out, so the icon shows what it does without a picture.
 */
function shownPicture(picture: PublishedChoice['picture']): NavigationIconChoice['picture'] {
	if (picture?.kind !== 'symbol') return picture;
	const symbol = navigationIconSymbolId(picture.symbol);
	return symbol === null ? undefined : { kind: 'symbol', symbol };
}

/** A choice the Session publishes as this window draws it; null where nothing of it is left. */
function shownChoice(published: PublishedChoice): NavigationIconChoice | null {
	const { color } = published;
	const picture = shownPicture(published.picture);
	if (color === undefined && picture === undefined) return null;
	return {
		...(color === undefined ? {} : { color }),
		...(picture === undefined ? {} : { picture }),
	};
}

/** The published choices by identifier, keeping the object of each choice that did not change. */
function shownChoices(
	published: readonly (readonly [string, PublishedChoice])[],
	before: Choices,
): Choices {
	const shown = new Map<string, NavigationIconChoice>();
	for (const [identifier, choice] of published) {
		const next = shownChoice(choice);
		if (next === null) continue;
		const earlier = before[identifier] ?? null;
		shown.set(identifier, earlier !== null && sameChoice(earlier, next) ? earlier : next);
	}
	return Object.fromEntries(shown);
}

/** The published choices of one kind with the person's own choices that are not published yet. */
function withPending(
	published: Choices,
	pending: Iterable<PendingChoice>,
	kind: WorkbenchNavigationIconTarget['kind'],
): Choices {
	const shown = new Map(Object.entries(published));
	for (const { choice, target } of pending) {
		if (target.kind !== kind) continue;
		const identifier = target.kind === 'project' ? target.projectId : target.workspaceId;
		if (choice === null) shown.delete(identifier);
		else shown.set(identifier, choice);
	}
	return Object.fromEntries(shown);
}

/** A choice as a request carries it: the color as `#rrggbb`, which the Session checks itself. */
function requestedChoice(choice: NavigationIconChoice): Record<string, unknown> {
	return {
		...(choice.color === undefined
			? {}
			: { color: parseNavigationIconColor(choice.color) ?? choice.color }),
		...(choice.picture === undefined ? {} : { picture: choice.picture }),
	};
}

function readAnswer(answer: ServerWorkbenchAnswer, requestId: string): Answer {
	if (
		answer.kind !== 'answered' ||
		answer.response.kind !== 'workbench.navigation-icons.result' ||
		answer.response.requestId !== requestId
	) {
		return { kind: 'refused', reason: 'failed' };
	}
	const { outcome } = answer.response;
	if (outcome.kind === 'chosen') return { kind: 'chosen', revision: BigInt(outcome.revision) };
	if (outcome.kind !== 'failed') return { kind: 'refused', reason: 'failed' };
	const reason = REFUSALS[outcome.reason];
	return reason === null ? { kind: 'gone' } : { kind: 'refused', reason };
}

/**
 * The icons people chose for the Session's Projects and Workspaces, as its Server keeps them. One
 * State stream that this window holds while it is connected carries every choice whole; a later
 * revision replaces the one shown, and a failed or closed stream keeps the last.
 *
 * A choice shows at once and goes to the Server after it: the newest choice of each Project or
 * Workspace, one request at a time and no more than four a second, so a color dragged across its
 * area costs a few requests. The choice shows until the stream reaches the revision the Server
 * answered it with, then the stream shows what the Session keeps. A choice the Server refuses, or
 * whose answer is lost, returns to what the Session keeps, and `subscribeToRefusals` says why.
 */
export class ServerNavigationIcons implements WorkbenchNavigationIcons {
	readonly #connection: ServerNavigationIconsOptions['connection'];
	readonly #listeners = new Set<() => void>();
	readonly #pending = new Map<string, PendingChoice>();
	readonly #refusalListeners = new Set<(refusal: WorkbenchNavigationIconRefusal) => void>();
	readonly #session: ServerNavigationIconsOptions['session'];
	readonly #sessionId: string;
	#choices: WorkbenchNavigationIconChoices = { projects: {}, workspaces: {} };
	#disposed = false;
	#observation: ServerSubscription | null = null;
	#published: {
		readonly projects: Choices;
		readonly revision: bigint;
		readonly workspaces: Choices;
	} = { projects: {}, revision: 0n, workspaces: {} };
	#sending = false;
	#sentAt = Number.NEGATIVE_INFINITY;
	#timer: ReturnType<typeof setTimeout> | null = null;

	constructor({ connection, session, sessionId }: ServerNavigationIconsOptions) {
		this.#connection = connection;
		this.#session = session;
		this.#sessionId = sessionId;
		this.#observe();
	}

	getSnapshot = (): WorkbenchNavigationIconChoices => this.#choices;

	subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	subscribeToRefusals = (
		listener: (refusal: WorkbenchNavigationIconRefusal) => void,
	): (() => void) => {
		this.#refusalListeners.add(listener);
		return () => this.#refusalListeners.delete(listener);
	};

	choose = (target: WorkbenchNavigationIconTarget, choice: NavigationIconChoice | null): void => {
		if (this.#disposed) return;
		const kept =
			choice === null || (choice.color === undefined && choice.picture === undefined)
				? null
				: choice;
		// A choice still on its way keeps its answer to itself: this one takes its place.
		this.#pending.set(targetKey(target), { choice: kept, revision: null, sent: false, target });
		this.#show();
		this.#sendNext();
	};

	dispose(): void {
		this.#disposed = true;
		this.#observation?.close();
		this.#observation = null;
		if (this.#timer !== null) clearTimeout(this.#timer);
		this.#timer = null;
		this.#pending.clear();
		this.#listeners.clear();
		this.#refusalListeners.clear();
	}

	/** Shows the published choices with the person's own, and tells the listeners of a change. */
	#show(): void {
		const pending = [...this.#pending.values()];
		const projects = withPending(this.#published.projects, pending, 'project');
		const workspaces = withPending(this.#published.workspaces, pending, 'workspace');
		if (
			sameChoices(projects, this.#choices.projects) &&
			sameChoices(workspaces, this.#choices.workspaces)
		) {
			return;
		}
		this.#choices = { projects, workspaces };
		notifyEachListener(this.#listeners, 'source-listener', (listener) => listener());
	}

	/** Sends the oldest choice not sent yet, once no other is on its way and the spacing has passed. */
	#sendNext(): void {
		if (this.#disposed || this.#sending || this.#timer !== null) return;
		const next = [...this.#pending].find(([, pending]) => !pending.sent);
		if (next === undefined) return;
		const wait = this.#sentAt + SEND_SPACING_MILLISECONDS - Date.now();
		if (wait > 0) {
			this.#timer = setTimeout(() => {
				this.#timer = null;
				this.#sendNext();
			}, wait);
			return;
		}
		const [key, pending] = next;
		this.#send(key, pending);
	}

	#send(key: string, pending: PendingChoice): void {
		pending.sent = true;
		this.#sending = true;
		this.#sentAt = Date.now();
		const requestId = createWorkbenchRequestId();
		const settle = (answer: Answer): void => {
			this.#sending = false;
			this.#settle(key, pending, answer);
			this.#sendNext();
		};
		let request: WorkbenchRequest;
		try {
			request = parseWorkbenchRequest({
				action: {
					choice: pending.choice === null ? null : requestedChoice(pending.choice),
					kind: 'choose',
					target: pending.target,
				},
				kind: 'workbench.navigation-icons',
				protocolVersion: WORKBENCH_PROTOCOL_VERSION,
				requestId,
				sessionId: this.#sessionId,
			});
		} catch {
			settle({ kind: 'refused', reason: 'failed' });
			return;
		}
		this.#session.ask(request, REPLY_MILLISECONDS).then(
			(answer) => settle(readAnswer(answer, requestId)),
			() => settle({ kind: 'refused', reason: 'failed' }),
		);
	}

	#settle(key: string, pending: PendingChoice, answer: Answer): void {
		// A later choice of the same Project or Workspace took this one's place and answers for it.
		if (this.#disposed || this.#pending.get(key) !== pending) return;
		if (answer.kind === 'chosen') {
			pending.revision = answer.revision;
			this.#dropPublished();
			this.#show();
			return;
		}
		this.#pending.delete(key);
		const { target } = pending;
		const kept =
			(target.kind === 'project'
				? this.#published.projects[target.projectId]
				: this.#published.workspaces[target.workspaceId]) ?? null;
		this.#show();
		// A lost answer says nothing where the Session shows the choice all the same.
		if (answer.kind !== 'refused' || sameChoice(pending.choice, kept)) return;
		const refusal: WorkbenchNavigationIconRefusal = { reason: answer.reason };
		notifyEachListener(this.#refusalListeners, 'source-listener', (listener) => listener(refusal));
	}

	/** Forgets each of the person's choices that the stream has reached. */
	#dropPublished(): void {
		for (const [key, pending] of this.#pending) {
			if (pending.revision !== null && pending.revision <= this.#published.revision) {
				this.#pending.delete(key);
			}
		}
	}

	#encode(requestId: string): Uint8Array | null {
		try {
			return encodeWorkbenchRequest(
				parseWorkbenchRequest({
					action: { kind: 'current' },
					kind: 'workbench.navigation-icons',
					protocolVersion: WORKBENCH_PROTOCOL_VERSION,
					requestId,
					sessionId: this.#sessionId,
				}),
			);
		} catch {
			return null;
		}
	}

	/** Keeps the shown choices unless `record` carries a later revision of them. */
	#adopt(record: Uint8Array, requestId: string): void {
		if (this.#disposed) return;
		let response: WorkbenchResponse;
		try {
			response = decodeWorkbenchResponse(record);
		} catch {
			return;
		}
		if (
			response.kind !== 'workbench.navigation-icons.result' ||
			response.requestId !== requestId ||
			response.outcome.kind !== 'current'
		) {
			return;
		}
		const { icons } = response.outcome;
		const revision = BigInt(icons.revision);
		if (revision <= this.#published.revision) return;
		this.#published = {
			projects: shownChoices(
				icons.projects.map(({ choice, projectId }) => [projectId, choice]),
				this.#published.projects,
			),
			revision,
			workspaces: shownChoices(
				icons.workspaces.map(({ choice, workspaceId }) => [workspaceId, choice]),
				this.#published.workspaces,
			),
		};
		this.#dropPublished();
		this.#show();
	}

	#observe(): void {
		const requestId = createWorkbenchRequestId();
		const request = this.#encode(requestId);
		if (request === null) return;
		try {
			const observation = this.#connection.subscribe('state', request, {
				onClosed: () => {
					if (this.#observation === observation) this.#observation = null;
				},
				onFrame: (_kind, record) => {
					if (this.#observation === observation) this.#adopt(record, requestId);
				},
				// Every frame holds every choice, so a gap loses nothing.
				onGap: () => undefined,
			});
			this.#observation = observation;
		} catch {
			// The connection has ended, which its Workbench session reports.
		}
	}
}
