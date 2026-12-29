// What a Windows program asks the system loader for, read from the file; nothing is run.

// The data directories that name libraries: those loaded with the program, then those loaded at a
// first call. Each is a table of `size`-byte entries with the address of a name at `name`, and ends
// with an empty entry.
const tables = [
	{ directory: 1, size: 20, name: 12 },
	{ directory: 13, size: 32, name: 4 },
];

/** The names of the libraries that a 64-bit Windows program or library loads. */
export function loadedLibraries(image) {
	const header = image.readUInt32LE(0x3c);
	const optional = header + 24;
	if (image.readUInt16BE(0) !== 0x4d5a || image.readUInt32BE(header) !== 0x50450000)
		throw new Error('Not a Windows program');
	if (image.readUInt16LE(optional) !== 0x20b) throw new Error('Not a 64-bit Windows program');
	const firstSection = optional + image.readUInt16LE(header + 20);
	const sections = Array.from({ length: image.readUInt16LE(header + 6) }, (_, index) => {
		const entry = firstSection + 40 * index;
		return {
			address: image.readUInt32LE(entry + 12),
			size: Math.max(image.readUInt32LE(entry + 8), image.readUInt32LE(entry + 16)),
			offset: image.readUInt32LE(entry + 20),
		};
	});
	const offsetOf = (address) => {
		const section = sections.find(
			(candidate) => address >= candidate.address && address < candidate.address + candidate.size,
		);
		if (section === undefined) throw new Error('A library table lies outside every section');
		return address - section.address + section.offset;
	};
	const directories = image.readUInt32LE(optional + 108);
	return tables.flatMap(({ directory, size, name }) => {
		const address =
			directory < directories ? image.readUInt32LE(optional + 112 + 8 * directory) : 0;
		const names = [];
		if (address === 0) return names;
		for (let entry = offsetOf(address); image.readUInt32LE(entry + name) !== 0; entry += size) {
			const start = offsetOf(image.readUInt32LE(entry + name));
			names.push(image.toString('latin1', start, image.indexOf(0, start)));
		}
		return names;
	});
}
