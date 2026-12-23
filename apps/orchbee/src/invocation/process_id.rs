//! The ID `process list` prints for one process and `process end` takes back: its PID and, in base
//! 36, the time it was created. A PID alone may name another process by the time it is typed.

use orchbee_workbench_protocol::ProcessReference;

const DIGITS: &[u8; 36] = b"0123456789abcdefghijklmnopqrstuvwxyz";

/// The process `id` names, written exactly as [`print`] writes it.
pub(crate) fn parse(id: &str) -> Option<ProcessReference> {
    let (pid, created) = id.split_once('-')?;
    let process = ProcessReference {
        pid: pid.parse().ok()?,
        created: u64::from_str_radix(created, 36).ok()?,
    };
    (process.pid > 0 && print(process) == id).then_some(process)
}

pub(crate) fn print(process: ProcessReference) -> String {
    let mut created = Vec::new();
    let mut rest = process.created;
    loop {
        // The remainder is below 36, so it fits every usize.
        created.push(char::from(DIGITS[(rest % 36) as usize]));
        rest /= 36;
        if rest == 0 {
            break;
        }
    }
    let created: String = created.into_iter().rev().collect();
    format!("{}-{created}", process.pid)
}

#[cfg(test)]
mod tests;
