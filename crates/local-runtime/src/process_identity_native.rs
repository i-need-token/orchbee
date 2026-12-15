//! The reviewed macOS reads of a process's start time and program file through libproc, which a
//! registration names a process by (`proposals/platform/host-handover.md`, H5 design), and of the
//! files it holds open. The crate README's safety contract lists every invariant the unsafe blocks
//! below rely on.
use nix::libc;
use std::{ffi::OsString, io, mem::MaybeUninit, os::unix::ffi::OsStringExt, path::PathBuf};

/// The Windows FILETIME of the Unix epoch: a Terminal Host's sample gives a process's creation time
/// in 100 ns units since 1601.
const UNIX_EPOCH_FILETIME: u64 = 116_444_736_000_000_000;

/// What a process id names now.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Started {
    /// No live process has the id, or its process has ended and waits as a zombie to be reaped.
    Gone,
    /// A live process has the id and started at this time, in microseconds since the epoch.
    At(u64),
    /// A process of another account has the id, so its start time cannot be read.
    Denied,
}

/// When the process `pid` started, read with `proc_pidinfo` and `PROC_PIDTBSDINFO`.
pub(crate) fn started(pid: u32) -> io::Result<Started> {
    let pid =
        libc::c_int::try_from(pid).map_err(|_| io::Error::from(io::ErrorKind::InvalidInput))?;
    let size = libc::c_int::try_from(size_of::<libc::proc_bsdinfo>())
        .map_err(|_| io::Error::from(io::ErrorKind::InvalidData))?;
    let mut information = MaybeUninit::<libc::proc_bsdinfo>::zeroed();
    // SAFETY: the buffer is zeroed storage of exactly `size` bytes owned here, and the kernel writes
    // at most that many; every bit pattern is a valid `proc_bsdinfo`, which holds only integers.
    let written = unsafe {
        libc::proc_pidinfo(
            pid,
            libc::PROC_PIDTBSDINFO,
            0,
            information.as_mut_ptr().cast(),
            size,
        )
    };
    if written <= 0 {
        let error = io::Error::last_os_error();
        return match error.raw_os_error() {
            Some(libc::ESRCH) => Ok(Started::Gone),
            Some(libc::EPERM) => Ok(Started::Denied),
            _ => Err(error),
        };
    }
    if written != size {
        return Err(io::ErrorKind::InvalidData.into());
    }
    // SAFETY: the zeroed buffer is fully written, and any bit pattern is valid.
    let information = unsafe { information.assume_init() };
    if information.pbi_status == libc::SZOMB {
        return Ok(Started::Gone);
    }
    let start = information
        .pbi_start_tvsec
        .checked_mul(1_000_000)
        .and_then(|seconds| seconds.checked_add(information.pbi_start_tvusec))
        .filter(|start| *start != 0)
        .ok_or_else(|| io::Error::from(io::ErrorKind::InvalidData))?;
    Ok(Started::At(start))
}

/// The file name of the program the process `pid` runs, as [`program_path`] reads it.
pub(crate) fn program_file_name(pid: u32) -> Option<OsString> {
    program_path(pid)?.file_name().map(ToOwned::to_owned)
}

/// The full path of the program the process `pid` runs, read with `proc_pidpath`, which needs no
/// right to that process; `None` when no process has the id or the path cannot be read.
pub(crate) fn program_path(pid: u32) -> Option<PathBuf> {
    let pid = libc::c_int::try_from(pid).ok()?;
    let capacity = usize::try_from(libc::PROC_PIDPATHINFO_MAXSIZE).ok()?;
    let mut path = vec![0_u8; capacity];
    let length = u32::try_from(capacity).ok()?;
    // SAFETY: `path` is a writable buffer of `length` bytes owned here; the call writes at most
    // that many and returns how many it wrote.
    let written = unsafe { libc::proc_pidpath(pid, path.as_mut_ptr().cast(), length) };
    let written = usize::try_from(written)
        .ok()
        .filter(|written| *written > 0)?;
    path.truncate(written.min(capacity));
    Some(PathBuf::from(OsString::from_vec(path)))
}

