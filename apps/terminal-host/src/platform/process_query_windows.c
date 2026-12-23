#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <winternl.h>
#include <stdint.h>
#include <stddef.h>
#include <string.h>

enum { OB_PROCESS_LIMIT = 256, OB_TEXT_LIMIT = 4096 };
#define OB_CONSOLE_UNKNOWN 0xffffffffu

/* This fixed ABI is mirrored and asserted in process_query_windows.zig. */
struct ob_process_facts {
    uint64_t creation_time;
    uint32_t parent_pid;
    uint32_t image_length;
    uint32_t command_length;
    uint32_t directory_length;
    /* Console host PID with flag bits removed; 0 means no console. */
    uint32_t console_host;
    uint32_t reserved;
    uint16_t image[OB_TEXT_LIMIT];
    uint16_t command[OB_TEXT_LIMIT];
    uint16_t directory[OB_TEXT_LIMIT];
};
_Static_assert(offsetof(struct ob_process_facts, image) == 32, "process facts ABI");
_Static_assert(sizeof(struct ob_process_facts) == 24608, "process facts size");

/* A full fixed-capacity list or an explicit error, never a truncated list: a list
 * that does not fit fails with ERROR_MORE_DATA. Job accounting can still count a
 * member whose exit is under way after the list has dropped it, so the listed
 * members, not the accounting, are the membership.
 * Return 1 for success, 2 for capacity, 0 for an unavailable OS observation. */
int ob_windows_job_process_ids(HANDLE job, uint32_t *ids, uint32_t *count) {
    struct {
        DWORD assigned;
        DWORD listed;
        ULONG_PTR ids[OB_PROCESS_LIMIT];
    } list = {0};
    if (!QueryInformationJobObject(job, JobObjectBasicProcessIdList,
            &list, sizeof(list), NULL)) {
        return GetLastError() == ERROR_MORE_DATA ? 2 : 0;
    }
    if (list.assigned > OB_PROCESS_LIMIT || list.listed > OB_PROCESS_LIMIT) return 2;
    for (DWORD i = 0; i < list.listed; ++i) {
        if (list.ids[i] == 0 || list.ids[i] > UINT32_MAX) return 0;
        ids[i] = (uint32_t)list.ids[i];
    }
    *count = list.listed;
    return 1;
}

/* Return 1 with a pinned member handle, 2 when the member denies limited
 * query rights (an opaque row), or 0 when the PID no longer names a live member.
 * The caller retains every opened handle until the sample is complete so the
 * numeric PID cannot be recycled under a published row. */
int ob_windows_open_job_process(HANDLE job, uint32_t pid, HANDLE *out) {
    *out = NULL;
    const DWORD rights = PROCESS_QUERY_LIMITED_INFORMATION | SYNCHRONIZE;
    HANDLE process = OpenProcess(rights | PROCESS_VM_READ, FALSE, pid);
    if (process == NULL) process = OpenProcess(rights, FALSE, pid);
    if (process == NULL) return GetLastError() == ERROR_ACCESS_DENIED ? 2 : 0;
    BOOL member = FALSE;
    if (!IsProcessInJob(process, job, &member) || !member ||
            WaitForSingleObject(process, 0) != WAIT_TIMEOUT) {
        CloseHandle(process);
        return 0;
    }
    *out = process;
    return 1;
}

/* Submit termination for a member the caller keeps pinned with an open handle,
 * so the PID cannot name another process. A member that is already exiting can
 * refuse; the caller's bounded exit wait decides the outcome. */
BOOL ob_windows_terminate_job_process(uint32_t pid, UINT exit_code) {
    HANDLE process = OpenProcess(PROCESS_TERMINATE, FALSE, pid);
    if (process == NULL) return FALSE;
    const BOOL terminated = TerminateProcess(process, exit_code);
    const DWORD error = GetLastError();
    CloseHandle(process);
    SetLastError(error);
    return terminated;
}

