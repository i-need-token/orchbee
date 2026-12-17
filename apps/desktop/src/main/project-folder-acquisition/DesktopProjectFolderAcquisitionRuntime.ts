import type { DesktopProjectFolderAcquisitionResult } from '@orchbee/desktop-client-protocol';
import { app, dialog, type BrowserWindow, type OpenDialogOptions } from 'electron';
import { createOrchbeeIntl, resolveOrchbeeLocale, workbenchMessages } from '@orchbee/i18n';
import { dirname } from 'node:path';

import type { DesktopProjectFolderAcquisitionBrokerResult } from './DesktopProjectFolderAcquisitionBroker';
import {
	resolveSelectedProjectFolder,
	type SelectedProjectFolderValidationResult,
} from './resolveSelectedProjectFolder';
import { createProjectFolder, type NewProjectFolderCreationResult } from './createProjectFolder';

interface NativeFolderSelection {
	readonly canceled: boolean;
	readonly filePaths: readonly string[];
}

export interface DesktopProjectFolderAcquisitionRuntimeDependencies {
	readonly homeFolder: () => string;
	readonly resolveSelectedFolder: (path: string) => Promise<SelectedProjectFolderValidationResult>;
	readonly showOpenDialog: (
		window: BrowserWindow,
		options: OpenDialogOptions,
	) => Promise<NativeFolderSelection>;
}

const defaultDependencies: DesktopProjectFolderAcquisitionRuntimeDependencies = {
	homeFolder: () => app.getPath('home'),
	resolveSelectedFolder: resolveSelectedProjectFolder,
	showOpenDialog: (window, options) => dialog.showOpenDialog(window, options),
};

export class DesktopProjectFolderAcquisitionRuntime {
	readonly #dependencies: DesktopProjectFolderAcquisitionRuntimeDependencies;
	readonly #window: BrowserWindow;

	constructor(
		window: BrowserWindow,
		dependencies: DesktopProjectFolderAcquisitionRuntimeDependencies = defaultDependencies,
	) {
		this.#window = window;
		this.#dependencies = dependencies;
	}

	/**
	 * Lets the person choose one folder. Electron opens a dialog that names no folder in Downloads,
	 * so it starts beside `besideFolder`, as VS Code's starts beside the open folder, else in home.
	 */
	async selectExistingFolder(
		besideFolder?: string,
	): Promise<DesktopProjectFolderAcquisitionBrokerResult> {
		let nativeSelection: NativeFolderSelection;
		try {
			nativeSelection = await this.#dependencies.showOpenDialog(this.#window, {
				defaultPath:
					besideFolder === undefined ? this.#dependencies.homeFolder() : dirname(besideFolder),
				properties: ['openDirectory'],
			});
		} catch {
			return { code: 'dialog-failed', kind: 'failed' };
		}
		if (nativeSelection.canceled) {
			return { kind: 'cancelled' } satisfies DesktopProjectFolderAcquisitionResult;
		}
		const selectedPath = nativeSelection.filePaths[0];
		if (nativeSelection.filePaths.length !== 1 || selectedPath === undefined) {
			return { code: 'validation-failed', kind: 'failed' };
		}
		return this.#dependencies.resolveSelectedFolder(selectedPath);
	}

	createFolder(
		parentPath: string,
		name: string,
		isCurrent: () => boolean,
	): Promise<NewProjectFolderCreationResult> {
		return createProjectFolder(parentPath, name, isCurrent);
	}

	async reportUnacknowledgedCreation(path: string, knownCreated: boolean): Promise<void> {
		const intl = createOrchbeeIntl(resolveOrchbeeLocale(app.getPreferredSystemLanguages()));
		const options = {
			buttons: [intl.formatMessage(workbenchMessages.resourceClose)],
			detail: path,
			message: intl.formatMessage(
				knownCreated
					? workbenchMessages.projectNewFolderRetained
					: workbenchMessages.projectNewFolderUnknown,
			),
			type: 'warning' as const,
		};
		if (!this.#window.isDestroyed()) {
			try {
				await dialog.showMessageBox(this.#window, options);
				return;
			} catch {
				// The renderer window can disappear while Main still owns the receipt.
			}
		}
		await dialog.showMessageBox(options);
	}
}