/// The IDs of the child processes of `parent`, ended ones still waiting to be reaped included, read
/// with `proc_listchildpids`.
pub(crate) fn children(parent: u32) -> io::Result<Vec<u32>> {
    let parent =
        libc::pid_t::try_from(parent).map_err(|_| io::Error::from(io::ErrorKind::InvalidInput))?;
    let mut capacity = 64_usize;
    loop {
        let mut pids = vec![0 as libc::pid_t; capacity];
        let bytes = libc::c_int::try_from(capacity * size_of::<libc::pid_t>())
            .map_err(|_| io::Error::from(io::ErrorKind::InvalidData))?;
        // SAFETY: `pids` is an owned, writable buffer of `bytes` bytes; the call writes at most that
        // many and returns how many IDs it wrote.
        let listed = unsafe { libc::proc_listchildpids(parent, pids.as_mut_ptr().cast(), bytes) };
        let listed = usize::try_from(listed).map_err(|_| io::Error::last_os_error())?;
        // A full buffer may have left children out, so a larger one reads them again.
        if listed >= capacity && capacity < MAXIMUM_CHILDREN {
            capacity *= 4;
            continue;
        }
        pids.truncate(listed.min(capacity));
        return Ok(pids
            .into_iter()
            .filter_map(|pid| u32::try_from(pid).ok())
            .filter(|pid| *pid != 0)
            .collect());
    }
}

/// The most child IDs one read lists.
const MAXIMUM_CHILDREN: usize = 4096;

/// Whether the live process `pid` is the one a Terminal Host sample names with the creation time
/// `created`, in 100 ns units since 1601 UTC. The Host derives that time from this same start in
/// microseconds, so the two agree exactly.
pub(crate) fn sampled(pid: u32, created: u64) -> bool {
    matches!(started(pid), Ok(Started::At(start)) if start
        .checked_mul(10)
        .and_then(|intervals| intervals.checked_add(UNIX_EPOCH_FILETIME))
        == Some(created))
}