typedef LONG (NTAPI *ob_query_process)(HANDLE, ULONG, void *, ULONG, ULONG *);
struct ob_basic_process {
    LONG exit_status;
    void *peb;
    ULONG_PTR affinity;
    LONG priority;
    ULONG_PTR pid;
    ULONG_PTR parent_pid;
};

static FARPROC ntdll_function(const char *name) {
    HMODULE module = GetModuleHandleW(L"ntdll.dll");
    return module == NULL ? NULL : GetProcAddress(module, name);
}

static ob_query_process process_query(void) {
    FARPROC address = ntdll_function("NtQueryInformationProcess");
    ob_query_process query = NULL;
    _Static_assert(sizeof(query) == sizeof(address), "function pointer ABI");
    memcpy(&query, &address, sizeof(query));
    return query;
}

static BOOL read_exact(HANDLE process, uintptr_t address, void *buffer, SIZE_T size) {
    SIZE_T read = 0;
    return address != 0 && address <= UINTPTR_MAX - size &&
        ReadProcessMemory(process, (const void *)address, buffer, size, &read) && read == size;
}

static BOOL read_pointer(HANDLE process, uintptr_t address, BOOL narrow, uintptr_t *value) {
    if (narrow) {
        uint32_t pointer = 0;
        if (!read_exact(process, address, &pointer, sizeof(pointer))) return FALSE;
        *value = pointer;
        return TRUE;
    }
    return read_exact(process, address, value, sizeof(*value));
}

/* Remote UNICODE_STRING is data, not a local pointer. Read a bounded copy and
 * compare the descriptor again. Concurrent mutation is unavailable, not a
 * truncated or reconstructed command. These reads never write remote memory. */
static uint32_t read_text(HANDLE process, uintptr_t address, BOOL narrow, uint16_t *out) {
    unsigned char before[16] = {0};
    unsigned char after[16] = {0};
    const SIZE_T descriptor_size = narrow ? 8 : 16;
    if (!read_exact(process, address, before, descriptor_size)) return UINT32_MAX;
    uint16_t bytes = 0, maximum = 0;
    uintptr_t buffer = 0;
    memcpy(&bytes, before, 2);
    memcpy(&maximum, before + 2, 2);
    if (narrow) {
        uint32_t pointer = 0;
        memcpy(&pointer, before + 4, 4);
        buffer = pointer;
    } else {
        memcpy(&buffer, before + 8, sizeof(buffer));
    }
    if ((bytes & 1) != 0 || bytes > maximum || bytes / 2 > OB_TEXT_LIMIT) return UINT32_MAX;
    if (bytes != 0 && !read_exact(process, buffer, out, bytes)) return UINT32_MAX;
    if (!read_exact(process, address, after, descriptor_size) ||
            memcmp(before, after, descriptor_size) != 0) return UINT32_MAX;
    return bytes / 2;
}

/* ProcessCommandLineInformation needs only PROCESS_QUERY_LIMITED_INFORMATION.
 * The kernel copies the text into this buffer; an oversized or failed query is
 * unavailable, never truncated. */
static uint32_t limited_command(ob_query_process query, HANDLE process, uint16_t *out) {
    union {
        UNICODE_STRING text;
        unsigned char bytes[sizeof(UNICODE_STRING) + OB_TEXT_LIMIT * 2];
    } buffer;
    if (query(process, 60, &buffer, sizeof(buffer), NULL) < 0) return UINT32_MAX;
    const uintptr_t first = (uintptr_t)buffer.bytes;
    const uintptr_t text = (uintptr_t)buffer.text.Buffer;
    const USHORT bytes = buffer.text.Length;
    if ((bytes & 1) != 0 || bytes / 2 > OB_TEXT_LIMIT) return UINT32_MAX;
    if (bytes == 0) return 0;
    if (text < first || text - first > sizeof(buffer.bytes) - bytes) return UINT32_MAX;
    memcpy(out, buffer.text.Buffer, bytes);
    return bytes / 2;
}

/* ProcessConsoleHostProcess also needs only limited rights. Its low two bits
 * are flags; the rest is the console host PID, or 0 without a console. */
