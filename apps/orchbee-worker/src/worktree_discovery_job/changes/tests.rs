use super::*;

#[test]
fn short_statistics_read_every_form_git_writes_and_nothing_else() {
    let read = |stdout: &[u8], counts: Option<(usize, usize)>| {
        assert_eq!(
            shortstat(stdout),
            counts,
            "{}",
            String::from_utf8_lossy(stdout)
        );
    };
    read(b"", Some((0, 0)));
    read(b" 0 files changed\n", Some((0, 0)));
    read(b" 1 file changed, 1 insertion(+)\n", Some((1, 0)));
    read(b" 1 file changed, 2 deletions(-)\n", Some((0, 2)));
    read(
        b" 3 files changed, 0 insertions(+), 0 deletions(-)\n",
        Some((0, 0)),
    );
    read(
        b" 2 files changed, 13 insertions(+), 1 deletion(-)\n",
        Some((13, 1)),
    );
    read(b" 2 files changed, 13 insertions(+)", None);
    read(b" 1 file changed, 1 insertion(+), 2 insertions(+)\n", None);
    read(b" 1 file changed, 1 line(+)\n", None);
    read(b" 1 Datei geaendert, 1 Zeile hinzugefuegt(+)\n", None);
    read(b" 1 file changed, 1 insertion(+)\n 1 file changed\n", None);
}

#[test]
fn status_records_give_the_branch_and_each_kind_of_path() {
    let listed = b"# branch.oid (initial)\x00# branch.head main\x00# stash 2\x001 .M N... 100644 100644 100644 aaaa aaaa a file\x001 .M SC.. 160000 160000 160000 bbbb bbbb module\x00u UU N... 100644 100644 100644 100644 cccc dddd eeee both added\x00? notes/new file\x00? nested/\x00! out/\x00! a.log\x00";
    let listing = Listing::parse(listed).unwrap();
    assert_eq!(
        listing.branch(),
        b"# branch.oid (initial)\n# branch.head main\n"
    );
    assert!(listing.unborn());
    assert_eq!(listing.tracked, [&b"a file"[..], b"both added"]);
    assert_eq!(listing.untracked, [&b"notes/new file"[..], b"nested/"]);
    assert_eq!(listing.ignored, [&b"out/"[..], b"a.log"]);
    assert_eq!(Listing::parse(b""), Some(Listing::default()));
    let unexpected: [&[u8]; 4] = [
        b"? a",
        b"2 R. N... 100644 100644 100644 aaaa aaaa R100 new\x00old\x00",
        b"1 .M N... 100644 short\x00",
        b"?\x00",
    ];
    for listed in unexpected {
        assert_eq!(
            Listing::parse(listed),
            None,
            "{}",
            String::from_utf8_lossy(listed)
        );
    }
}

#[test]
fn listed_files_count_lines_as_git_counts_an_added_file() {
    let folder = Folder::new();
    folder.write("text", b"one\ntwo\r\nthree");
    folder.write("ended", b"one\n");
    folder.write("empty", b"");
    let mut late = vec![b'x'; BINARY_PROBE_BYTES];
    late.push(0);
    folder.write("late-nul", &late);
    let mut binary = vec![b'\n'; BINARY_PROBE_BYTES - 1];
    binary.push(0);
    folder.write("binary", &binary);
    fs::create_dir(folder.0.join("nested")).unwrap();
    let count = |paths: &[&[u8]]| {
        count_lines(
            &folder.0,
            paths.iter().copied(),
            Instant::now() + Duration::from_secs(10),
            &AtomicBool::new(false),
        )
    };
    assert_eq!(count(&[b"text", b"ended", b"empty"]), Ok(4));
    assert_eq!(count(&[b"late-nul"]), Ok(1));
    assert_eq!(count(&[b"binary", b"nested/", b"nested", b"gone"]), Ok(0));
    assert_eq!(count(&[b"../text"]), Err(Stop::Unknown));
    folder.write("large", &vec![b'\n'; MAXIMUM_COUNTED_BYTES + 1]);
    assert_eq!(count(&[b"text", b"large"]), Err(Stop::Overran));
}

struct Folder(PathBuf);

impl Folder {
    fn new() -> Self {
        static SERIAL: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
        let folder = std::env::temp_dir().join(format!(
            "orchbee-line-count-{}-{}",
            std::process::id(),
            SERIAL.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&folder).unwrap();
        Self(folder)
    }

    fn write(&self, name: &str, contents: &[u8]) {
        fs::write(self.0.join(name), contents).unwrap();
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).unwrap();
    }
}
