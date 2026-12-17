//! The reviewed Restart Manager adapter that reads which processes hold a file open: one session
//! per file, which registers only that file and ends on every path. The Windows file-holder read of
//! [`crate::process_observation`] is its only caller; the crate README's safety contract lists
//! every invariant the unsafe blocks below rely on.
use std::{os::windows::ffi::OsStrExt, path::Path};

use windows::{
    Win32::{
        Foundation::{ERROR_MORE_DATA, ERROR_SUCCESS, FILETIME},
        System::RestartManager::{
            CCH_RM_SESSION_KEY, RM_PROCESS_INFO, RmEndSession, RmGetList, RmRegisterResources,
            RmStartSession,
        },
    },
    core::{PCWSTR, PWSTR},
};

#[cfg(test)]
#[deny(unsafe_code)]
mod tests;

/// The most processes one file's read takes in; a file that more hold open is not read.
const MAXIMUM_HOLDERS: u32 = 64;
/// The room of the first list, enough for a file that a few processes hold.
const FIRST_ROOM: u32 = 8;
/// How many lists one read takes when more processes hold the file than a list had room for.
const ATTEMPTS: usize = 3;

/// The processes that hold `file`, a full path, open, each as its ID and creation time in 100 ns
/// units since 1601: none when the path holds a NUL, when Windows cannot list them, or when more
/// than [`MAXIMUM_HOLDERS`] hold it.
pub(crate) fn holders(file: &Path) -> Option<Vec<(u32, u64)>> {
    let mut name: Vec<u16> = file.as_os_str().encode_wide().collect();
    if name.contains(&0) {
        return None;
    }
    name.push(0);
    let session = Session::start()?;
    session.register(&name)?;
    session.list()
}

/// A started Restart Manager session, which its drop ends.
struct Session(u32);

impl Session {
    fn start() -> Option<Self> {
        let mut handle = 0;
        let mut key = [0_u16; CCH_RM_SESSION_KEY as usize + 1];
        // SAFETY: `handle` is a writable u32 and `key` an owned buffer of the session key's length
        // with its NUL, which the call writes; the reserved flags are zero.
        let status = unsafe { RmStartSession(&mut handle, None, PWSTR(key.as_mut_ptr())) };
        (status == ERROR_SUCCESS).then_some(Self(handle))
    }

    fn register(&self, name: &[u16]) -> Option<()> {
        let names = [PCWSTR(name.as_ptr())];
        // SAFETY: the session is live; `name` is a NUL-terminated UTF-16 path that outlives the
        // call, and the call reads as many names as the live slice `names` holds; no application or
        // service is registered.
        let status = unsafe { RmRegisterResources(self.0, Some(&names), None, None) };
        (status == ERROR_SUCCESS).then_some(())
    }

    fn list(&self) -> Option<Vec<(u32, u64)>> {
        let mut room = FIRST_ROOM;
        for _ in 0..ATTEMPTS {
            let mut processes = vec![RM_PROCESS_INFO::default(); usize::try_from(room).ok()?];
            let (mut needed, mut written, mut reasons) = (0, room, 0);
            // SAFETY: the session is live; `processes` is an owned buffer of `room` entries, and
            // `written`, the count passed in, is `room`, so the call writes at most that many;
            // `needed`, `written` and `reasons` are writable u32s.
            let status = unsafe {
                RmGetList(
                    self.0,
                    &mut needed,
                    &mut written,
                    Some(processes.as_mut_ptr()),
                    &mut reasons,
                )
            };
            if status == ERROR_SUCCESS {
                processes.truncate(usize::try_from(written.min(room)).ok()?);
                return Some(
                    processes
                        .iter()
                        .map(|process| {
                            let unique = process.Process;
                            (unique.dwProcessId, filetime(unique.ProcessStartTime))
                        })
                        .collect(),
                );
            }
            if status != ERROR_MORE_DATA || needed <= room || needed > MAXIMUM_HOLDERS {
                return None;
            }
            room = needed;
        }
        None
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        // SAFETY: the handle is the one a successful `RmStartSession` returned, ended here once.
        let _ = unsafe { RmEndSession(self.0) };
    }
}

/// A `FILETIME` as one number of 100 ns units since 1601, as a process's creation time reads.
fn filetime(time: FILETIME) -> u64 {
    u64::from(time.dwHighDateTime) << 32 | u64::from(time.dwLowDateTime)
}
