/** Windows's names for devices, which no file or folder takes whatever follows their first dot. */
const WINDOWS_DEVICE = /^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])$/iu;

/** Whether a folder of this system can hold an item of a name that comes from another machine. */
export function admitsFileName(name: string): boolean {
	if (name === '' || name === '.' || name === '..') return false;
	if (name.includes('/') || name.includes('\0')) return false;
	if (process.platform !== 'win32') return true;
	const stem = (name.split('.')[0] ?? '').trimEnd();
	return (
		!/[<>:"\\|?*]/u.test(name) &&
		![...name].some((character) => character.charCodeAt(0) < 32) &&
		!/[. ]$/u.test(name) &&
		!WINDOWS_DEVICE.test(stem)
	);
}