/// The paths of the files the process `pid` holds open: `proc_pidinfo` with `PROC_PIDLISTFDS` lists
/// its descriptors, and `proc_pidfdinfo` with `PROC_PIDFDVNODEPATHINFO` reads the path of each one
/// that names a vnode. A descriptor closed or reused between the two reads, or whose path is empty,
/// is left out. A list that may not be whole, or that has more than [`MAXIMUM_DESCRIPTOR_SLOTS`]
/// slots or [`MAXIMUM_OPEN_FILES`] vnodes, is refused.
pub(crate) fn open_files(pid: u32) -> io::Result<Vec<PathBuf>> {
    let invalid = || io::Error::from(io::ErrorKind::InvalidData);
    let pid =
        libc::c_int::try_from(pid).map_err(|_| io::Error::from(io::ErrorKind::InvalidInput))?;
    // SAFETY: a null buffer of zero bytes asks only how many bytes the list needs; nothing is
    // written.
    let needed =
        unsafe { libc::proc_pidinfo(pid, libc::PROC_PIDLISTFDS, 0, std::ptr::null_mut(), 0) };
    if needed <= 0 {
        return Err(io::Error::last_os_error());
    }
    // Room past the size the kernel gives keeps descriptors opened since from filling the buffer.
    let capacity =
        usize::try_from(needed).map_err(|_| invalid())? / size_of::<libc::proc_fdinfo>() + 32;
    if capacity > MAXIMUM_DESCRIPTOR_SLOTS {
        return Err(invalid());
    }
    let empty = libc::proc_fdinfo {
        proc_fd: 0,
        proc_fdtype: 0,
    };
    let mut descriptors = vec![empty; capacity];
    let bytes =
        libc::c_int::try_from(capacity * size_of::<libc::proc_fdinfo>()).map_err(|_| invalid())?;
    // SAFETY: `descriptors` is an owned, writable buffer of `bytes` bytes; the call writes at most
    // that many and returns how many it wrote, and every bit pattern is a valid `proc_fdinfo`, which
    // holds only integers.
    let written = unsafe {
        libc::proc_pidinfo(
            pid,
            libc::PROC_PIDLISTFDS,
            0,
            descriptors.as_mut_ptr().cast(),
            bytes,
        )
    };
    // libproc answers a failure with zero; a process with no descriptor at all is none this reads.
    if written <= 0 {
        return Err(io::Error::last_os_error());
    }
    let listed = usize::try_from(written).map_err(|_| invalid())? / size_of::<libc::proc_fdinfo>();
    // A full buffer may have left descriptors out.
    if listed >= capacity {
        return Err(invalid());
    }
    descriptors.truncate(listed);
    let vnode = u32::try_from(libc::PROX_FDTYPE_VNODE).map_err(|_| invalid())?;
    let files: Vec<libc::c_int> = descriptors
        .iter()
        .filter(|descriptor| descriptor.proc_fdtype == vnode)
        .map(|descriptor| descriptor.proc_fd)
        .collect();
    if files.len() > MAXIMUM_OPEN_FILES {
        return Err(invalid());
    }
    let size = libc::c_int::try_from(size_of::<VnodePathInformation>()).map_err(|_| invalid())?;
    Ok(files
        .into_iter()
        .filter_map(|descriptor| {
            let mut information = MaybeUninit::<VnodePathInformation>::zeroed();
            // SAFETY: the buffer is zeroed storage of exactly `size` bytes owned here, and the
            // kernel writes at most that many; every bit pattern is a valid
            // `VnodePathInformation`, which holds only integers and characters.
            let written = unsafe {
                proc_pidfdinfo(
                    pid,
                    descriptor,
                    PROC_PIDFDVNODEPATHINFO,
                    information.as_mut_ptr().cast(),
                    size,
                )
            };
            if written != size {
                return None;
            }
            // SAFETY: the zeroed buffer is fully written, and any bit pattern is valid.
            let information = unsafe { information.assume_init() };
            let path: Vec<u8> = information
                .vnode
                .vip_path
                .as_flattened()
                .iter()
                .map(|character| u8::from_ne_bytes(character.to_ne_bytes()))
                .take_while(|byte| *byte != 0)
                .collect();
            (!path.is_empty()).then(|| PathBuf::from(OsString::from_vec(path)))
        })
        .collect())
}

/// The most descriptor slots one open-file read lists.
const MAXIMUM_DESCRIPTOR_SLOTS: usize = 65_536;
/// The most vnode descriptors whose paths one open-file read looks up.
const MAXIMUM_OPEN_FILES: usize = 4096;

/// The `proc_pidfdinfo` flavor that writes a [`VnodePathInformation`], from `<sys/proc_info.h>`.
const PROC_PIDFDVNODEPATHINFO: libc::c_int = 2;

/// `struct vnode_fdinfowithpath` from `<sys/proc_info.h>`, which libc does not declare: what
/// `PROC_PIDFDVNODEPATHINFO` writes, ending in the descriptor's NUL-terminated path.
#[repr(C)]
#[derive(Clone, Copy)]
struct VnodePathInformation {
    /// `struct proc_fileinfo`: two `uint32_t`, an `off_t`, an `int32_t` and a `uint32_t`, unread.
    _file: [u64; 3],
    vnode: libc::vnode_info_path,
}

// The kernel writes exactly `PROC_PIDFDVNODEPATHINFO_SIZE` bytes, 1200 on every 64-bit macOS, and
// the path is its last `MAXPATHLEN` bytes.
const _: () = assert!(size_of::<VnodePathInformation>() == 1200);
const _: () = assert!(size_of::<libc::vnode_info_path>() == 1176);
const _: () = assert!(std::mem::offset_of!(VnodePathInformation, vnode) == 24);

// libc declares `proc_pidinfo` but not `proc_pidfdinfo`, which libproc exports beside it.
unsafe extern "C" {
    fn proc_pidfdinfo(
        pid: libc::c_int,
        descriptor: libc::c_int,
        flavor: libc::c_int,
        buffer: *mut libc::c_void,
        size: libc::c_int,
    ) -> libc::c_int;
}

#[cfg(test)]
#[deny(unsafe_code)]
mod tests;
