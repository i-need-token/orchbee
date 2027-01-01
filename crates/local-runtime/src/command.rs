//! Literal Windows and POSIX shell encoding is deterministic data translation on every host. User
//! Settings states the POSIX encoding, in which the terminal interface also shows an Agent's
//! command.
mod windows;
pub use orchbee_user_settings::posix_command_line::{posix_command_line, posix_shell_word};
pub use windows::windows_raw_command_encoded;
pub(crate) use windows::{
    literal as windows_powershell_literal, windows_agent_invocation, windows_cmd_agent_invocation,
    windows_script_line,
};
