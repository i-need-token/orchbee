"""Isolated Orchbee installs for update tests on Windows.

Every sandbox has its own data root, store, user folders and temp folder, gets no inherited
ORCHBEE_* variable and a PATH of the Windows folders only. Processes are ended by PID only, after
their image path under the sandbox root and their creation time were checked again.
"""

import ctypes
import ctypes.wintypes as w
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import time

SP = pathlib.Path(os.environ["UH"])
PY = os.environ.get("UH_PY", sys.executable)
PROBE = SP / "scripts" / "probe.py"
SYS32 = r"C:\Windows\System32"
PWSH5 = SYS32 + r"\WindowsPowerShell\v1.0\powershell.exe"

k32 = ctypes.WinDLL("kernel32", use_last_error=True)
nt = ctypes.WinDLL("ntdll")
QUERY = 0x1000
TERMINATE = 0x0001
SUSPEND = 0x0800
SYNCHRONIZE = 0x00100000

k32.OpenProcess.restype = w.HANDLE
k32.OpenProcess.argtypes = [w.DWORD, w.BOOL, w.DWORD]
k32.CloseHandle.argtypes = [w.HANDLE]
k32.QueryFullProcessImageNameW.argtypes = [w.HANDLE, w.DWORD, w.LPWSTR, ctypes.POINTER(w.DWORD)]
k32.GetProcessTimes.argtypes = [w.HANDLE] + [ctypes.POINTER(w.FILETIME)] * 4
k32.TerminateProcess.argtypes = [w.HANDLE, w.UINT]
k32.WaitForSingleObject.argtypes = [w.HANDLE, w.DWORD]
k32.IsProcessInJob.argtypes = [w.HANDLE, w.HANDLE, ctypes.POINTER(w.BOOL)]
k32.CreateToolhelp32Snapshot.restype = w.HANDLE
nt.NtQueryInformationProcess.argtypes = [w.HANDLE, ctypes.c_int, ctypes.c_void_p, w.ULONG, ctypes.POINTER(w.ULONG)]
nt.NtSuspendProcess.argtypes = [w.HANDLE]
nt.NtResumeProcess.argtypes = [w.HANDLE]


def spelled(program, arg):
    """A client up to beta.34 takes a terminal's plain id only; to a later one that number may also be a Panel."""
    found, version = re.fullmatch(r"terminal:0x([0-9a-f]+)", arg), re.search(r"beta\.(\d+)", str(program))
    return f"{int(found[1], 16):032x}" if found and version and int(version[1]) <= 34 else arg


class PROCESSENTRY32W(ctypes.Structure):
    _fields_ = [
        ("dwSize", w.DWORD), ("cntUsage", w.DWORD), ("th32ProcessID", w.DWORD),
        ("th32DefaultHeapID", ctypes.c_size_t), ("th32ModuleID", w.DWORD), ("cntThreads", w.DWORD),
        ("th32ParentProcessID", w.DWORD), ("pcPriClassBase", ctypes.c_long), ("dwFlags", w.DWORD),
        ("szExeFile", ctypes.c_wchar * 260),
    ]


k32.Process32FirstW.argtypes = [w.HANDLE, ctypes.POINTER(PROCESSENTRY32W)]
k32.Process32NextW.argtypes = [w.HANDLE, ctypes.POINTER(PROCESSENTRY32W)]


def _created(handle):
    a, b, c, d = (w.FILETIME() for _ in range(4))
    if not k32.GetProcessTimes(handle, ctypes.byref(a), ctypes.byref(b), ctypes.byref(c), ctypes.byref(d)):
        return None
    return (a.dwHighDateTime << 32) | a.dwLowDateTime


def _image(handle):
    size = w.DWORD(32768)
    text = ctypes.create_unicode_buffer(size.value)
    return text.value if k32.QueryFullProcessImageNameW(handle, 0, text, ctypes.byref(size)) else None