static uint32_t console_host(ob_query_process query, HANDLE process) {
    ULONG_PTR value = 0;
    if (query(process, 49, &value, sizeof(value), NULL) < 0) return OB_CONSOLE_UNKNOWN;
    value &= ~(ULONG_PTR)3;
    return value < OB_CONSOLE_UNKNOWN ? (uint32_t)value : OB_CONSOLE_UNKNOWN;
}

/* The console of a live process only; an exited root has no current console. */
uint32_t ob_windows_console_host(HANDLE process) {
    if (WaitForSingleObject(process, 0) != WAIT_TIMEOUT) return OB_CONSOLE_UNKNOWN;
    ob_query_process query = process_query();
    return query == NULL ? OB_CONSOLE_UNKNOWN : console_host(query, process);
}

/* Where a process keeps the parameters it was started with. Native/WOW64 layouts
 * are confined to these offsets. They are internal RTL layouts, so absence is
 * supported. No field is inferred from launch. */
struct ob_parameters {
    uintptr_t peb;
    BOOL narrow;
    uintptr_t address;
};
enum {
    OB_PARAMETERS = 0x20, OB_PARAMETERS_NARROW = 0x10,
    OB_DIRECTORY = 0x38, OB_DIRECTORY_NARROW = 0x24,
    OB_COMMAND = 0x70, OB_COMMAND_NARROW = 0x40,
    OB_ENVIRONMENT = 0x80, OB_ENVIRONMENT_NARROW = 0x48,
    OB_ENVIRONMENT_SIZE = 0x3f0, OB_ENVIRONMENT_SIZE_NARROW = 0x290,
};

static BOOL read_parameters_address(HANDLE process, const struct ob_parameters *at, uintptr_t *address) {
    return read_pointer(process, at->peb + (at->narrow ? OB_PARAMETERS_NARROW : OB_PARAMETERS), at->narrow, address);
}

static BOOL find_parameters(ob_query_process query, HANDLE process, uint32_t *parent_pid, struct ob_parameters *at) {
    struct ob_basic_process basic = {0};
    if (query(process, 0, &basic, sizeof(basic), NULL) < 0) return FALSE;
    if (basic.parent_pid > 0 && basic.parent_pid <= UINT32_MAX) *parent_pid = (uint32_t)basic.parent_pid;
    at->peb = (uintptr_t)basic.peb;
    at->narrow = sizeof(uintptr_t) == 4;
    if (!at->narrow) {
        ULONG_PTR wow64 = 0;
        if (query(process, 26, &wow64, sizeof(wow64), NULL) < 0) return FALSE;
        if (wow64 != 0) { at->peb = wow64; at->narrow = TRUE; }
    }
    return at->peb != 0 && at->peb <= UINTPTR_MAX - OB_PARAMETERS &&
        read_parameters_address(process, at, &at->address) &&
        at->address != 0 && at->address <= UINTPTR_MAX - OB_ENVIRONMENT_SIZE;
}

static void read_parameters(ob_query_process query, HANDLE process, struct ob_process_facts *facts) {
    struct ob_parameters at;
    if (!find_parameters(query, process, &facts->parent_pid, &at)) return;
    /* The limited query already supplied the command line where available. */
    const BOOL command = facts->command_length == UINT32_MAX;
    if (command) facts->command_length =
        read_text(process, at.address + (at.narrow ? OB_COMMAND_NARROW : OB_COMMAND), at.narrow, facts->command);
    facts->directory_length =
        read_text(process, at.address + (at.narrow ? OB_DIRECTORY_NARROW : OB_DIRECTORY), at.narrow, facts->directory);
    uintptr_t after = 0;
    if (!read_parameters_address(process, &at, &after) || after != at.address) {
        if (command) facts->command_length = UINT32_MAX;
        facts->directory_length = UINT32_MAX;
    }
}

/* Whether the environment of `process`, a handle with PROCESS_VM_READ, holds the
 * variable `name`, given with its '='. `scratch` takes the whole block; one that
 * does not fit or cannot be read holds none. */
