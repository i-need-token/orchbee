import {
	AttachmentIdSchema,
	CreationIdSchema,
	HostEpochSchema,
	TerminalIdSchema,
	type TerminalGeometry,
} from '@orchbee/terminal-protocol';

import type { TerminalProjectionClient, TerminalProjectionRequest } from '../workbench-client';
import { PreviewAttachment } from './PreviewAttachment';
import type { PreviewTerminal } from './PreviewTerminal';

/**
 * Projects the preview's one terminal for every surface, in the Server workbench's place: a Panel
 * opens a surface that sizes the terminal while it holds its control, and an island opens a view.
 */
export class PreviewProjectionClient implements Pick<TerminalProjectionClient, 'open' | 'view'> {
	readonly #terminal: PreviewTerminal;
	readonly #view: Pick<Window, 'requestAnimationFrame'>;
	readonly #hostEpoch = HostEpochSchema.parse(identifier(1));
	readonly #terminalId = TerminalIdSchema.parse(identifier(2));
	#next = 3;

	constructor(terminal: PreviewTerminal, view: Pick<Window, 'requestAnimationFrame'>) {
		this.#terminal = terminal;
		this.#view = view;
	}

	open(_presentationId: unknown, geometry: TerminalGeometry): TerminalProjectionRequest {
		return this.#attach(geometry, true);
	}

	view(_presentationId: unknown, takesInput: boolean): TerminalProjectionRequest {
		return this.#attach(null, takesInput);
	}

	#attach(geometry: TerminalGeometry | null, takesControl: boolean): TerminalProjectionRequest {
		const attachment = new PreviewAttachment({
			attachmentId: AttachmentIdSchema.parse(identifier(this.#next++)),
			creationId: CreationIdSchema.parse(identifier(this.#next++)),
			geometry,
			hostEpoch: this.#hostEpoch,
			takesControl,
			terminal: this.#terminal,
			terminalId: this.#terminalId,
			view: this.#view,
		});
		return {
			release: () => attachment.close(),
			result: Promise.resolve({ bootstrap: attachment.bootstrap, transport: attachment.transport }),
		};
	}
}

function identifier(value: number): string {
	return value.toString(16).padStart(32, '0');
}