def _cmdline(handle):
    need = w.ULONG(0)
    nt.NtQueryInformationProcess(handle, 60, None, 0, ctypes.byref(need))
    if not need.value:
        return ""
    buf = ctypes.create_string_buffer(need.value + 64)
    if nt.NtQueryInformationProcess(handle, 60, buf, len(buf), ctypes.byref(need)) != 0:
        return ""
    length = int.from_bytes(buf.raw[0:2], "little")
    pointer = int.from_bytes(buf.raw[8:16], "little")
    return ctypes.wstring_at(pointer, length // 2) if pointer else ""


def processes(commands=False):
    """{pid: (created, ppid, image, commandline)} of every process this user can query."""
    out = {}
    snap = k32.CreateToolhelp32Snapshot(2, 0)
    entry = PROCESSENTRY32W()
    entry.dwSize = ctypes.sizeof(entry)
    more = k32.Process32FirstW(snap, ctypes.byref(entry))
    while more:
        pid = entry.th32ProcessID
        handle = k32.OpenProcess(QUERY, False, pid)
        if handle:
            out[pid] = (_created(handle), entry.th32ParentProcessID, _image(handle) or entry.szExeFile,
                        _cmdline(handle) if commands else "")
            k32.CloseHandle(handle)
        more = k32.Process32NextW(snap, ctypes.byref(entry))
    k32.CloseHandle(snap)
    return out


def footprint(pid):
    """Megabytes of private memory of a process."""
    class Counters(ctypes.Structure):
        _fields_ = [("cb", w.DWORD), ("faults", w.DWORD)] + [(n, ctypes.c_size_t) for n in (
            "peak", "working", "qpp", "qp", "qnpp", "qnp", "pagefile", "peakpagefile", "private")]

    k = ctypes.WinDLL("kernel32")
    k.OpenProcess.restype = w.HANDLE
    k.CloseHandle.argtypes = [w.HANDLE]
    k.K32GetProcessMemoryInfo.argtypes = [w.HANDLE, ctypes.c_void_p, w.DWORD]
    handle, found = k.OpenProcess(0x1000, False, int(pid)), Counters()
    found.cb = ctypes.sizeof(found)
    k.K32GetProcessMemoryInfo(handle, ctypes.byref(found), found.cb)
    k.CloseHandle(handle)
    return (found.private + sections(pid)) / 2**20


def sections(pid):
    """Bytes committed in shared memory without a file that the process has mapped."""
    class Region(ctypes.Structure):
        _fields_ = [("base", ctypes.c_void_p), ("allocation", ctypes.c_void_p), ("allocated", w.DWORD), ("partition", w.WORD),
                    ("size", ctypes.c_size_t), ("state", w.DWORD), ("protect", w.DWORD), ("type", w.DWORD)]

    k = ctypes.WinDLL("kernel32")
    k.OpenProcess.restype = w.HANDLE
    k.CloseHandle.argtypes = [w.HANDLE]
    k.VirtualQueryEx.argtypes = [w.HANDLE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t]
    k.VirtualQueryEx.restype = ctypes.c_size_t
    k.K32GetMappedFileNameW.argtypes = [w.HANDLE, ctypes.c_void_p, ctypes.c_wchar_p, w.DWORD]
    handle, at, total, name = k.OpenProcess(0x0410, False, int(pid)), 0, 0, ctypes.create_unicode_buffer(400)
    region = Region()
    while k.VirtualQueryEx(handle, at, ctypes.byref(region), ctypes.sizeof(region)):
        if region.state == 0x1000 and region.type == 0x40000 and not k.K32GetMappedFileNameW(handle, region.base, name, 400):
            total += region.size
        at = (region.base or 0) + region.size
    k.CloseHandle(handle)
    return total


def alive(pid, created):
    handle = k32.OpenProcess(QUERY | SYNCHRONIZE, False, pid)
    if not handle:
        return False
    same = _created(handle) == created and k32.WaitForSingleObject(handle, 0) == 258
    k32.CloseHandle(handle)
    return same


def in_job(pid):
    handle = k32.OpenProcess(QUERY, False, pid)
    if not handle:
        return None
    answer = w.BOOL()
    k32.IsProcessInJob(handle, None, ctypes.byref(answer))
    k32.CloseHandle(handle)
    return bool(answer.value)


def end_exact(pid, created, under):
    """Ends one process after checking its identity and that its image lies under `under`."""
    handle = k32.OpenProcess(QUERY | TERMINATE | SYNCHRONIZE, False, pid)
    if not handle:
        return False
    image = (_image(handle) or "").lower()
    allowed = image.startswith(str(under).lower() + "\\") or image == PY.lower()
    ok = _created(handle) == created and allowed and bool(k32.TerminateProcess(handle, 137))
    if ok:
        k32.WaitForSingleObject(handle, 5000)
    k32.CloseHandle(handle)
    return ok


def suspend_exact(pid, created, under, resume=False):
    handle = k32.OpenProcess(QUERY | SUSPEND, False, pid)
    if not handle:
        return False
    image = (_image(handle) or "").lower()
    ok = _created(handle) == created and image.startswith(str(under).lower() + "\\")
    if ok:
        (nt.NtResumeProcess if resume else nt.NtSuspendProcess)(handle)
    k32.CloseHandle(handle)
    return ok


def release_dir(version):
    return SP / "x" / f"beta.{version}" / f"orchbee-0.1.0-beta.{version}-windows-x86_64"


def outside_job(env, argv, cwd):
    """Starts argv through WMI, so it is in no Job of the calling terminal, as a click would be."""
    script = r"""
$s = [Console]::In.ReadToEnd() | ConvertFrom-Json
$start = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ EnvironmentVariables = [string[]]$s.env; ShowWindow = [uint16]0; CreateFlags = [uint32]0x08000400 }
$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $s.command; CurrentDirectory = $s.cwd; ProcessStartupInformation = $start }
"$($r.ReturnValue) $($r.ProcessId)"
"""
    doc = json.dumps({"env": [f"{k}={v}" for k, v in env.items()], "command": subprocess.list2cmdline(argv), "cwd": str(cwd)})
    clean = {k: v for k, v in os.environ.items() if not k.upper().startswith("ORCHBEE")}
    clean["PSModulePath"] = SYS32 + r"\WindowsPowerShell\v1.0\Modules"
    done = subprocess.run([PWSH5, "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script], input=doc,
                          capture_output=True, text=True, env=clean, timeout=60)
    code, _, pid = done.stdout.strip().partition(" ")
    if code != "0":
        raise RuntimeError(f"WMI start failed: {done.stdout} {done.stderr}")
    return int(pid)


class Sandbox:
    def __init__(self, name, session=None):
        self.name = name
        self.root = SP / "w" / name
        self.session = session
        self.terms = []
        self.log = []
        self.t0 = time.time()

    def say(self, *parts):
        line = f"[{time.time() - self.t0:7.2f}] " + " ".join(str(p) for p in parts)
        print(line, flush=True)
        self.log.append(line)

    def create(self):
        if self.root.exists():
            raise RuntimeError(f"{self.root} exists")
        for sub in ("home", "store", "tmp", "work", "user/AppData/Local", "user/AppData/Roaming"):
            (self.root / sub).mkdir(parents=True)
        self.own(self.root)
        return self

    @staticmethod
    def own(folder):
        """An administrator's new files belong to the group, which a Session refuses; they become the person's."""
        subprocess.run([SYS32 + r"\icacls.exe", str(folder), "/setowner", os.environ["USERNAME"], "/T", "/C", "/Q"],
                       capture_output=True, check=False)

    def env(self, **extra):
        r = self.root
        env = {
            "SystemRoot": r"C:\Windows", "windir": r"C:\Windows", "SystemDrive": "C:",
            "ComSpec": SYS32 + r"\cmd.exe", "PATHEXT": ".COM;.EXE;.BAT;.CMD",
            "PATH": ";".join([SYS32, r"C:\Windows", SYS32 + r"\Wbem", SYS32 + r"\WindowsPowerShell\v1.0"]),
            "OS": "Windows_NT", "PROCESSOR_ARCHITECTURE": "AMD64", "NUMBER_OF_PROCESSORS": str(os.cpu_count()),
            "ProgramFiles": r"C:\Program Files", "ProgramData": r"C:\ProgramData",
            "USERPROFILE": str(r / "user"), "HOMEDRIVE": "C:", "HOMEPATH": str(r / "user")[2:],
            "LOCALAPPDATA": str(r / "user" / "AppData" / "Local"), "APPDATA": str(r / "user" / "AppData" / "Roaming"),
            "TEMP": str(r / "tmp"), "TMP": str(r / "tmp"),
            "ORCHBEE_HOME": str(r / "home"), "ORCHBEE_INSTALL_DIR": str(r / "store"),
        }
        env.update(extra)
        return env

    def client(self, version=None):
        if version is None:
            version = self.active()
        return self.root / "store" / "versions" / f"0.1.0-beta.{version}" / "orchbee.exe"

    def active(self):
        product = json.loads((self.root / "store" / "active.json").read_text("utf-8"))["active"]["product"]
        return product.rsplit(".", 1)[1]

    def run(self, program, *argv, timeout=60, env=None, stdin=None):
        args = [str(program)]
        if self.session:
            args += ["--session", self.session]
        done = subprocess.run(args + [spelled(program, a) for a in argv], capture_output=True, text=True, encoding="utf-8", errors="replace",
                              env=env or self.env(), cwd=str(self.root / "work"), timeout=timeout,
                              stdin=subprocess.DEVNULL if stdin is None else None, input=stdin,
                              creationflags=0x08000000)
        return done

    def doc(self, *argv, version=None, program=None, timeout=60):
        done = self.run(program or self.client(version), *argv, "--format", "json", timeout=timeout)
        try:
            return done.returncode, json.loads(done.stdout)
        except ValueError:
            return done.returncode, {"stdout": done.stdout[-800:], "stderr": done.stderr[-800:]}

    def place(self, version):
        """Puts an unsigned scratch build of dev HEAD into this store and makes it active, as an install does."""
        import hashlib
        if not (self.root / "store" / "active.json").exists():
            self.install("38")
        t = time.time()
        source = SP / "x" / os.environ.get(f"OB_HEAD_{version}", f"head.{version}")
        product = f"0.1.0-beta.{version}"
        target = self.root / "store" / "versions" / product
        shutil.copytree(source, target)
        self.own(target)
        entry = {"product": product, "manifest": hashlib.sha256((target / "release.json").read_bytes()).hexdigest()}
        path = self.root / "store" / "active.json"
        pointer = json.loads(path.read_text("utf-8"))
        pointer["previous"], pointer["active"] = pointer["active"], entry
        fallback = pointer.setdefault("extensions", {}).setdefault("fallback", {"held": []})
        fallback["move"] = {"back": True, "entry": entry}
        fresh = path.with_suffix(".new")
        fresh.write_text(json.dumps(pointer), "utf-8")
        os.replace(fresh, path)
        self.say(f"placed dev HEAD as beta.{version} in {time.time() - t:.1f}s active={self.active()}")
        return 0, {}

    def install(self, version, *more):
        if int(version) > 38:
            return self.place(version)
        t = time.time()
        code, doc = self.doc("install", "--no-path", *more, program=release_dir(version) / "orchbee.exe", timeout=300)
        self.say(f"install beta.{version}: exit {code} in {time.time() - t:.1f}s active={self.active()}")
        if code != 0:
            self.say(json.dumps(doc)[:1500])
        return code, doc

    def start(self, version=None):
        argv = [str(self.client(version))] + (["--session", self.session] if self.session else []) + ["server", "start"]
        outside_job(self.env(), argv, self.root / "work")
        for _ in range(60):
            code, doc = self.doc("status", "server", version=version)
            if self.roles(doc):
                self.say("server start:", self.brief(doc))
                return doc
            time.sleep(0.2)
        raise RuntimeError(f"the Server did not start: {doc}")

    @staticmethod
    def roles(doc):
        result = doc.get("result") or {}
        return (result.get("server") or {}).get("processes") or []

    @staticmethod
    def brief(doc):
        parts = []
        for p in Sandbox.roles(doc):
            version = str(p.get("version") or "?").replace("0.1.0-", "")
            parts.append(f"{p.get('role')}:{version}:{p.get('processId')}:t{p.get('terminals')}:{p.get('state')}")
        server = (doc.get("result") or {}).get("server") or {}
        rest = {k: v for k, v in server.items() if k not in ("processes", "state")}
        return (" ".join(parts) + " " + json.dumps(rest)) if parts else json.dumps(doc)[:600]

    def open(self, mode, *args, via=None):
        """Opens a Workspace whose terminal runs the probe in `mode`."""
        n = len(self.terms) + 1
        record = self.root / "work" / f"t{n}-{mode}.log"
        inner = [PY, "-I", "-u", "-X", "utf8", str(PROBE), mode, str(record), *map(str, args)]
        if via == "cmd":
            launch = [SYS32 + r"\cmd.exe", "/D", "/K", *inner]
        else:
            launch = inner
        argv = ["workspace", "create", "--label", f"t{n}-{mode}", "--cwd", str(self.root / "work"), "--exec", launch[0]]
        for a in launch[1:]:
            argv += ["--arg", a]
        code, doc = self.doc(*argv)
        ws = ((doc.get("result") or {}).get("workspace") or {}).get("result") or {}
        term = {"n": n, "mode": mode, "record": record, "panel": ws.get("panelId"), "workspace": ws.get("workspaceId")}
        if not term["panel"]:
            raise RuntimeError(f"workspace create {mode}: exit {code} {json.dumps(doc)[:900]}")
        for _ in range(150):
            _, listed = self.doc("terminal", "list")
            for each in (listed.get("result") or {}).get("terminals") or []:
                if (each.get("boundTo") or {}).get("panelId") == term["panel"]:
                    term["id"] = f"terminal:0x{int(each['terminalId'], 16):x}"
            if "id" in term and record.exists() and record.stat().st_size:
                break
            time.sleep(0.1)
        else:
            raise RuntimeError(f"terminal {mode} did not start: {term}")
        first = record.read_text("utf-8").split("\n", 1)[0].split()
        term["pid"] = int(first[1])
        term["created"] = processes()[term["pid"]][0]
        self.terms.append(term)
        return term

    def mine(self, commands=True):
        """Every process whose image or command line lies under this sandbox."""
        low = str(self.root).lower() + "\\"
        out = []
        for pid, (created, ppid, image, line) in processes(commands).items():
            if pid == os.getpid():
                continue
            if (image or "").lower().startswith(low) or low in (line or "").lower():
                out.append({"pid": pid, "created": created, "ppid": ppid, "image": image, "cmd": line})
        return out

    def orchbee(self):
        """This sandbox's Orchbee processes as {version: [(role, pid, created)]}."""
        out = {}
        low = str(self.root / "store").lower() + "\\"
        for p in self.mine():
            if not (p["image"] or "").lower().startswith(low):
                continue
            found = re.search(r"versions\\(?:0\.1\.0-)?([^\\]+)\\(.+)$", p["image"], re.I)
            version, name = (found.group(1), found.group(2)) if found else ("bin", p["image"])
            role = name.replace("orchbee-", "").replace(".exe", "")
            line = p["cmd"]
            if role == "terminal-host":
                role = "keeper" if re.search(r'"?\bkeep\b"?', line) else "host"
            elif role == "orchbee":
                found = re.search(r"--(machine-hub|restart-session|complete-install|automatic-update|[a-z-]+)", line)
                role = "client " + (found.group(0) if found else line[-60:])
            out.setdefault(version, []).append((role, p["pid"], p["created"]))
        return out

    def summary(self):
        return {v: ", ".join(sorted(f"{r}#{pid}" for r, pid, _ in rows)) for v, rows in sorted(self.orchbee().items())}

    def status(self, version=None):
        code, doc = self.doc("status", "server", version=version)
        return doc

    def beats(self, term, since=0.0):
        """(pids seen, last beat, longest gap since `since`, lines of kind other than beat)."""
        pids, last, gap, other = set(), None, 0.0, []
        for line in term["record"].read_text("utf-8", errors="replace").splitlines():
            parts = line.split(" ", 2)
            if len(parts) < 3:
                continue
            at = float(parts[0])
            pids.add(parts[1])
            if parts[2].startswith("beat"):
                if last is not None and at >= since:
                    gap = max(gap, at - last)
                last = at
            elif at >= since:
                other.append(parts[2])
        return pids, last, gap, other

    def wait_moved(self, target, timeout=180, quiet=False):
        """Waits until no Orchbee process of another version than `target` but OpenConsole is left."""
        began = time.time()
        shown = None
        while True:
            procs = self.orchbee()
            old = {v: rows for v, rows in procs.items() if v != f"beta.{target}"}
            left = [(v, r, pid) for v, rows in old.items() for r, pid, _ in rows if "OpenConsole" not in r]
            view = self.summary()
            if view != shown and not quiet:
                self.say(json.dumps(view))
                shown = view
            serving = any(r == "server" for r, _, _ in procs.get(f"beta.{target}", []))
            if serving and not left:
                self.say(f"moved to beta.{target} after {time.time() - began:.1f}s")
                return True, view
            if time.time() - began > timeout:
                self.say(f"NOT finished after {timeout}s; left: {left}")
                return False, view
            time.sleep(0.5)

    def events(self, pattern, since=0.0):
        out = []
        for path in sorted((self.root / "home").rglob("*.jsonl")):
            for line in path.read_text("utf-8", errors="replace").splitlines():
                if re.search(pattern, line):
                    out.append((path.name, line))
        return out

    def check_programs(self, since):
        """Whether every probe still runs as the same process; its longest pause since `since`."""
        rows = []
        for t in self.terms:
            pids, last, gap, _ = self.beats(t, since)
            rows.append((t["n"], t["mode"], "alive" if alive(t["pid"], t["created"]) else "GONE",
                         f"pids={len(pids)}", f"gap={gap:.2f}s", f"last={time.time() - last:.1f}s ago" if last else "no beat"))
        for row in rows:
            self.say("  program", *row)
        return rows

    def ping(self, term, text=None):
        """Sends a line and waits for the probe's record of it: (seconds or None, CLI exit)."""
        text = text or f"ping-{int(time.time() * 1000) % 100000000}"
        t = time.time()
        code, doc = self.doc("terminal", "send", term["id"], "--text", text, "--enter")
        while time.time() - t < (10 if code == 0 else 1):
            if f"line {text}" in term["record"].read_text("utf-8", errors="replace"):
                return time.time() - t, code
            time.sleep(0.05)
        return None, (code, json.dumps(doc)[:400])

    def screen(self, term, lines=5):
        done = self.run(self.client(), "terminal", "read", term["id"], "--source", "visible", "--plain")
        return done.stdout.rstrip().splitlines()[-lines:] if done.returncode == 0 else [f"exit {done.returncode}: {done.stderr[-300:]}"]

    def cleanup(self):
        """Ends what is left of this sandbox, by PID and creation time, probes last."""
        for _ in range(4):
            left = [p for p in self.mine() if (p["image"] or "").lower().startswith(str(self.root).lower() + "\\")
                    or (p["image"] or "").lower() == PY.lower() and str(self.root).lower() in p["cmd"].lower()]
            if not left:
                break
            for p in left:
                end_exact(p["pid"], p["created"], self.root)
            time.sleep(0.3)
        self.say("cleanup, left:", [(p["pid"], p["image"]) for p in self.mine()])

    def remove(self):
        shutil.rmtree(self.root, ignore_errors=True)


PRODUCTION = os.path.join(os.environ["LOCALAPPDATA"], "Programs", "Orchbee").lower() + "\\"


def production():
    """The installed Orchbee's long-lived processes: not its terminals' consoles, not a short command."""
    keep = re.compile(r"orchbee-(server|worker|terminal-host|desktop)\.exe$|cohort\\\\orchbee\.exe$", re.I)
    return sorted((pid, p[0]) for pid, p in processes().items()
                  if (p[2] or "").lower().startswith(PRODUCTION) and keep.search(p[2]))