BOOL ob_windows_process_has_variable(HANDLE process, const uint16_t *name, uint32_t name_length,
        unsigned char *scratch, uint32_t scratch_bytes) {
    ob_query_process query = process_query();
    struct ob_parameters at;
    uint32_t parent_pid = 0;
    uintptr_t block = 0, bytes = 0;
    if (query == NULL || !find_parameters(query, process, &parent_pid, &at) ||
            !read_pointer(process, at.address + (at.narrow ? OB_ENVIRONMENT_NARROW : OB_ENVIRONMENT), at.narrow, &block) ||
            !read_pointer(process, at.address + (at.narrow ? OB_ENVIRONMENT_SIZE_NARROW : OB_ENVIRONMENT_SIZE), at.narrow, &bytes) ||
            bytes > scratch_bytes || !read_exact(process, block, scratch, bytes)) return FALSE;
    const uint16_t *units = (const uint16_t *)(const void *)scratch;
    const size_t count = bytes / 2;
    for (size_t start = 0; start + name_length <= count;) {
        if (memcmp(units + start, name, (size_t)name_length * 2) == 0) return TRUE;
        while (start < count && units[start] != 0) ++start;
        ++start;
    }
    return FALSE;
}

enum { OB_DEVICE_LIMIT = 512 };

/* Puts the drive letter in place of the device that `path` starts with, and
 * returns the new length, or 0 when no letter stands for that device. */
static uint32_t drive_path(uint16_t *path, uint32_t length) {
    const DWORD present = GetLogicalDrives();
    for (DWORD index = 0; index < 26; ++index) {
        if ((present >> index & 1) == 0) continue;
        const WCHAR drive[] = {(WCHAR)(L'A' + index), L':', 0};
        WCHAR device[OB_DEVICE_LIMIT];
        if (QueryDosDeviceW(drive, device, OB_DEVICE_LIMIT) == 0) continue;
        const uint32_t prefix = (uint32_t)lstrlenW(device);
        if (prefix < 2 || prefix >= length || path[prefix] != L'\\' ||
                CompareStringOrdinal((const WCHAR *)path, (int)prefix, device, (int)prefix, TRUE) != CSTR_EQUAL) continue;
        path[0] = drive[0];
        path[1] = drive[1];
        memmove(path + 2, path + prefix, (size_t)(length - prefix) * 2);
        return length - prefix + 2;
    }
    return 0;
}

/* The program file `process` was started from, as at most `capacity` units of
 * `path`; returns their number, or UINT32_MAX when it cannot be read.
 * Windows kept that name when the process started, under its device. The name with
 * a drive letter it asks the file system for, which can wait while other processes
 * start from the same file: one busy bash.exe took half a second. So only a file on
 * a device without a letter, such as a network share, is asked for that way. */
uint32_t ob_windows_program_path(HANDLE process, uint16_t *path, uint32_t capacity) {
    DWORD length = capacity;
    if (QueryFullProcessImageNameW(process, PROCESS_NAME_NATIVE, (WCHAR *)path, &length)) {
        const uint32_t units = drive_path(path, length);
        if (units != 0) return units;
    }
    length = capacity;
    return QueryFullProcessImageNameW(process, 0, (WCHAR *)path, &length) ? length : UINT32_MAX;
}

/* Return 1 with facts, 0 when the process exited, or 2 when a live process
 * withholds its creation time and therefore becomes an opaque row. The image,
 * command line, and console use limited rights; only the current directory and
 * the command-line fallback read process memory. Each failure is absence. */
