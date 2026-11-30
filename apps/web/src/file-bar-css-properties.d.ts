export {};

declare module 'react' {
	interface CSSProperties {
		[propertyName: `--ob-comp-file-bar-${string}`]: string | number | undefined;
	}
}
