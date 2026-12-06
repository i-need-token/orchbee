import type { ReactElement } from 'react';

import { Codicon } from '../../../../../codicon/Codicon';
import { DesktopFileBar, type DesktopChange } from '../../../../../desktop-file-bar/DesktopFileBar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { WindowCaption } from '../../../../../window-caption/WindowCaption';
import styles from './ReviewWindow.module.css';

/** A line of a diff: whether the change took it away or added it, its number and its text. */
interface DiffLine {
	readonly change: 'added' | 'removed';
	readonly number: number;
	readonly text: string;
}

// The buffer module as the port changed it: the forward to Zig it took away, then the start of the
// Rust it wrote. Code is English in every page language.
const LINES: readonly DiffLine[] = [
	{ change: 'removed', number: 1, text: '//! node:buffer, forwarded to src/buffer.zig' },
	{ change: 'removed', number: 2, text: 'tolva_bridge::zig_module!(buffer);' },
	{ change: 'added', number: 1, text: '//! node:buffer, ported from src/buffer.zig' },
	{ change: 'added', number: 2, text: 'use std::cmp::Ordering;' },
	{ change: 'added', number: 3, text: 'use tolva_bridge::{Allocator, JsResult};' },
	{ change: 'added', number: 4, text: 'use tolva_core::{JsError, JsValue, Realm};' },
	{ change: 'added', number: 5, text: '' },
	{ change: 'added', number: 6, text: '/// Bytes JavaScript sees as a Uint8Array.' },
	{ change: 'added', number: 7, text: 'pub struct Buffer {' },
	{ change: 'added', number: 8, text: '    alloc: Allocator,' },
	{ change: 'added', number: 9, text: '    bytes: Box<[u8]>,' },
	{ change: 'added', number: 10, text: '}' },
	{ change: 'added', number: 11, text: '' },
	{ change: 'added', number: 12, text: 'impl Buffer {' },
	{
		change: 'added',
		number: 13,
		text: '    pub fn alloc(realm: &Realm, len: usize) -> JsResult<Self> {',
	},
	{ change: 'added', number: 14, text: '        let alloc = realm.allocator();' },
];

// What the port changed, as Source Control lists it: each module's crate, the Zig it forwarded
// from, and the allocator the crates share.
const CHANGES: readonly DesktopChange[] = [
	{ name: 'lib.rs', folder: 'crates/buffer/src', status: 'modified' },
	{ name: 'alloc.rs', folder: 'crates/bridge/src', status: 'modified' },
	{ name: 'lib.rs', folder: 'crates/http/src', status: 'untracked' },
	{ name: 'lib.rs', folder: 'crates/http2/src', status: 'untracked' },
	{ name: 'lib.rs', folder: 'crates/fetch/src', status: 'untracked' },
	{ name: 'server.zig', folder: 'src/http', status: 'modified' },
	{ name: 'session.zig', folder: 'src/http2', status: 'modified' },
	{ name: 'fetch.zig', folder: 'src/fetch', status: 'modified' },
];

const SIGNS = { added: '+', removed: '-' } as const;

/**
 * The desktop application in its light look with its Sidebar hidden, where a change is reviewed:
 * under the Tab strip, which starts with the sidebar button and the Session switcher, the diff of
 * one file the port changed, and beside it the File Bar, whose Source Control lists every changed
 * file and whose top row ends with the window's caption glyphs, as Windows draws them over the
 * page's top end. It lays out at the size of whatever holds it, and the diff gives way to the File
 * Bar where little room is left. It is a picture labelled by `label`.
 */
export function ReviewWindow({ label }: { label: string }): ReactElement {
	return (
		<div className={styles['window']} data-theme='light' role='img' aria-label={label}>
			<div className={styles['main']}>
				<DesktopTabStrip title='Port' state='done' caption={false} sidebarHidden />
				<div className={styles['diff']}>
					<div className={styles['file']}>
						<Codicon name='file' />
						<span>lib.rs</span>
						<span className={styles['folder']}>crates/buffer/src</span>
					</div>
					{LINES.map((line) => (
						<div
							className={styles['line']}
							data-change={line.change}
							key={`${line.change}:${line.number}`}
						>
							<span className={styles['number']}>{line.number}</span>
							<span className={styles['sign']}>{SIGNS[line.change]}</span>
							<span>{line.text}</span>
						</div>
					))}
				</div>
			</div>
			<div className={styles['bar']}>
				<DesktopFileBar branch='port/rust' changes={CHANGES} />
				<span className={styles['caption']}>
					<WindowCaption placement='overlay' />
				</span>
			</div>
		</div>
	);
}
