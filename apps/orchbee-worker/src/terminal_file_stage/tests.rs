use std::{
    error::Error,
    fs, io,
    num::NonZeroU64,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::{Duration, SystemTime},
};

use orchbee_capability_node_protocol::{
    FileStageChunk, FileTransferId, OperationId, TerminalFileStageOutcome,
    TerminalFileStageRequest, WorkerGeneration, WorkerId as CapabilityWorkerId,
};
use orchbee_local_worker_protocol::WorkerId;

use super::{StoredName, folder, stage, stored_below, sweep, write};

static NEXT_FIXTURE: AtomicU64 = AtomicU64::new(1);

type TestResult<T = ()> = Result<T, Box<dyn Error>>;

#[test]
fn names_keep_only_safe_characters_and_fall_back_to_the_media_type() {
    for (original, media_type, stem, extension) in [
        ("", "image/png", "image", Some("png")),
        ("", "application/octet-stream", "file", None),
        ("photo", "image/jpeg; q=1", "photo", Some("jpg")),
        ("../../etc/passwd", "", "passwd", None),
        (
            r"C:\Users\a\report.final.PDF",
            "",
            "report.final",
            Some("PDF"),
        ),
        ("a$b`c'd\"e;f&g|h.png", "", "a_b_c_d_e_f_g_h", Some("png")),
        ("..hidden.", "", "hidden", None),
        ("CON.txt", "", "_CON", Some("txt")),
        ("lpt1", "", "_lpt1", None),
        ("截图 1.png", "", "截图 1", Some("png")),
        ("evil\u{202E}gnp.exe", "", "evil_gnp", Some("exe")),
        ("quote\u{2019}s.md", "", "quote_s", Some("md")),
        (
            "archive.tar.verylongextensionname",
            "",
            "archive.tar.verylongextensionname",
            None,
        ),
    ] {
        assert_eq!(
            StoredName::new(original, media_type),
            StoredName {
                stem: stem.to_owned(),
                extension: extension.map(str::to_owned),
            },
            "{original:?}"
        );
    }
    let long = StoredName::new(&format!("{}.png", "é".repeat(100)), "");
    assert_eq!(long.stem.len(), 120);
}

#[test]
fn only_a_completed_file_in_the_folder_counts_as_stored() -> TestResult {
    let fixture = TestDirectory::new()?;
    let now = SystemTime::now();
    let stored = stored_path(write(
        fixture.path(),
        &chunk(transfer(3)?, 0, 2, "shot.png", b"ab")?,
        now,
    ))?;
    assert!(stored_below(fixture.path(), &stored));
    let folder = folder(fixture.path())?;
    assert_eq!(
        write(
            fixture.path(),
            &chunk(transfer(4)?, 0, 2, "next.png", b"a")?,
            now
        ),
        TerminalFileStageOutcome::Accepted
    );
    let partial = fs::read_dir(&folder)?
        .map(|entry| entry.map(|entry| entry.path()))
        .collect::<Result<Vec<_>, _>>()?
        .into_iter()
        .find(|path| path != &stored)
        .ok_or("the partial copy is missing")?;
    for path in [
        partial,
        folder.clone(),
        folder.join("nested").join("shot.png"),
        folder.join("..").join("shot.png"),
        fixture.path().join("shot.png"),
    ] {
        assert!(!stored_below(fixture.path(), &path), "{path:?}");
    }
    Ok(())
}

#[test]
fn chunks_complete_a_file_under_a_free_name_and_refuse_a_gap() -> TestResult {
    let fixture = TestDirectory::new()?;
    let now = SystemTime::now();
    let first = transfer(1)?;
    assert_eq!(
        write(
            fixture.path(),
            &chunk(first, 0, 5, "shot.png", b"abc")?,
            now
        ),
        TerminalFileStageOutcome::Accepted
    );
    assert_eq!(
        write(
            fixture.path(),
            &chunk(first, 2, 5, "shot.png", b"cde")?,
            now
        ),
        TerminalFileStageOutcome::OutOfOrder
    );
    assert_eq!(
        write(
            fixture.path(),
            &chunk(transfer(9)?, 3, 5, "shot.png", b"de")?,
            now
        ),
        TerminalFileStageOutcome::OutOfOrder
    );
    let stored = stored_path(write(
        fixture.path(),
        &chunk(first, 3, 5, "shot.png", b"de")?,
        now,
    ))?;
    assert_eq!(stored.file_name(), Some("shot.png".as_ref()));
    assert_eq!(fs::read(&stored)?, b"abcde");

    let second = stored_path(write(
        fixture.path(),
        &chunk(transfer(2)?, 0, 1, "shot.png", b"x")?,
        now,
    ))?;
    assert_eq!(second.file_name(), Some("shot-2.png".as_ref()));
    assert_eq!(fs::read(&stored)?, b"abcde");
    let names: Vec<_> = fs::read_dir(folder(fixture.path())?)?
        .map(|entry| entry.map(|entry| entry.file_name()))
        .collect::<Result<_, _>>()?;
    assert_eq!(names.len(), 2, "no partial copy stays behind: {names:?}");
    Ok(())
}

