//! Control sequences for the console this process is attached to.

use std::{
    fs::OpenOptions,
    io::{self, Write as _},
};

use ::windows::Win32::System::Console::{
    ENABLE_PROCESSED_OUTPUT, ENABLE_VIRTUAL_TERMINAL_PROCESSING,
};

/// Has the console act on `sequence`, wherever the output of this process goes. The console reads
/// its bytes in a code page that the person's programs set, so only ASCII arrives as it is.
pub fn write_console_sequence(sequence: &[u8]) -> io::Result<()> {
    let mut console = OpenOptions::new().read(true).write(true).open("CONOUT$")?;
    // A shell takes the console out of its escape-sequence mode once a program ends, and the
    // console then draws a control character instead of acting on it.
    let mode = winapi_util::console::mode(&console)?;
    let acting = mode | ENABLE_PROCESSED_OUTPUT.0 | ENABLE_VIRTUAL_TERMINAL_PROCESSING.0;
    if acting != mode {
        winapi_util::console::set_mode(&console, acting)?;
    }
    let written = console.write_all(sequence);
    if acting != mode {
        winapi_util::console::set_mode(&console, mode)?;
    }
    written
}
