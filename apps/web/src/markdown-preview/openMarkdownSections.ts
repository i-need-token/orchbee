/** Opens the collapsed sections that hide an element, which a section's own summary is not. */
export function openMarkdownSections(element: Element): void {
	let hidden = element;
	let section = hidden.closest('details');
	while (section !== null) {
		if (hidden.closest('summary')?.parentElement !== section) section.open = true;
		if (section.parentElement === null) return;
		hidden = section.parentElement;
		section = hidden.closest('details');
	}
}
