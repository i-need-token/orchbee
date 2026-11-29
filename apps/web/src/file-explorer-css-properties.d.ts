export {};

declare module 'react' {
	interface CSSProperties {
		[propertyName: `--ob-comp-explorer-${string}`]: string | number | undefined;
	}
}
