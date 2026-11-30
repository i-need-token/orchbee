export {};

declare module 'react' {
	interface CSSProperties {
		[propertyName: `--ob-comp-markdown-preview-${string}`]: string | number | undefined;
	}
}
