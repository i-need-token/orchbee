import { markdownLinkTarget } from './markdown-links';

/** Where a document takes an image from. */
type MarkdownImageSource =
	/** The document itself, which holds the image's content. */
	| { readonly kind: 'content' }
	/** A file, by its path as the document writes it. */
	| { readonly kind: 'file'; readonly path: string }
	/** The web, over a connection that others on the way can read and change. */
	| { readonly kind: 'insecure' }
	/** Nowhere the preview shows an image from. */
	| { readonly kind: 'none' }
	/** The web, over https. */
	| { readonly kind: 'web' };

/** What `source` names, as a Markdown document or the HTML in it writes an image's source. */
export function markdownImageSource(source: string): MarkdownImageSource {
	const target = markdownLinkTarget(source);
	if (target.kind === 'path') return { kind: 'file', path: target.path };
	if (/^data:image\//iu.test(source)) return { kind: 'content' };
	if (/^https:/iu.test(source)) return { kind: 'web' };
	return { kind: /^http:/iu.test(source) ? 'insecure' : 'none' };
}
