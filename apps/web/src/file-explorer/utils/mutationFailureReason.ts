import { fileExplorerMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { FileError } from '../../file-session';
import { readFailureReason } from './readFailureReason';

/**
 * Why a file operation of the Explorer failed, as the Explorer words it after the item's name. VS
 * Code quotes the file system's error; the backend sends a code, which Orchbee words.
 */
export function mutationFailureReason(error: FileError): MessageDescriptor {
	switch (error.code) {
		case 'busy':
			return fileExplorerMessages.mutationFailureBusy;
		case 'disk-full':
			return fileExplorerMessages.mutationFailureDiskFull;
		case 'exists':
			return fileExplorerMessages.mutationFailureExists;
		case 'undo-expired':
			return fileExplorerMessages.mutationFailureExpired;
		case 'invalid-name':
		case 'unrepresentable-name':
			return fileExplorerMessages.mutationFailureInvalidName;
		case 'link-target-outside':
		case 'outside-scope':
			return fileExplorerMessages.mutationFailureOutsideScope;
		case 'read-only':
			return fileExplorerMessages.mutationFailureReadOnly;
		case 'timeout':
			return fileExplorerMessages.mutationFailureTimeout;
		case 'too-large':
			return fileExplorerMessages.mutationFailureTooManyFiles;
		case 'trash-failed':
		case 'trash-unavailable':
			return fileExplorerMessages.mutationFailureTrash;
		default:
			return readFailureReason(error);
	}
}
