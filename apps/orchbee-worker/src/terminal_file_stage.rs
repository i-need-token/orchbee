//! Stores the chunks of a file the Server hands this Worker for one of its terminals in this
//! machine's temporary folder, under a name it chooses from the original, and answers where the
//! completed file is, so the Client can type that path into the terminal.
//!
//! The folder is `orchbee-paste` in the system temporary folder, named with the account's user ID
//! on macOS and Linux, where `/tmp` is shared. It admits only this account; a folder another
//! account owns or can reach, or a link at its name, is refused, never repaired. A file is written
//! under a hidden partial name and takes its own name only once complete, so a terminal never reads
//! part of one. A file's first chunk also deletes files there older than seven days, and partial
//! copies untouched for an hour, on a thread that ends after one look at the folder: nothing else
//! cleans it.
//!
//! Writes run on a helper thread under a short deadline, as the cwd probe does: a stalled
//! filesystem must not keep the serving thread from reading the Terminal Host.

use std::{
    fs,
    io::{self, Seek, SeekFrom, Write},
    num::NonZeroU64,
    path::{Path, PathBuf},
    time::{Duration, SystemTime},
};

use orchbee_capability_node_protocol::{
    FilePathStyle, FileStageChunk, FileTransferId, StoredFilePath, TerminalFileStageOutcome,
    TerminalFileStageRequest, TerminalFileStageResult,
};
use orchbee_local_runtime::private_filesystem;
use orchbee_local_worker_protocol::WorkerId;

use crate::bounded_helper::HelperPool;

/// A write that has not answered by then is answered as not written and its late result dropped.
const WRITE_DEADLINE: Duration = Duration::from_secs(2);
/// Writes still running, stalled ones included; at two, a chunk is answered as not written.
static WRITES: HelperPool = HelperPool::new(2);
/// One cleanup at a time; a file's first chunk does not start another while one runs.
static SWEEPS: HelperPool = HelperPool::new(1);
const KEPT_FOR: Duration = Duration::from_secs(7 * 24 * 60 * 60);
const PARTIAL_KEPT_FOR: Duration = Duration::from_secs(60 * 60);
/// The most entries one cleanup looks at.
const SWEPT_ENTRIES: usize = 4096;
const PARTIAL_PREFIX: &str = ".partial-";
const STEM_BYTES: usize = 120;
const EXTENSION_CHARACTERS: usize = 16;
/// How many numbered names a file tries before a name with its transfer ID.
const NUMBERED_NAMES: u32 = 99;

/// `$TMPDIR` where it is an absolute path, else `/tmp`, on macOS too, whatever the standard library
/// would answer there without `$TMPDIR`.
#[cfg(unix)]
fn temporary_folder() -> PathBuf {
    std::env::var_os("TMPDIR")
        .map(PathBuf::from)
        .filter(|folder| folder.is_absolute())
        .unwrap_or_else(|| PathBuf::from("/tmp"))
}

/// `%TEMP%`, as Windows answers it.
#[cfg(windows)]
fn temporary_folder() -> PathBuf {
    std::env::temp_dir()
}

#[cfg(windows)]
const PATH_STYLE: FilePathStyle = FilePathStyle::Windows;
#[cfg(not(windows))]
const PATH_STYLE: FilePathStyle = FilePathStyle::Posix;

pub(crate) fn stage(
    request: TerminalFileStageRequest,
    worker_id: WorkerId,
    generation: NonZeroU64,
) -> TerminalFileStageResult {
    let TerminalFileStageRequest {
        request_id,
        worker_id: requested_worker,
        worker_generation,
        chunk,
    } = request;
    let outcome = if requested_worker.as_bytes() != worker_id.as_bytes()
        || worker_generation.get() != generation.get()
    {
        TerminalFileStageOutcome::WorkerUnavailable
    } else {
        WRITES
            .run("file-stage", WRITE_DEADLINE, move || {
                write(&temporary_folder(), &chunk, SystemTime::now())
            })
            .unwrap_or(TerminalFileStageOutcome::NotWritten)
    };
    TerminalFileStageResult {
        request_id,
        outcome,
    }
}

/// Whether `path` names a file this Worker stored for a terminal: one directly in its folder
/// under a completed name, as a `Stored` answer gave it. Nothing is opened.
pub(crate) fn stored(path: &str) -> bool {
    stored_below(&temporary_folder(), Path::new(path))
}

fn stored_below(temporary: &Path, path: &Path) -> bool {
    path.parent() == Some(temporary.join(folder_name()).as_path())
        && path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| !name.starts_with('.'))
}

