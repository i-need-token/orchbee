import { MARKDOWN_ATTRIBUTES, MARKDOWN_FLAGS } from '../../../markdown-markup';

/** React properties of an element of a document. */
export type MarkdownElementProperties = Readonly<Record<string, boolean | string>>;

/** The properties of an element that the sanitizer kept. */
export function markdownElementProperties(element: Element): MarkdownElementProperties {
	const properties: Record<string, boolean | string> = {};
	for (const [attribute, property] of MARKDOWN_ATTRIBUTES) {
		const value = element.getAttribute(attribute);
		if (value !== null) properties[property] = value;
	}
	for (const flag of MARKDOWN_FLAGS) {
		if (element.hasAttribute(flag)) properties[flag] = true;
	}
	return properties;
}
