import {
	DesktopProjectFolderAcquisitionMainEventSchema,
	DesktopProjectFolderAcquisitionRendererCommandSchema,
	DesktopProjectFolderAcquisitionRequestIdSchema,
	type DesktopProjectFolderAcquisitionRequestId,
} from '@orchbee/desktop-client-protocol';
import type {
	WorkbenchProjectFolderAcquisition,
	WorkbenchProjectFolderAcquisitionResult,
} from '../../workbench';

import { createBrowserRandomIdentifier } from '../../browser-random-identifier';

interface PendingSelection {
	readonly requestId: DesktopProjectFolderAcquisitionRequestId;
	resolve(result: WorkbenchProjectFolderAcquisitionResult): void;
}

const CONTROL_UNAVAILABLE: WorkbenchProjectFolderAcquisitionResult = {
	code: 'control-unavailable',
	kind: 'failed',
};

/** Asks Main for the folder a person chooses, one request at a time, until either end is gone. */
export class DesktopProjectFolderAcquisitionClient implements WorkbenchProjectFolderAcquisition {
	readonly #besideFolder: () => string | undefined;
	#pending: PendingSelection | undefined;
	readonly #port: MessagePort;
	#retired = false;

	/** The dialog opens beside the folder `besideFolder` names, in the home folder without one. */
	constructor(port: MessagePort, besideFolder: () => string | undefined = () => undefined) {
		this.#port = port;
		this.#besideFolder = besideFolder;
		port.addEventListener('message', this.#handleMessage);
		port.addEventListener('messageerror', this.#retire);
		port.addEventListener('close', this.#retire);
		port.start();
	}

	selectExistingFolder(): Promise<WorkbenchProjectFolderAcquisitionResult> {
		if (this.#retired) return Promise.resolve(CONTROL_UNAVAILABLE);
		if (this.#pending !== undefined) return Promise.resolve({ code: 'busy', kind: 'failed' });
		const requestId = DesktopProjectFolderAcquisitionRequestIdSchema.parse(
			`project-folder:${createBrowserRandomIdentifier()}`,
		);
		const result = new Promise<WorkbenchProjectFolderAcquisitionResult>((resolve) => {
			this.#pending = { requestId, resolve };
		});
		try {
			this.#port.postMessage(
				DesktopProjectFolderAcquisitionRendererCommandSchema.parse({
					besideFolder: this.#besideFolder(),
					requestId,
					type: 'desktop-project-folder-selection-requested',
				}),
			);
		} catch {
			this.#retire();
		}
		return result;
	}

	dispose(): void {
		this.#retire();
	}

	readonly #handleMessage = (event: MessageEvent<unknown>): void => {
		const parsed = DesktopProjectFolderAcquisitionMainEventSchema.safeParse(event.data);
		const pending = this.#pending;
		if (
			event.ports.length !== 0 ||
			!parsed.success ||
			pending === undefined ||
			parsed.data.requestId !== pending.requestId
		) {
			this.#retire();
			return;
		}
		this.#pending = undefined;
		pending.resolve(
			parsed.data.type === 'desktop-project-folder-acquisition-failed'
				? { code: parsed.data.code, kind: 'failed' }
				: parsed.data.result,
		);
	};

	readonly #retire = (): void => {
		if (this.#retired) return;
		this.#retired = true;
		this.#port.removeEventListener('message', this.#handleMessage);
		this.#port.removeEventListener('messageerror', this.#retire);
		this.#port.removeEventListener('close', this.#retire);
		this.#port.close();
		const pending = this.#pending;
		this.#pending = undefined;
		pending?.resolve(CONTROL_UNAVAILABLE);
	};
}
