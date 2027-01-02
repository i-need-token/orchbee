"""Isolated Orchbee installs for update tests on macOS; the same names as ob.py on Windows.

Every sandbox has its own HOME, data root, store and temp folder under $UH/w, gets no
inherited ORCHBEE_* variable and a PATH of the system folders only. Processes are signalled by PID only,
after their start time and their path under the sandbox root were checked again.
"""

import json
import os
import pathlib
import re
import shutil
import signal
import subprocess
import sys
import time

SP = pathlib.Path(os.environ["UH"])
PY = "/usr/bin/python3"
PROBE = SP / "scripts" / "probe.py"


def processes(commands=False):
    """{pid: (created, ppid, image, commandline)} of this user's processes."""
    out = {}
    text = subprocess.run(["/bin/ps", "-xo", "pid=,ppid=,lstart=,command="], capture_output=True, text=True,
                          errors="replace", env={"LANG": "C", "PATH": "/bin:/usr/bin"}).stdout
    for line in text.splitlines():
        m = re.match(r"\s*(\d+)\s+(\d+)\s+(\w+\s+\w+\s+\d+\s+[\d:]+\s+\d+)\s+(.*)$", line)
        if m:
            out[int(m.group(1))] = (m.group(3), int(m.group(2)), m.group(4).split(" ")[0], m.group(4))
    return out


def footprint(pid):
    """Megabytes the system counts for a process of this user."""
    import ctypes

    class Usage(ctypes.Structure):
        _fields_ = [("uuid", ctypes.c_uint8 * 16)] + [(n, ctypes.c_uint64) for n in (
            "user", "system", "pkg_idle", "interrupt", "pageins", "wired", "resident", "footprint", "start", "abs")] + [("more", ctypes.c_uint64 * 40)]

    usage = Usage()
    ctypes.CDLL("/usr/lib/libproc.dylib").proc_pid_rusage(int(pid), 0, ctypes.byref(usage))
    return usage.footprint / 2**20


def alive(pid, created):
    found = processes().get(pid)
    return bool(found) and found[0] == created and "<defunct>" not in found[3]


def signal_exact(pid, created, under, number):
    found = processes().get(pid)
    if not found or found[0] != created or str(under) + "/" not in found[3]:
        return False
    try:
        os.kill(pid, number)
    except ProcessLookupError:
        return False
    return True


def end_exact(pid, created, under):
    return signal_exact(pid, created, under, signal.SIGKILL)


def suspend_exact(pid, created, under, resume=False):
    return signal_exact(pid, created, under, signal.SIGCONT if resume else signal.SIGSTOP)


def release_dir(version):
    return SP / "x" / f"beta.{version}" / f"orchbee-0.1.0-beta.{version}-{os.environ['UH_PLATFORM']}"


def outside_job(env, argv, cwd):
    """Starts argv in a session of its own, as a window does."""
    return subprocess.Popen(argv, env=env, cwd=str(cwd), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL, start_new_session=True).pid


