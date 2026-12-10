//! The releases the hub can install on a remote, of its own version or of the version it follows:
//! of its own, its own folder, signed as it was packaged or, for a development or test cohort,
//! signed by the hub itself with the public test key; of another, that version's signed folder in
//! this computer's release store; and in a development or test build each signed release folder of
//! that version directly below `ORCHBEE_MACHINE_INSTALL_RELEASES`. For a remote's system it holds
//! none for, it downloads the signed release of that version from the published feed, or from
//! `ORCHBEE_MACHINE_DOWNLOAD_FEED` in a development or test build.
//! `docs/machines.md#releases-to-install` owns the rules.

use crate::{
    cli::update::{MachineRelease, unpacks_machine_release},
    release_store::valid_release_path,
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use ed25519_dalek::{Signer as _, SigningKey};
use orchbee_connection_handshake::ProductVersion;
use orchbee_local_runtime::CohortArtifact;
use orchbee_machine_protocol::{
    Count, Token,
    hub::InstallOffer,
    link::{
        MAXIMUM_INSTALL_BYTES, MAXIMUM_INSTALL_FILE_BYTES, MAXIMUM_INSTALL_FILES,
        MAXIMUM_INSTALL_MANIFEST_BYTES, MAXIMUM_INSTALL_SIGNATURE_BYTES,
    },
};
use orchbee_workbench_client::application::machine_ssh::RemoteInstall;
use serde_json::{Value, json};
use sha2::{Digest as _, Sha256};
use std::{
    collections::BTreeMap,
    ffi::OsString,
    fs,
    io::{self, Read as _},
    path::{Path, PathBuf},
    sync::Arc,
};

/// The install channel's bounds: the listed files, one file, and all of them. A release path,
/// at most 240 bytes, stays inside the channel's path bound.
const FILE_COUNT_LIMIT: usize = MAXIMUM_INSTALL_FILES as usize;
const FILE_LIMIT: u64 = MAXIMUM_INSTALL_FILE_BYTES;
const TOTAL_LIMIT: u64 = MAXIMUM_INSTALL_BYTES;
/// The most bytes of `release.json` and of `release.json.sig` the hub reads.
const MANIFEST_LIMIT: u64 = MAXIMUM_INSTALL_MANIFEST_BYTES;
const SIGNATURE_LIMIT: u64 = MAXIMUM_INSTALL_SIGNATURE_BYTES;
/// The folder in the hub's own folder that holds one folder for each download under way.
const DOWNLOADS: &str = "downloads";
/// The documents an installation keeps beside the listed files.
const MANIFEST: &str = "release.json";
const SIGNATURE: &str = "release.json.sig";
/// What a signature covers: this domain, then the manifest.
const MANIFEST_DOMAIN: &[u8] = b"orchbee-release-manifest-v2\n";
/// The test key's PKCS #8 document, whose private half is public in the repository: a development
/// or test build trusts it and no other, and a release build holds none.
const TEST_KEY: &str = if orchbee_local_runtime::is_release() {
    ""
} else {
    include_str!("../../update/tests/fixtures/test-only-signing-key.pem")
};

/// One release the hub can copy.
#[derive(Debug)]
pub(super) struct Source {
    /// The release platform, such as `linux-x86_64`.
    platform: String,
    version: ProductVersion,
    /// The folder its files are read from.
    directory: PathBuf,
    /// Its signed manifest and signature document, as packaged; none for a development cohort,
    /// whose manifest the hub writes and signs when it copies it.
    signed: Option<(Vec<u8>, Vec<u8>)>,
    /// Every listed file, in manifest order: its release path and size.
    files: Vec<(String, u64)>,
    /// The release path of its Client, which a copy runs first.
    client: String,
    /// The download whose folder holds a downloaded release's files, removed once the source
    /// drops.
    _kept: Option<MachineRelease>,
}

impl Source {
    pub(super) fn platform(&self) -> &str {
        &self.platform
    }

    pub(super) const fn version(&self) -> &ProductVersion {
        &self.version
    }

    pub(super) fn files(&self) -> &[(String, u64)] {
        &self.files
    }

    /// The local file of the listed release path `path`.
    pub(super) fn file(&self, path: &str) -> PathBuf {
        path.split('/')
            .fold(self.directory.clone(), |folder, part| folder.join(part))
    }

    /// The Client a copy runs first, and its size.
    pub(super) fn client(&self) -> (PathBuf, u64) {
        let size = self
            .files
            .iter()
            .find(|(path, _)| *path == self.client)
            .map_or(0, |(_, size)| *size);
        (self.file(&self.client), size)
    }

    /// The content bytes of the listed files.
    pub(super) fn listed_bytes(&self) -> u64 {
        self.files.iter().map(|(_, size)| size).sum()
    }

    /// The bytes a copy sends: the Client once to run it, and then every listed file.
    pub(super) fn copy_bytes(&self) -> u64 {
        self.client().1 + self.listed_bytes()
    }

    /// The manifest and its signature document: as packaged, or, for a development cohort, a
    /// manifest written now over each file's digest and signed with the test key. A cohort's files
    /// are each read once here.
    pub(super) fn documents(&self) -> io::Result<(Vec<u8>, Vec<u8>)> {
        if let Some(signed) = &self.signed {
            return Ok(signed.clone());
        }
        let mut listed = Vec::with_capacity(self.files.len());
        for (path, size) in &self.files {
            let (digest, read) = digest(&self.file(path))?;
            if read != *size {
                return Err(io::ErrorKind::InvalidData.into());
            }
            listed.push(json!({"path": path, "url": path, "sha256": digest, "size": size}));
        }
        let build = self
            .directory
            .file_name()
            .and_then(|name| name.to_str())
            .filter(|name| label(name))
            .unwrap_or("development");
        let manifest = serde_json::to_vec(&json!({
            "schemaVersion": 2,
            "product": "orchbee",
            "channel": "preview",
            "platform": self.platform,
            "version": self.version.as_str(),
            "buildId": build,
            "files": listed,
            "components": [],
        }))
        .map_err(|_| io::Error::from(io::ErrorKind::InvalidData))?;
        let signature = sign(&manifest).ok_or(io::ErrorKind::InvalidData)?;
        Ok((manifest, signature))
    }
}

/// Every release of one version the hub can copy, by release platform.
#[derive(Debug, Default)]
pub(super) struct Sources(BTreeMap<String, Arc<Source>>);

impl Sources {
    /// Finds the releases of `version` this hub can copy: each signed release folder of that
    /// version directly below `releases`, an absolute folder, and `local`, which wins for its own
    /// platform.
    fn find(releases: Option<&Path>, local: Option<Source>, version: &ProductVersion) -> Self {
        let mut found = BTreeMap::new();
        if let Some(entries) = releases.and_then(|folder| fs::read_dir(folder).ok()) {
            for entry in entries.flatten() {
                if let Some(source) = signed(&entry.path())
                    && source.version == *version
                {
                    found
                        .entry(source.platform.clone())
                        .or_insert_with(|| Arc::new(source));
                }
            }
        }
        if let Some(source) = local.filter(|source| source.version == *version) {
            found.insert(source.platform.clone(), Arc::new(source));
        }
        Self(found)
    }

    /// The release for a remote of `platform` and `architecture`.
    fn get(&self, platform: &Token, architecture: &Token) -> Option<Arc<Source>> {
        self.0
            .get(&release_platform(platform, architecture))
            .cloned()
    }
}

/// Where the hub finds the releases of a version: the development or test folder of further
/// releases, this computer's release store, and whether a remote may install a release itself or
/// this computer download one for it.
#[derive(Debug)]
pub(super) struct Finder {
    releases: Option<PathBuf>,
    store: Option<PathBuf>,
    itself: bool,
    download: bool,
}

impl Finder {
    pub(super) fn new(
        releases: Option<OsString>,
        store: Option<PathBuf>,
        itself: bool,
        download: bool,
    ) -> Self {
        Self {
            releases: releases
                .map(PathBuf::from)
                .filter(|path| path.is_absolute()),
            store,
            itself,
            download,
        }
    }

    /// The releases of `version` this computer holds or can download. Its own version's are its
    /// own folder's, where a release build copies only a signed folder, since it holds no key to
    /// sign a cohort with; another version's are that version's folder in the release store. It
    /// reads files, so it runs off the hub's lock.
    pub(super) fn find(&self, version: ProductVersion) -> Releases {
        let local = if version.as_str() == env!("CARGO_PKG_VERSION") {
            std::env::current_exe().ok().and_then(|executable| {
                let folder = executable.parent()?;
                signed(folder).or_else(|| {
                    (!orchbee_local_runtime::is_release())
                        .then(|| cohort(folder))
                        .flatten()
                })
            })
        } else {
            self.store
                .as_ref()
                .and_then(|store| signed(&store.join("versions").join(version.as_str())))
        };
        let sources = Sources::find(self.releases.as_deref(), local, &version);
        let held = sources
            .0
            .iter()
            .filter_map(|(platform, source)| {
                let offer = InstallOffer {
                    version: source.version.clone(),
                    bytes: Some(Count::new(source.copy_bytes()).ok()?),
                };
                Some((platform.clone(), offer))
            })
            .collect();
        Releases {
            sources,
            offers: Arc::new(Offers::new(version, held, self.itself, self.download)),
        }
    }
}

/// The releases of one version the hub can install.
#[derive(Debug, Default)]
pub(super) struct Releases {
    sources: Sources,
    offers: Arc<Offers>,
}

impl Releases {
    pub(super) fn version(&self) -> &ProductVersion {
        &self.offers.version
    }

    /// What a `connect` with `install`, or a follow, would install on a remote of each system.
    pub(super) const fn offers(&self) -> &Arc<Offers> {
        &self.offers
    }

    /// The release held for a remote of `platform` and `architecture`.
    pub(super) fn get(&self, platform: &Token, architecture: &Token) -> Option<Arc<Source>> {
        self.sources.get(platform, architecture)
    }
}

/// What an install of one version would install on a remote, by release platform.
#[derive(Debug)]
pub(super) struct Offers {
    version: ProductVersion,
    /// The releases held here, with the bytes each copy sends.
    held: BTreeMap<String, InstallOffer>,
    /// The remote installs the release itself, where its system can.
    itself: bool,
    /// This computer downloads the release for the remote's system, where it can unpack it.
    download: bool,
}

/// This build's own version, with nothing held to install.
impl Default for Offers {
    fn default() -> Self {
        Self::new(own(), BTreeMap::new(), false, false)
    }
}

impl Offers {
    /// The offers of `version`: the releases `held` here, by release platform, and that version on
    /// a remote that installs it `itself` or for which this computer can `download` it.
    pub(super) const fn new(
        version: ProductVersion,
        held: BTreeMap<String, InstallOffer>,
        itself: bool,
        download: bool,
    ) -> Self {
        Self {
            version,
            held,
            itself,
            download,
        }
    }

    pub(super) const fn version(&self) -> &ProductVersion {
        &self.version
    }

    /// The offer for a remote of `platform` and `architecture`, the tokens its `facts` or its
    /// launch line name: the release held for it, or else the version where the remote installs
    /// it itself or this computer downloads it, whose size is not known here.
    pub(super) fn get(&self, platform: &Token, architecture: &Token) -> Option<InstallOffer> {
        self.held
            .get(&release_platform(platform, architecture))
            .cloned()
            .or_else(|| {
                let system = platform.as_str();
                ((self.itself && RemoteInstall::runs_on(system))
                    || (self.download && unpacks_machine_release(system)))
                .then(|| InstallOffer {
                    version: self.version.clone(),
                    bytes: None,
                })
            })
    }
}

/// This build's own product version.
pub(super) fn own() -> ProductVersion {
    ProductVersion::new(env!("CARGO_PKG_VERSION")).expect("the package version is printable ASCII")
}

/// Where this computer downloads a release for a remote whose system it holds none for.
#[derive(Debug)]
pub(super) struct Downloads {
    /// The feed's address, with `{platform}` and `{version}` to fill.
    feed: String,
    /// The folder that holds one private folder for each download under way.
    folder: PathBuf,
}

impl Downloads {
    /// Downloads from `feed`, when one is named, into a folder of `machines`, the hub's own
    /// folder, which no other process uses: what a hub that ended early left there is removed.
    pub(super) fn new(feed: Option<String>, machines: &Path) -> Option<Self> {
        let folder = machines.join(DOWNLOADS);
        let _removed = fs::remove_dir_all(&folder);
        Some(Self {
            feed: feed?,
            folder,
        })
    }

    pub(super) fn feed(&self) -> &str {
        &self.feed
    }

    /// The private folder of the download of `version` for the carrier `carrier`.
    pub(super) fn folder(&self, carrier: u64, version: &ProductVersion) -> PathBuf {
        self.folder.join(format!("{carrier}-{}", version.as_str()))
    }
}

/// The release platform name of a remote's tokens: `<platform>-<architecture>`.
fn release_platform(platform: &Token, architecture: &Token) -> String {
    format!("{}-{}", platform.as_str(), architecture.as_str())
}

/// The signed release in `folder`: its manifest's version, platform and files, each present with
/// its listed size, and its Client among them.
fn signed(folder: &Path) -> Option<Source> {
    let manifest = read(&folder.join(MANIFEST), MANIFEST_LIMIT)?;
    let signature = read(&folder.join(SIGNATURE), SIGNATURE_LIMIT)?;
    let document: Value = serde_json::from_slice(&manifest).ok()?;
    let version = ProductVersion::new(document.get("version")?.as_str()?).ok()?;
    let platform = document.get("platform")?.as_str()?.to_owned();
    let mut files = Vec::new();
    for entry in document.get("files")?.as_array()? {
        let path = entry.get("path")?.as_str()?;
        let size = entry.get("size")?.as_u64()?;
        files.push((path.to_owned(), size));
    }
    let client = client_name(&platform);
    let source = Source {
        platform,
        version,
        directory: folder.to_owned(),
        signed: Some((manifest, signature)),
        files,
        client,
        _kept: None,
    };
    admissible(&source).then_some(source)
}

/// The signed release this computer `downloaded` for a remote, of `version`; its folder stays
/// while the source lives.
pub(super) fn downloaded(release: MachineRelease, version: &ProductVersion) -> Option<Source> {
    let source = signed(release.directory()).filter(|source| source.version == *version)?;
    Some(Source {
        _kept: Some(release),
        ..source
    })
}

/// The development cohort in `folder`, the hub's own: every regular file below it, in path order,
/// for this build's platform and version, once `cohort.json` is there.
fn cohort(folder: &Path) -> Option<Source> {
    if !folder.join("cohort.json").is_file() {
        return None;
    }
    let mut files = BTreeMap::new();
    walk(folder, "", &mut files).ok()?;
    let platform = format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH);
    let client = client_name(&platform);
    let source = Source {
        version: ProductVersion::new(env!("CARGO_PKG_VERSION")).ok()?,
        directory: folder.to_owned(),
        signed: None,
        files: files.into_iter().collect(),
        client,
        platform,
        _kept: None,
    };
    admissible(&source).then_some(source)
}

