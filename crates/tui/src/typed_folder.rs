//! How a folder that a person types becomes an absolute path: in the grammar of the machine it is
//! on, from the folder they stand in, with `~` and environment variables as their shell reads them.

// module-layer: values

use orchbee_user_settings::user_path::UserPathGrammar;
use orchbee_workbench_protocol::WorkbenchDirectoryPath;
use std::ffi::OsString;

/// The folder typed ones start from and the environment they name.
#[derive(Clone, Debug)]
pub(crate) struct TypedFolders {
    base: WorkbenchDirectoryPath,
    grammar: UserPathGrammar,
    environment: Vec<(String, OsString)>,
}

impl TypedFolders {
    /// A POSIX-rooted base resolves in the POSIX grammar and a drive base in the Windows grammar.
    pub(crate) fn new(base: WorkbenchDirectoryPath, environment: Vec<(String, OsString)>) -> Self {
        Self {
            grammar: if base.as_str().starts_with('/') {
                UserPathGrammar::Posix
            } else {
                UserPathGrammar::Windows
            },
            base,
            environment,
        }
    }

    pub(crate) fn set_environment(&mut self, environment: Vec<(String, OsString)>) {
        self.environment = environment;
    }

    /// The absolute path `value` names; `None` for one that names none.
    pub(crate) fn expand(&self, value: &str) -> Option<String> {
        self.grammar
            .normalize(
                value,
                |name| variable(&self.environment, name),
                || Ok(std::path::PathBuf::from(self.base.as_str())),
            )
            .ok()
    }

    /// The folder `value` names, within the protocol's bounds.
    pub(crate) fn directory(&self, value: &str) -> Option<WorkbenchDirectoryPath> {
        WorkbenchDirectoryPath::parse(&self.expand(value)?).ok()
    }

    /// The `~` spelling that this expansion resolves back to `path`, for a path inside the home
    /// folder. In the Windows grammar ASCII case and either separator match; in the POSIX grammar
    /// the bytes match exactly and only `/` separates. Trailing separators are dropped.
    pub(crate) fn home_spelling(&self, path: &str) -> Option<String> {
        let windows = self.grammar == UserPathGrammar::Windows;
        let separators: &[char] = if windows { &['\\', '/'] } else { &['/'] };
        let home = self.expand("~")?;
        let home = home.trim_end_matches(separators);
        let separator = |byte: u8| byte == b'/' || windows && byte == b'\\';
        let rest = path.get(home.len()..).filter(|_| {
            !home.is_empty()
                && path.as_bytes()[..home.len()]
                    .iter()
                    .zip(home.as_bytes())
                    .all(|(&a, &b)| {
                        a == b
                            || windows && a.eq_ignore_ascii_case(&b)
                            || separator(a) && separator(b)
                    })
        })?;
        (rest.is_empty() || rest.starts_with(separators))
            .then(|| format!("~{}", rest.trim_end_matches(separators)))
    }
}

/// The home folder that `environment`, the home variables of one computer, names. Windows names it
/// in variables of its own, so the grammar that finds one is that computer's.
pub(crate) fn home_folder(environment: &[(String, OsString)]) -> Option<WorkbenchDirectoryPath> {
    [UserPathGrammar::Windows, UserPathGrammar::Posix]
        .into_iter()
        .find_map(|grammar| {
            let home = grammar
                .normalize(
                    "~",
                    |name| variable(environment, name),
                    || Err(std::io::ErrorKind::Unsupported.into()),
                )
                .ok()?;
            WorkbenchDirectoryPath::parse(&home).ok()
        })
}

fn variable(environment: &[(String, OsString)], name: &str) -> Option<OsString> {
    environment
        .iter()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.clone())
}
