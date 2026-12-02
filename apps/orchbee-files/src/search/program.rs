//! The rg program search runs: the file beside this process's executable, never one on `PATH`,
//! whose SHA-256 must equal the digest the cohort's `file-bar.json` declares for it. Staging writes
//! that digest from the program `ripgrep.json` pins, and the macOS release signing from the program
//! it signed. It is hashed before the process's first spawn and again before any spawn once its
//! size, modification time or, on macOS and Linux, its device and inode changed, so a file replaced
//! while this process runs is hashed again before its next spawn. A missing or different file leaves
//! search unavailable until the declared bytes are back, and a sidecar that cannot be read leaves it
//! unavailable for the life of this process, which reads the sidecar once. The check catches a
//! damaged, stale or wrong file, not a writer that races a spawn: whoever can replace rg can replace
//! this executable beside it.

use std::{
    fs::File,
    io::{self, Read},
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock, PoisonError},
    time::SystemTime,
};

use orchbee_local_runtime::{FileBarDigests, LogLevel, LogValue, log_event};
use sha2::{Digest, Sha256};

const FILE_NAME: &str = if cfg!(windows) { "rg.exe" } else { "rg" };

/// The sibling rg and what its bytes were found to be.
pub(super) struct Program {
    /// Where rg lies and the digest it must have; none when this process's executable or the
    /// cohort's `file-bar.json` cannot be read.
    expected: OnceLock<Option<(PathBuf, [u8; 32])>>,
    /// The file as it was when last hashed, and whether its digest was the declared one.
    checked: Mutex<Option<Checked>>,
}

struct Checked {
    identity: Identity,
    declared: bool,
}

/// What tells one file from its replacement without reading it.
#[derive(Clone, Copy, Eq, PartialEq)]
struct Identity {
    len: u64,
    modified: Option<SystemTime>,
    #[cfg(unix)]
    device: u64,
    #[cfg(unix)]
    inode: u64,
}

impl Program {
    pub(super) const fn new() -> Self {
        Self {
            expected: OnceLock::new(),
            checked: Mutex::new(None),
        }
    }

    /// The program to spawn; `None` while the sibling rg is missing or not the declared one.
    pub(super) fn verified(&self) -> Option<PathBuf> {
        let (path, expected) = self.expected.get_or_init(expected).as_ref()?;
        let identity = identity(path).ok()?;
        // Held while hashing, so concurrent spawns wait for one check instead of each reading the
        // file. The lock guards no invariant a panic could break.
        let mut checked = self.checked.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(previous) = checked
            .as_ref()
            .filter(|previous| previous.identity == identity)
        {
            return previous.declared.then(|| path.clone());
        }
        // The identity read before hashing is kept, so a file that changes while it is read is
        // hashed again before the next spawn. A refusal is logged once for each state of the file.
        let declared = match digest(path) {
            Ok(actual) if actual == *expected => true,
            Ok(_) => {
                log_event(LogLevel::Warning, "rg-refused", &[]);
                false
            }
            Err(error) => {
                log_event(
                    LogLevel::Warning,
                    "rg-refused",
                    &[("error", LogValue::from(error.kind()))],
                );
                false
            }
        };
        *checked = Some(Checked { identity, declared });
        declared.then(|| path.clone())
    }
}

/// The sibling rg and the digest the cohort's `file-bar.json` declares for it.
fn expected() -> Option<(PathBuf, [u8; 32])> {
    let executable = orchbee_local_runtime::current_executable().ok()?;
    let directory = executable.parent()?;
    let digests = FileBarDigests::read(directory)
        .inspect_err(|error| {
            log_event(
                LogLevel::Warning,
                "rg-refused",
                &[("error", LogValue::from(error.kind()))],
            );
        })
        .ok()?;
    let hex = digests.ripgrep_sha256();
    let mut digest = [0_u8; 32];
    for (byte, pair) in digest.iter_mut().zip(hex.as_bytes().chunks(2)) {
        let pair = std::str::from_utf8(pair).ok()?;
        *byte = u8::from_str_radix(pair, 16).ok()?;
    }
    Some((directory.join(FILE_NAME), digest))
}

fn identity(path: &Path) -> io::Result<Identity> {
    let metadata = std::fs::metadata(path)?;
    #[cfg(unix)]
    let (device, inode) = {
        use std::os::unix::fs::MetadataExt;
        (metadata.dev(), metadata.ino())
    };
    Ok(Identity {
        len: metadata.len(),
        modified: metadata.modified().ok(),
        #[cfg(unix)]
        device,
        #[cfg(unix)]
        inode,
    })
}

/// The SHA-256 of the regular file at `path`.
fn digest(path: &Path) -> io::Result<[u8; 32]> {
    let mut file = File::open(path)?;
    if !file.metadata()?.is_file() {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    let mut hash = Sha256::new();
    let mut buffer = vec![0_u8; 64 * 1024];
    loop {
        let count = file.read(&mut buffer)?;
        if count == 0 {
            break;
        }
        hash.update(&buffer[..count]);
    }
    Ok(hash.finalize().into())
}
