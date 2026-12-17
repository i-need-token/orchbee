export {};

declare module 'react' {
	interface CSSProperties {
		[propertyName: `--ob-comp-floating-frame-${string}`]: string | number | undefined;
	}
}