def spelled(program, arg):
    """A client up to beta.34 takes a terminal's plain id only; to a later one that number may also be a Panel."""
    found, version = re.fullmatch(r"terminal:0x([0-9a-f]+)", arg), re.search(r"beta\.(\d+)", str(program))
    return f"{int(found[1], 16):032x}" if found and version and int(version[1]) <= 34 else arg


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
        for sub in ("home", "store", "tmp", "work", "user"):
            (self.root / sub).mkdir(parents=True); os.chmod(self.root / sub, 0o700)
        return self

    def env(self, **extra):
        r = self.root
        env = {
            "HOME": str(r / "user"), "USER": os.environ.get("USER", "x"), "LOGNAME": os.environ.get("LOGNAME", "x"),
            "PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "SHELL": "/bin/zsh", "LANG": "en_US.UTF-8", "TERM": "xterm-256color",
            "TMPDIR": str(r / "tmp"), "ZDOTDIR": str(r / "user"), "HISTFILE": "/dev/null",
            "ORCHBEE_HOME": str(r / "home"), "ORCHBEE_INSTALL_DIR": str(r / "store"),
        }
        env.update(extra)
        return env

    def client(self, version=None):
        if version is None:
            version = self.active()
        return self.root / "store" / "versions" / f"0.1.0-beta.{version}" / "orchbee"

    def active(self):
        product = json.loads((self.root / "store" / "active.json").read_text("utf-8"))["active"]["product"]
        return product.rsplit(".", 1)[1]

    def run(self, program, *argv, timeout=60, env=None, stdin=None):
        args = [str(program)]
        if self.session:
            args += ["--session", self.session]
        done = subprocess.run(args + [spelled(program, a) for a in argv], capture_output=True, text=True, encoding="utf-8", errors="replace",
                              env=env or self.env(), cwd=str(self.root / "work"), timeout=timeout,
                              stdin=subprocess.DEVNULL if stdin is None else None, input=stdin)
        return done

    def doc(self, *argv, version=None, program=None, timeout=60):
        done = self.run(program or self.client(version), *argv, "--format", "json", timeout=timeout)
        try:
            return done.returncode, json.loads(done.stdout)
        except ValueError:
            return done.returncode, {"stdout": done.stdout[-800:], "stderr": done.stderr[-800:]}

    def place(self, version):
        """Puts an unsigned scratch build of the fixed state into this store and makes it active."""
        import hashlib, shutil
        if not (self.root / "store" / "active.json").exists():
            self.install("38")
        t = time.time()
        product = f"0.1.0-beta.{version}"
        target = self.root / "store" / "versions" / product
        shutil.copytree(SP / "x" / f"head.{version}", target, symlinks=True)
        for each in [target, *target.rglob("*")]:
            if each.is_symlink():
                continue
            runs = each.is_dir() or bool(each.stat().st_mode & 0o100)
            each.chmod(0o700 if runs else 0o600)
        entry = {"product": product, "manifest": hashlib.sha256((target / "release.json").read_bytes()).hexdigest()}
        path = self.root / "store" / "active.json"
        pointer = json.loads(path.read_text("utf-8"))
        pointer["previous"], pointer["active"] = pointer["active"], entry
        fallback = pointer.setdefault("extensions", {}).setdefault("fallback", {"held": []})
        fallback["move"] = {"back": True, "entry": entry}
        fresh = path.with_suffix(".new")
        fresh.write_text(json.dumps(pointer), "utf-8")
        fresh.chmod(0o600)
        os.replace(fresh, path)
        self.say(f"placed the fixed build as beta.{version} in {time.time() - t:.1f}s active={self.active()}")
        return 0, {}

    def install(self, version, *more):
        if int(version) > 38:
            return self.place(version)
        t = time.time()
        code, doc = self.doc("install", "--no-path", *more, program=release_dir(version) / "orchbee", timeout=300)
        self.say(f"install beta.{version}: exit {code} in {time.time() - t:.1f}s active={self.active()}")
        if code != 0:
            self.say(json.dumps(doc)[:1500])
        return code, doc

    def start(self, version=None):
        argv = [str(self.client(version))] + (["--session", self.session] if self.session else []) + ["server", "start"]
        outside_job(self.env(), argv, self.root / "work")
        for _ in range(150):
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
        inner = [PY, "-I", "-u", str(PROBE), mode, str(record), *map(str, args)]
        if via == "zsh":
            launch = ["/bin/zsh", "-f", "-c", " ".join('"' + x + '"' for x in inner) + "; exec /bin/zsh -f"]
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
        """Every process whose command line lies under this sandbox."""
        low = str(self.root) + "/"
        return [{"pid": pid, "created": c, "ppid": p, "image": image, "cmd": line}
                for pid, (c, p, image, line) in processes().items() if pid != os.getpid() and low in line
                and "matrix.py" not in line]

    def orchbee(self):
        """This sandbox's Orchbee processes as {version: [(role, pid, created)]}."""
        out = {}
        low = str(self.root / "store") + "/"
        for p in self.mine():
            if not p["image"].startswith(low):
                continue
            found = re.search(r"versions/(?:0\.1\.0-)?([^/]+)/(.+)$", p["image"])
            version, name = (found.group(1), found.group(2)) if found else ("bin", p["image"])
            role, line = name.replace("orchbee-", ""), p["cmd"]
            if role == "terminal-host":
                role = "keeper" if re.search(r"terminal-host keep ", line) else "host"
            elif role == "orchbee":
                found = re.search(r"--([a-z-]+)", line)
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
        for _ in range(4):
            left = self.mine()
            if not left:
                break
            for p in left:
                end_exact(p["pid"], p["created"], self.root)
            time.sleep(0.3)
        self.say("cleanup, left:", [(p["pid"], p["image"]) for p in self.mine()])

    def remove(self):
        shutil.rmtree(self.root, ignore_errors=True)


def production():
    """The installed Orchbee's processes: every one outside the test folder."""
    return sorted((pid, p[0]) for pid, p in processes().items()
                  if re.search(r"orchbee-(server|worker|terminal-host)|/Orchbee\.app/", p[2]) and str(SP) not in p[3])