/// Stores `chunk` in the private folder below `temporary`.
fn write(temporary: &Path, chunk: &FileStageChunk, now: SystemTime) -> TerminalFileStageOutcome {
    match store(temporary, chunk, now) {
        Ok(outcome) => outcome,
        Err(error)
            if matches!(
                error.kind(),
                io::ErrorKind::StorageFull
                    | io::ErrorKind::QuotaExceeded
                    | io::ErrorKind::FileTooLarge
            ) =>
        {
            TerminalFileStageOutcome::NoSpace
        }
        Err(_) => TerminalFileStageOutcome::NotWritten,
    }
}

fn store(
    temporary: &Path,
    chunk: &FileStageChunk,
    now: SystemTime,
) -> io::Result<TerminalFileStageOutcome> {
    let folder = folder(temporary)?;
    let partial = folder.join(format!(
        "{PARTIAL_PREFIX}{}",
        hex(chunk.transfer_id().as_bytes())
    ));
    let first = chunk.offset() == 0;
    if first {
        let swept = folder.clone();
        // It never waits: the thread ends on its own after one look at the folder.
        let _no_answer = SWEEPS.run("file-stage-sweep", Duration::ZERO, move || {
            sweep(&swept, now);
        });
    }
    let mut file = match private_filesystem::open_file(&partial, first, true) {
        Ok(file) => file,
        Err(error)
            if matches!(
                error.kind(),
                io::ErrorKind::AlreadyExists | io::ErrorKind::NotFound
            ) =>
        {
            return Ok(TerminalFileStageOutcome::OutOfOrder);
        }
        Err(error) => return Err(error),
    };
    if file.metadata()?.len() != chunk.offset() {
        return Ok(TerminalFileStageOutcome::OutOfOrder);
    }
    file.seek(SeekFrom::End(0))?;
    file.write_all(chunk.content())?;
    if !chunk.completes() {
        return Ok(TerminalFileStageOutcome::Accepted);
    }
    drop(file);
    let name = StoredName::new(chunk.name(), chunk.media_type());
    let stored = publish(&folder, &partial, &name, chunk.transfer_id())?;
    let path = stored
        .into_os_string()
        .into_string()
        .map_err(|_| io::Error::from(io::ErrorKind::InvalidData))?;
    Ok(TerminalFileStageOutcome::Stored {
        path: StoredFilePath::new(path).map_err(|_| io::Error::from(io::ErrorKind::InvalidData))?,
        style: PATH_STYLE,
    })
}

