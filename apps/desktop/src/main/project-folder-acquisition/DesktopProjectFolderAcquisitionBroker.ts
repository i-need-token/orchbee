import {
	DesktopProjectFolderAcquisitionMainEventSchema,
	DesktopProjectFolderAcquisitionRendererCommandSchema,
	type DesktopProjectFolderAcquisitionFailureCode,
	type DesktopProjectFolderAcquisitionRequestId,
	type DesktopProjectFolderAcquisitionResult,
} from '@orchbee/desktop-client-protocol';
import type { MessageEvent, MessagePortMain } from 'electron';

export type DesktopProjectFolderAcquisitionBrokerResult =
	| DesktopProjectFolderAcquisitionResult
	| { readonly code: DesktopProjectFolderAcquisitionFailureCode; readonly kind: 'failed' };

export interface DesktopProjectFolderAcquisitionBrokerRuntime {
	selectExistingFolder(besideFolder?: string): Promise<DesktopProjectFolderAcquisitionBrokerResult>;
}

/** Answers one window's requests for a folder, one at a time, until its page or port is gone. */
export class DesktopProjectFolderAcquisitionBroker {
	#activeRequestId: DesktopProjectFolderAcquisitionRequestId | undefined;
	#disposed = false;
	readonly #port: MessagePortMain;
	readonly #runtime: DesktopProjectFolderAcquisitionBrokerRuntime;
	#started = false;

	constructor(port: MessagePortMain, runtime: DesktopProjectFolderAcquisitionBrokerRuntime) {
		this.#port = port;
		this.#runtime = runtime;
	}

	start(): void {
		if (this.#started || this.#disposed) return;
		this.#started = true;
		this.#port.on('message', this.#handleMessage);
		this.#port.on('close', this.#handleClose);
		this.#port.start();
	}

	dispose(): void {
		this.#retire(true);
	}

	readonly #handleClose = (): void => this.#retire(false);

	readonly #handleMessage = (event: MessageEvent): void => {
		if (this.#disposed) return;
		const parsed = DesktopProjectFolderAcquisitionRendererCommandSchema.safeParse(event.data);
		if (event.ports.length !== 0 || !parsed.success) {
			this.#retire(true);
			return;
		}
		const { besideFolder, requestId } = parsed.data;
		if (this.#activeRequestId !== undefined) {
			if (this.#activeRequestId !== requestId) this.#postFailed(requestId, 'busy');
			return;
		}
		this.#activeRequestId = requestId;
		void this.#select(requestId, besideFolder);
	};

	async #select(
		requestId: DesktopProjectFolderAcquisitionRequestId,
		besideFolder: string | undefined,
	): Promise<void> {
		let result: DesktopProjectFolderAcquisitionBrokerResult;
		try {
			result = await this.#runtime.selectExistingFolder(besideFolder);
		} catch {
			result = { code: 'dialog-failed', kind: 'failed' };
		}
		this.#activeRequestId = undefined;
		if (result.kind === 'failed') this.#postFailed(requestId, result.code);
		else this.#post({ requestId, result, type: 'desktop-project-folder-acquisition-completed' });
	}

	#postFailed(
		requestId: DesktopProjectFolderAcquisitionRequestId,
		code: DesktopProjectFolderAcquisitionFailureCode,
	): void {
		this.#post({ code, requestId, type: 'desktop-project-folder-acquisition-failed' });
	}

	#post(event: Parameters<typeof DesktopProjectFolderAcquisitionMainEventSchema.parse>[0]): void {
		if (this.#disposed) return;
		try {
			this.#port.postMessage(DesktopProjectFolderAcquisitionMainEventSchema.parse(event));
		} catch {
			this.#retire(true);
		}
	}

	#retire(closePort: boolean): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#port.off('message', this.#handleMessage);
		this.#port.off('close', this.#handleClose);
		if (closePort) this.#port.close();
	}
}
