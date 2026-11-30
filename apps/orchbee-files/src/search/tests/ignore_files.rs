//! What ignore files ignore against VS Code's own answers.

use serde::Deserialize;

use super::super::ignore_file::IgnoreFile;

#[derive(Deserialize)]
struct Corpus {
    paths: Vec<String>,
    cases: Vec<Case>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Case {
    outer: String,
    inner: Option<String>,
    ignore_case: bool,
    files: String,
    directories: String,
}

#[test]
fn ignore_files_ignore_what_vs_code_s_do() {
    let corpus: Corpus = serde_json::from_str(include_str!("ignore-files.json")).unwrap();
    for case in &corpus.cases {
        let read = |contents: &str| IgnoreFile::with_case(contents, case.ignore_case);
        let outer = read(&case.outer);
        let inner = case.inner.as_deref().map(read);
        let ignored = |path: &str, directory: bool| {
            let below = path.strip_prefix("sub/").zip(inner.as_ref());
            below
                .and_then(|(path, inner)| inner.decides(path, directory))
                .or_else(|| outer.decides(path, directory))
                .unwrap_or(false)
        };
        for (directory, expected) in [(false, &case.files), (true, &case.directories)] {
            let bits: String = corpus
                .paths
                .iter()
                .map(|path| if ignored(path, directory) { '1' } else { '0' })
                .collect();
            assert_eq!(
                &bits, expected,
                "{:?} with {:?}, directory {directory}",
                case.outer, case.inner
            );
        }
    }
}