#[test]
fn another_worker_incarnation_writes_nothing() -> TestResult {
    let worker = WorkerId::from_bytes([7; 16]);
    let generation = NonZeroU64::MIN;
    let result = stage(
        TerminalFileStageRequest {
            request_id: OperationId::from_bytes([1; 16])?,
            worker_id: CapabilityWorkerId::from_bytes([8; 16])?,
            worker_generation: WorkerGeneration::new(generation),
            chunk: chunk(transfer(3)?, 0, 1, "a.txt", b"a")?,
        },
        worker,
        generation,
    );
    assert_eq!(result.outcome, TerminalFileStageOutcome::WorkerUnavailable);
    Ok(())
}

#[cfg(unix)]
#[test]
fn refuses_a_folder_another_account_could_reach_or_a_link_at_its_name() -> TestResult {
    use std::os::unix::fs::PermissionsExt;
    let now = SystemTime::now();
    let open = TestDirectory::new()?;
    let name = format!("orchbee-paste-{}", nix::unistd::geteuid());
    fs::create_dir(open.path().join(&name))?;
    fs::set_permissions(open.path().join(&name), fs::Permissions::from_mode(0o755))?;
    assert_eq!(
        write(open.path(), &chunk(transfer(4)?, 0, 1, "a.txt", b"a")?, now),
        TerminalFileStageOutcome::NotWritten
    );

    let linked = TestDirectory::new()?;
    let elsewhere = TestDirectory::new()?;
    fs::set_permissions(elsewhere.path(), fs::Permissions::from_mode(0o700))?;
    std::os::unix::fs::symlink(elsewhere.path(), linked.path().join(&name))?;
    assert_eq!(
        write(
            linked.path(),
            &chunk(transfer(5)?, 0, 1, "a.txt", b"a")?,
            now
        ),
        TerminalFileStageOutcome::NotWritten
    );
    assert_eq!(fs::read_dir(elsewhere.path())?.count(), 0);
    Ok(())
}

#[test]
fn cleanup_deletes_only_old_files_and_stale_partial_copies() -> TestResult {
    let fixture = TestDirectory::new()?;
    let folder = folder(fixture.path())?;
    let now = SystemTime::now();
    let aged = |name: &str, age: Duration| -> io::Result<PathBuf> {
        let path = folder.join(name);
        fs::write(&path, b"x")?;
        fs::File::options()
            .write(true)
            .open(&path)?
            .set_modified(now - age)?;
        Ok(path)
    };
    let hour = Duration::from_secs(60 * 60);
    let old = aged("old.png", 8 * 24 * hour)?;
    let recent = aged("recent.png", 6 * 24 * hour)?;
    let stale = aged(".partial-stale", 2 * hour)?;
    let live = aged(".partial-live", hour / 2)?;
    #[cfg(unix)]
    std::os::unix::fs::symlink(&recent, folder.join("link.png"))?;

    sweep(&folder, now);
    assert!(!old.exists() && !stale.exists());
    assert!(recent.exists() && live.exists());
    #[cfg(unix)]
    assert!(folder.join("link.png").symlink_metadata().is_ok());
    Ok(())
}

fn transfer(seed: u8) -> Result<FileTransferId, Box<dyn Error>> {
    Ok(FileTransferId::from_bytes([seed; 16])?)
}

fn chunk(
    transfer: FileTransferId,
    offset: u64,
    size: u64,
    name: &str,
    content: &[u8],
) -> Result<FileStageChunk, Box<dyn Error>> {
    Ok(FileStageChunk::new(
        transfer,
        offset,
        size,
        name.to_owned(),
        String::new(),
        content.to_vec(),
    )?)
}

fn stored_path(outcome: TerminalFileStageOutcome) -> Result<PathBuf, Box<dyn Error>> {
    match outcome {
        TerminalFileStageOutcome::Stored { path, .. } => Ok(PathBuf::from(path.as_str())),
        other => Err(format!("expected a stored file, got {other:?}").into()),
    }
}

struct TestDirectory(PathBuf);

impl TestDirectory {
    fn new() -> io::Result<Self> {
        let identity = NEXT_FIXTURE.fetch_add(1, Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!(
            "orchbee-worker-file-stage-{}-{identity}",
            std::process::id()
        ));
        fs::create_dir(&path)?;
        Ok(Self(path))
    }

    fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for TestDirectory {
    fn drop(&mut self) {
        let _ignored = fs::remove_dir_all(&self.0);
    }
}