/// The private folder below `temporary`, created on first use.
fn folder(temporary: &Path) -> io::Result<PathBuf> {
    if !temporary.is_absolute() {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    let path = temporary.join(folder_name());
    match directory_builder().create(&path) {
        Ok(()) => {
            private_filesystem::protect_new(&mut private_filesystem::open_directory(&path, true)?)?;
        }
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {
            private_filesystem::require_private(&private_filesystem::open_directory(
                &path, false,
            )?)?;
        }
        Err(error) => return Err(error),
    }
    Ok(path)
}

#[cfg(unix)]
fn folder_name() -> String {
    format!("orchbee-paste-{}", nix::unistd::geteuid())
}

#[cfg(windows)]
fn folder_name() -> String {
    "orchbee-paste".to_owned()
}

/// Creates a folder no other account can enter even before it is made private.
#[cfg(unix)]
fn directory_builder() -> fs::DirBuilder {
    use std::os::unix::fs::DirBuilderExt;
    let mut builder = fs::DirBuilder::new();
    builder.mode(0o700);
    builder
}

/// Creates a folder that inherits the temporary folder's access list until it is made private.
#[cfg(windows)]
fn directory_builder() -> fs::DirBuilder {
    fs::DirBuilder::new()
}

/// Gives the complete partial file its first free name in `folder` and returns its path. A hard
/// link never replaces a file another Worker published at that name meanwhile; a file system
/// without hard links falls back to checking the name before a rename.
fn publish(
    folder: &Path,
    partial: &Path,
    name: &StoredName,
    transfer: FileTransferId,
) -> io::Result<PathBuf> {
    let mut links = true;
    for candidate in name.candidates(transfer) {
        let target = folder.join(candidate);
        match place(partial, &target, &mut links) {
            Ok(()) => return Ok(target),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
            Err(error) => return Err(error),
        }
    }
    Err(io::ErrorKind::AlreadyExists.into())
}

fn place(partial: &Path, target: &Path, links: &mut bool) -> io::Result<()> {
    if *links {
        match fs::hard_link(partial, target) {
            Ok(()) => {
                // A partial name left behind is swept within the hour.
                let _removed = fs::remove_file(partial);
                return Ok(());
            }
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => return Err(error),
            Err(_) => *links = false,
        }
    }
    match fs::symlink_metadata(target) {
        Ok(_) => Err(io::ErrorKind::AlreadyExists.into()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => fs::rename(partial, target),
        Err(error) => Err(error),
    }
}

/// Deletes the regular files in `folder` older than seven days and partial copies untouched for an
/// hour. It follows no link and looks at no more than [`SWEPT_ENTRIES`] entries.
fn sweep(folder: &Path, now: SystemTime) {
    let Ok(entries) = fs::read_dir(folder) else {
        return;
    };
    for entry in entries.take(SWEPT_ENTRIES).flatten() {
        // The entry's own metadata: a link is never followed to read it.
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        let Some(age) = metadata
            .modified()
            .ok()
            .and_then(|modified| now.duration_since(modified).ok())
        else {
            continue;
        };
        let partial = entry
            .file_name()
            .to_str()
            .is_some_and(|name| name.starts_with(PARTIAL_PREFIX));
        if metadata.is_file() && (age > KEPT_FOR || (partial && age > PARTIAL_KEPT_FOR)) {
            let _removed = fs::remove_file(entry.path());
        }
    }
}

/// A stored file's name: the original's last component in characters no common shell reads
/// specially, or one its media type names when it has none.
#[derive(Debug, Eq, PartialEq)]
struct StoredName {
    stem: String,
    extension: Option<String>,
}

impl StoredName {
    fn new(original: &str, media_type: &str) -> Self {
        let last = original.rsplit(['/', '\\']).next().unwrap_or_default();
        let cleaned: String = last
            .chars()
            .map(|character| if kept(character) { character } else { '_' })
            .collect();
        let trimmed = cleaned.trim_matches(['.', ' ']);
        let (stem, extension) = match trimmed.rsplit_once('.') {
            Some((stem, extension))
                if !stem.is_empty()
                    && extension.len() <= EXTENSION_CHARACTERS
                    && extension.bytes().all(|byte| byte.is_ascii_alphanumeric()) =>
            {
                (stem, Some(extension.to_owned()))
            }
            _ => (trimmed, None),
        };
        let mut stem = bounded(stem).trim_end_matches(['.', ' ']).to_owned();
        let essence = media_type
            .split(';')
            .next()
            .unwrap_or_default()
            .trim()
            .to_ascii_lowercase();
        if stem.is_empty() {
            stem = if essence.starts_with("image/") {
                "image"
            } else {
                "file"
            }
            .to_owned();
        }
        if reserved_device(&stem) {
            stem.insert(0, '_');
        }
        let extension = extension.or_else(|| image_extension(&essence).map(str::to_owned));
        Self { stem, extension }
    }

    /// `stem.ext`, then `stem-2.ext` through `stem-99.ext`, then `stem-<transfer>.ext`.
    fn candidates(&self, transfer: FileTransferId) -> impl Iterator<Item = String> + '_ {
        let suffix = |infix: String| match &self.extension {
            Some(extension) => format!("{}{infix}.{extension}", self.stem),
            None => format!("{}{infix}", self.stem),
        };
        std::iter::once(String::new())
            .chain((2..=NUMBERED_NAMES).map(|number| format!("-{number}")))
            .chain(std::iter::once(format!(
                "-{}",
                &hex(transfer.as_bytes())[..8]
            )))
            .map(suffix)
    }
}

/// Whether a name keeps `character`: letters, digits, space, `-`, `_`, `.` and `+`. Every other
/// ASCII character, controls, other spaces, quotation marks a shell may take as quotes, and the
/// invisible characters that reorder or hide text become `_`.
fn kept(character: char) -> bool {
    if character.is_ascii() {
        return character.is_ascii_alphanumeric()
            || matches!(character, ' ' | '-' | '_' | '.' | '+');
    }
    !character.is_control()
        && !character.is_whitespace()
        && !matches!(
            character,
            '\u{200B}'..='\u{200F}'
                | '\u{2018}'..='\u{201F}'
                | '\u{202A}'..='\u{202E}'
                | '\u{2060}'..='\u{2069}'
                | '\u{FEFF}'
        )
}

/// At most [`STEM_BYTES`] bytes, cut at a character boundary.
fn bounded(stem: &str) -> &str {
    let mut end = stem.len().min(STEM_BYTES);
    while !stem.is_char_boundary(end) {
        end -= 1;
    }
    &stem[..end]
}

/// Whether Windows reads `stem` as a device, as it does `CON` or `com1.tar`.
fn reserved_device(stem: &str) -> bool {
    let base = stem.split('.').next().unwrap_or_default().trim_end();
    let upper = base.to_ascii_uppercase();
    matches!(upper.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (upper.len() == 4
            && (upper.starts_with("COM") || upper.starts_with("LPT"))
            && upper.as_bytes()[3].is_ascii_digit())
}

fn image_extension(essence: &str) -> Option<&'static str> {
    Some(match essence {
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "image/gif" => "gif",
        "image/webp" => "webp",
        "image/bmp" => "bmp",
        "image/tiff" => "tiff",
        "image/svg+xml" => "svg",
        "image/avif" => "avif",
        "image/heic" => "heic",
        "image/heif" => "heif",
        _ => return None,
    })
}

fn hex(bytes: [u8; 16]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

#[cfg(test)]
mod tests;
