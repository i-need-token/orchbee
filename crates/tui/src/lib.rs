//! The platform-neutral part of the native Client's terminal interface: decoded host input,
//! terminal text projection and the line editor, terminal viewports and live views, the geometry of
//! the scrollbar, sidebar, and drawers, the presentation lifetime of TUI surfaces, the values the
//! Client's views hold about Agents, machines, Workspaces, and the host terminal, the canonical
//! xterm palette, the host's clocks as the interface reads them, and the cell frames a browser host
//! draws. It also builds for `wasm32-unknown-unknown`, so it performs no I/O and reads no clock or
//! environment of its own; the Workbench Client composes it with the native host.

pub mod agent_provider;
pub mod agent_unread;
pub mod child_drawer;
pub mod client_context;
pub mod frame;
pub mod host_appearance;
pub mod host_graphics;
pub mod machine_capacity;
pub mod machine_color;
pub mod machine_overview;
pub mod machine_refusal;
pub mod sidebar_width;
pub mod terminal_buffer_text;
pub mod terminal_events;
pub mod terminal_graphics;
pub mod terminal_links;
pub mod terminal_live_view;
pub mod terminal_scrollbar;
pub mod terminal_text;
pub mod terminal_viewport;
pub mod time;
pub mod tui_composition;
pub mod tui_presentation;
pub mod worktree_destination;
pub mod xterm_palette;