int ob_windows_process_facts(HANDLE process, struct ob_process_facts *facts) {
    ZeroMemory(facts, sizeof(*facts));
    facts->image_length = UINT32_MAX;
    facts->command_length = UINT32_MAX;
    facts->directory_length = UINT32_MAX;
    facts->console_host = OB_CONSOLE_UNKNOWN;
    FILETIME created = {0}, exited = {0}, kernel = {0}, user = {0};
    if (!GetProcessTimes(process, &created, &exited, &kernel, &user))
        return WaitForSingleObject(process, 0) == WAIT_TIMEOUT ? 2 : 0;
    facts->creation_time = ((uint64_t)created.dwHighDateTime << 32) | created.dwLowDateTime;
    if (facts->creation_time == 0) return 2;
    facts->image_length = ob_windows_program_path(process, facts->image, OB_TEXT_LIMIT);
    ob_query_process query = process_query();
    if (query != NULL) {
        facts->command_length = limited_command(query, process, facts->command);
        facts->console_host = console_host(query, process);
        read_parameters(query, process, facts);
    }
    return WaitForSingleObject(process, 0) == WAIT_TIMEOUT ? 1 : 0;
}

/* SystemProcessInformation as declared by winternl.h, with its reserved fields
 * named. It lists live processes without opening them. */
struct ob_system_process {
    ULONG next;
    ULONG threads;
    LARGE_INTEGER reserved[3];
    LARGE_INTEGER create_time;
    LARGE_INTEGER user_time;
    LARGE_INTEGER kernel_time;
    UNICODE_STRING image_name;
    LONG base_priority;
    HANDLE pid;
    HANDLE parent_pid;
};
#if defined(_WIN64)
_Static_assert(offsetof(struct ob_system_process, create_time) == 32, "system process ABI");
_Static_assert(offsetof(struct ob_system_process, pid) == 80, "system process ABI");
_Static_assert(offsetof(struct ob_system_process, parent_pid) == 88, "system process ABI");
#endif

typedef LONG (NTAPI *ob_query_system)(ULONG, void *, ULONG, ULONG *);

/* Identity for members that deny limited rights. One system snapshot supplies
 * creation time and parent PID for the requested PIDs only; everything else in
 * the snapshot is discarded. A PID absent from the snapshot keeps creation time
 * 0, meaning exited. Return FALSE on an OS failure. */
BOOL ob_windows_process_identities(
        const uint32_t *pids, uint32_t count, uint64_t *creation, uint32_t *parent) {
    FARPROC address = ntdll_function("NtQuerySystemInformation");
    ob_query_system query = NULL;
    _Static_assert(sizeof(query) == sizeof(address), "function pointer ABI");
    memcpy(&query, &address, sizeof(query));
    if (query == NULL) return FALSE;
    for (uint32_t i = 0; i < count; ++i) {
        creation[i] = 0;
        parent[i] = 0;
    }
    ULONG size = 1u << 20;
    for (int attempt = 0; attempt < 4; ++attempt) {
        unsigned char *buffer = HeapAlloc(GetProcessHeap(), 0, size);
        if (buffer == NULL) return FALSE;
        ULONG needed = 0;
        const LONG status = query(5, buffer, size, &needed);
        if (status == (LONG)0xC0000004L) {
            HeapFree(GetProcessHeap(), 0, buffer);
            if (size >= (1u << 27)) return FALSE;
            size = needed > size ? needed + (1u << 16) : size * 2;
            continue;
        }
        if (status < 0) {
            HeapFree(GetProcessHeap(), 0, buffer);
            return FALSE;
        }
        for (ULONG offset = 0; offset <= size - sizeof(struct ob_system_process);) {
            const struct ob_system_process *entry = (const void *)(buffer + offset);
            const ULONG_PTR pid = (ULONG_PTR)entry->pid;
            const ULONG_PTR ppid = (ULONG_PTR)entry->parent_pid;
            for (uint32_t i = 0; i < count; ++i) {
                if (pids[i] != pid) continue;
                creation[i] = (uint64_t)entry->create_time.QuadPart;
                parent[i] = ppid <= UINT32_MAX ? (uint32_t)ppid : 0;
            }
            if (entry->next == 0 || entry->next > size - offset) break;
            offset += entry->next;
        }
        HeapFree(GetProcessHeap(), 0, buffer);
        return TRUE;
    }
    return FALSE;
}
