import { webContentFilePath } from '@orchbee/workbench-client-protocol';

/** The path of the file an address is of, as its machine writes it; null for an address of the web. */
export function webPageFilePath(url: string): string | null {
	return url.startsWith('file:') ? webContentFilePath(url) : null;
}