/// Adds every regular file below `folder` to `files` under `prefix`; a link or another kind of
/// entry fails the whole cohort.
fn walk(folder: &Path, prefix: &str, files: &mut BTreeMap<String, u64>) -> io::Result<()> {
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        let name = entry
            .file_name()
            .into_string()
            .map_err(|_| io::Error::from(io::ErrorKind::InvalidData))?;
        let path = if prefix.is_empty() {
            name
        } else {
            format!("{prefix}/{name}")
        };
        let kind = entry.file_type()?;
        if kind.is_dir() {
            walk(&entry.path(), &path, files)?;
        } else if kind.is_file() {
            if path != MANIFEST && path != SIGNATURE {
                files.insert(path, entry.metadata()?.len());
            }
        } else {
            return Err(io::ErrorKind::InvalidData.into());
        }
        if files.len() > FILE_COUNT_LIMIT {
            return Err(io::ErrorKind::InvalidData.into());
        }
    }
    Ok(())
}

/// Whether `source` stays within the install channel's bounds, names only release paths, lists
/// its Client, and finds each listed file at its size.
fn admissible(source: &Source) -> bool {
    let total: u64 = source.files.iter().map(|(_, size)| size).sum();
    !source.files.is_empty()
        && source.files.len() <= FILE_COUNT_LIMIT
        && total <= TOTAL_LIMIT
        && source.platform.len() <= 32
        && Token::new(&source.platform).is_ok()
        && source.files.iter().any(|(path, _)| *path == source.client)
        && source.files.iter().all(|(path, size)| {
            *size <= FILE_LIMIT
                && valid_release_path(path)
                && fs::metadata(source.file(path))
                    .is_ok_and(|metadata| metadata.is_file() && metadata.len() == *size)
        })
}

