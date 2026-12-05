//! The shells installed on a computer that a new launch profile can start, as Add profile lists
//! them. The local runtime finds them; this module only names them.

/// A shell this build names in each language; any other is named by its file.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum InstalledShellKind {
    /// PowerShell 7 or later, `pwsh.exe`.
    PowerShell,
    /// Windows PowerShell 5.1, `powershell.exe`.
    WindowsPowerShell,
    CommandPrompt,
    GitBash,
    /// A shell named by its file, such as `zsh`.
    Named,
}

/// One shell a new profile can start: its literal executable and the arguments it starts with.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct InstalledShell {
    pub kind: InstalledShellKind,
    /// The name a [`InstalledShellKind::Named`] shell shows; the file name, with its folder when
    /// two shells share it.
    pub name: String,
    pub executable: String,
    pub arguments: Vec<String>,
}
