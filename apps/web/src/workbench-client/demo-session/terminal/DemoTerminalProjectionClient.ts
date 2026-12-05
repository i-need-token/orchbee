import { AttachmentIdSchema, HostEpochSchema } from '@orchbee/terminal-protocol';
import {
	ProjectedAttachmentBootstrapSchema,
	type TerminalPresentationId,
} from '@orchbee/workbench-client-protocol';

import type { TerminalGeometry } from '@orchbee/terminal-protocol';
import type {
	TerminalProjectionClient,
	TerminalProjectionRequest,
} from '../../terminal-projection';
import type { DemoIdentifiers } from '../DemoIdentifiers';
import type { DemoStyleTable } from '../screen';
import { DemoTerminalAttachment } from './DemoTerminalAttachment';
import type { DemoFrameClock } from './DemoFrameClock';
import type { DemoTerminal } from './DemoTerminal';

/**
 * The bootstrap contract requires a theme, and only a renderer's theme participant reads it. The
 * demo offers no Host theme transaction, so the window paints default-coded cells in its own theme
 * and these never paint, as for a Server terminal.
 */
const UNREAD_BOOTSTRAP_THEME = {
	colorScheme: 'dark',
	defaultBackgroundRgb: 0,
	defaultCursorRgb: null,
	defaultForegroundRgb: 0xff_ff_ff,
	palette: Array.from({ length: 256 }, () => 0),
} as const;

/** A demo terminal by its Presentation, with the identity its bootstrap names it by. */
export interface DemoProjectedTerminal {
	readonly terminal: DemoTerminal;
	readonly terminalId: string;
}

/**
 * Attaches a surface to the demo terminal a Presentation shows, in place of the Server's projection
 * of a Host terminal. Every surface gets its own attachment, which ends when the surface releases it.
 */
export class DemoTerminalProjectionClient implements TerminalProjectionClient {
	readonly #attachments = new Set<DemoTerminalAttachment>();
	readonly #clock: DemoFrameClock;
	readonly #find: (presentationId: TerminalPresentationId) => DemoProjectedTerminal | null;
	readonly #hostEpoch: string;
	readonly #identifiers: DemoIdentifiers;
	readonly #styles: DemoStyleTable;
	#disposed = false;

	public constructor(options: {
		readonly clock: DemoFrameClock;
		readonly find: (presentationId: TerminalPresentationId) => DemoProjectedTerminal | null;
		readonly identifiers: DemoIdentifiers;
		readonly styles: DemoStyleTable;
	}) {
		this.#clock = options.clock;
		this.#find = options.find;
		this.#identifiers = options.identifiers;
		this.#styles = options.styles;
		this.#hostEpoch = options.identifiers.next();
	}

	public dispose(): void {
		this.#disposed = true;
		for (const attachment of this.#attachments) attachment.close();
		this.#attachments.clear();
	}

	public open(
		presentationId: TerminalPresentationId,
		geometry: TerminalGeometry,
	): TerminalProjectionRequest {
		const found = this.#disposed ? null : this.#find(presentationId);
		if (found === null || found.terminal.disposed) {
			return {
				release: () => undefined,
				result: Promise.reject(new Error('The demo Session runs no terminal for this Panel.')),
			};
		}
		const attachmentId = AttachmentIdSchema.parse(this.#identifiers.next());
		const hostEpoch = HostEpochSchema.parse(this.#hostEpoch);
		const attachment = new DemoTerminalAttachment({
			attachmentId,
			clock: this.#clock,
			geometry,
			hostEpoch,
			styles: this.#styles,
			terminal: found.terminal,
		});
		this.#attachments.add(attachment);
		const bootstrap = ProjectedAttachmentBootstrapSchema.parse({
			attachmentId,
			canInput: true,
			canResize: true,
			capabilityRevision: '1',
			creationId: this.#identifiers.next(),
			hostEpoch,
			terminalId: found.terminalId,
			terminalOutcome: null,
			theme: { operationId: null, revision: '0', terminal: UNREAD_BOOTSTRAP_THEME },
		});
		return {
			release: () => {
				this.#attachments.delete(attachment);
				attachment.close();
			},
			result: Promise.resolve({ bootstrap, transport: attachment.transport }),
		};
	}
}