/// The Client's file name in a release of `platform`.
fn client_name(platform: &str) -> String {
    let stem = CohortArtifact::Client.file_name();
    let stem = stem.strip_suffix(".exe").unwrap_or(&stem);
    if platform.starts_with("windows-") {
        format!("{stem}.exe")
    } else {
        stem.to_owned()
    }
}

/// The whole of a file of at most `limit` bytes.
fn read(path: &Path, limit: u64) -> Option<Vec<u8>> {
    let mut bytes = Vec::new();
    fs::File::open(path)
        .ok()?
        .take(limit + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    (bytes.len() as u64 <= limit).then_some(bytes)
}

/// The lowercase SHA-256 of a file and the bytes read.
fn digest(path: &Path) -> io::Result<(String, u64)> {
    let mut file = fs::File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0; 64 * 1024];
    let mut read = 0;
    loop {
        match file.read(&mut buffer)? {
            0 => break,
            count => {
                hasher.update(buffer.get(..count).unwrap_or_default());
                read += count as u64;
            }
        }
    }
    Ok((crate::hex::encode(&hasher.finalize()), read))
}

/// A build label a manifest's `buildId` takes.
fn label(text: &str) -> bool {
    !text.is_empty()
        && text.len() <= 96
        && text
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b".-_+".contains(&byte))
}

/// The signature document of `manifest` under the test key: one Ed25519 signature over the
/// release domain and the manifest. None in a release build, which holds no key.
fn sign(manifest: &[u8]) -> Option<Vec<u8>> {
    let body: String = TEST_KEY
        .lines()
        .skip_while(|line| *line != "-----BEGIN PRIVATE KEY-----")
        .skip(1)
        .take_while(|line| *line != "-----END PRIVATE KEY-----")
        .collect();
    let document = STANDARD.decode(body).ok()?;
    // PKCS #8 wraps the Ed25519 seed in a fixed 16-byte prefix.
    let seed: [u8; 32] = document.get(16..48)?.try_into().ok()?;
    let key = SigningKey::from_bytes(&seed);
    let signed = [MANIFEST_DOMAIN, manifest].concat();
    // A key's id is the start of the SHA-256 of its public key, as the updater's table names it.
    let id = crate::hex::encode(&Sha256::digest(key.verifying_key().to_bytes()));
    serde_json::to_vec(&json!({"signatures": [{
        "keyId": id.get(..16)?,
        "algorithm": "ed25519",
        "signature": STANDARD.encode(key.sign(&signed).to_bytes()),
    }]}))
    .ok()
}
