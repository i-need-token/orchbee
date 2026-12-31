//! Cancels the escape sequence a program stopped inside, in the terminal the Keeper holds for it.
//! It writes one CAN there, as the program itself could: a terminal takes it as the end of the
//! sequence it is in and ignores it otherwise. It neither reads the terminal nor touches the
//! program.
//!
//! On macOS and Linux the terminal is a device the Worker opens. On Windows it is a console, which
//! only a helper of its own (`console_helper`) can write to.

use std::io;

use orchbee_local_runtime::Holding;

/// `CAN`, which ends the escape sequence a terminal is in.
const CANCEL: &[u8] = b"\x18";

/// Cancels the sequence the terminal of `holding` is in. The write is bounded; what the terminal
/// makes of it shows in its Host.
#[cfg(unix)]
pub(crate) fn cancel(holding: &Holding) -> io::Result<()> {
    use nix::fcntl::OFlag;
    use std::{fs::OpenOptions, io::Write as _, os::unix::fs::OpenOptionsExt as _};
    // The Keeper keeps the terminal's other end, so its device names no other terminal meanwhile.
    let device = holding.device.as_ref().ok_or(io::ErrorKind::NotFound)?;
    OpenOptions::new()
        .write(true)
        .custom_flags((OFlag::O_NOCTTY | OFlag::O_NONBLOCK).bits())
        .open(device)?
        .write_all(CANCEL)
}

/// Cancels the sequence the terminal of `holding` is in. The write is bounded; what the terminal
/// makes of it shows in its Host.
#[cfg(windows)]
pub(crate) fn cancel(holding: &Holding) -> io::Result<()> {
    CANCEL_OUTPUT.run(holding.program, None)
}

/// Writes the CAN to the console the helper is attached to.
#[cfg(windows)]
pub(crate) const CANCEL_OUTPUT: crate::console_helper::Deed = crate::console_helper::Deed {
    option: "--cancel-output",
    act: |_| orchbee_local_runtime::write_console_sequence(CANCEL),
};
