//! Literal Windows and POSIX shell encoding is deterministic data translation on every host. User
//! Settings states the POSIX encoding, in which the terminal interface also shows an Agent's
//! command.
mod windows;
pub use orchbee_user_settings::posix_command_line::{posix_command_line, posix_shell_word};
pub(crate) use windows::{windows_cmd_program_invocation, windows_program_invocation};
pub use windows::{windows_encoded_command, windows_raw_command_encoded};
