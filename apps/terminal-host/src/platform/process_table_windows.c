#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <iphlpapi.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>
#include <winternl.h>

enum { OB_NAME_UNITS = 64, OB_TEXT_UNITS = 4096 };
#define OB_ABSENT 0xffffffffu

/* Defined in process_query_windows.c; OB_ABSENT when the path cannot be read. */
uint32_t ob_windows_program_path(HANDLE process, uint16_t *path, uint32_t capacity);

/* These fixed ABIs are mirrored and asserted in process_table_windows.zig. */
struct ob_table_process {
    uint64_t creation_time;
    uint64_t processor_us;
    uint64_t memory_bytes;
    uint32_t pid;
    uint32_t parent_pid;
    uint32_t name_length;
    uint32_t reserved;
    uint16_t name[OB_NAME_UNITS];
};
_Static_assert(offsetof(struct ob_table_process, name) == 40, "table process ABI");
_Static_assert(sizeof(struct ob_table_process) == 168, "table process size");

struct ob_table_listener {
    uint32_t pid;
    uint16_t port;
    /* 4 or 6; an IPv4 address fills the first four bytes. */
    uint16_t family;
    uint8_t address[16];
};
_Static_assert(sizeof(struct ob_table_listener) == 24, "table listener size");

struct ob_table_text {
    uint32_t image_length;
    uint32_t command_length;
    uint16_t image[OB_TEXT_UNITS];
    /* The first units of a longer command line. */
    uint16_t command[OB_TEXT_UNITS];
};
_Static_assert(sizeof(struct ob_table_text) == 16392, "table text size");

/* SystemProcessInformation up to the private commit, as winternl.h declares it
 * with its reserved fields named. It lists live processes without opening them. */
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
    ULONG handle_count;
    ULONG session_id;
    ULONG_PTR unique_key;
    SIZE_T peak_virtual_size;
    SIZE_T virtual_size;
    ULONG page_fault_count;
    SIZE_T peak_working_set;
    SIZE_T working_set;
    SIZE_T peak_paged_pool;
    SIZE_T paged_pool;
    SIZE_T peak_nonpaged_pool;
    SIZE_T nonpaged_pool;
    SIZE_T pagefile_usage;
    SIZE_T peak_pagefile_usage;
    SIZE_T private_bytes;
};
#if defined(_WIN64)
_Static_assert(offsetof(struct ob_system_process, create_time) == 32, "system process ABI");
_Static_assert(offsetof(struct ob_system_process, pid) == 80, "system process ABI");
_Static_assert(offsetof(struct ob_system_process, private_bytes) == 200, "system process ABI");
#endif

typedef LONG (NTAPI *ob_query_system)(ULONG, void *, ULONG, ULONG *);
typedef LONG (NTAPI *ob_query_process)(HANDLE, ULONG, void *, ULONG, ULONG *);

static FARPROC ntdll_function(const char *name) {
    HMODULE module = GetModuleHandleW(L"ntdll.dll");
    return module == NULL ? NULL : GetProcAddress(module, name);
}

/* Every live process of the computer from one system snapshot, at most `capacity`
 * rows. `scratch` holds the snapshot. Return 1 with the rows, 2 when the snapshot
 * needs `*needed` bytes of scratch, or 0 when it cannot be taken. */
int ob_windows_table_processes(unsigned char *scratch, uint32_t scratch_bytes, uint32_t *needed,
        struct ob_table_process *rows, uint32_t capacity, uint32_t *count) {
    *count = 0;
    *needed = 0;
    FARPROC address = ntdll_function("NtQuerySystemInformation");
    ob_query_system query = NULL;
    _Static_assert(sizeof(query) == sizeof(address), "function pointer ABI");
    memcpy(&query, &address, sizeof(query));
    if (query == NULL) return 0;
    ULONG size = 0;
    const LONG status = query(5, scratch, scratch_bytes, &size);
    if (status == (LONG)0xC0000004L) {
        *needed = size + (1u << 16);
        return 2;
    }
    if (status < 0) return 0;
    for (ULONG offset = 0; scratch_bytes >= sizeof(struct ob_system_process) &&
            offset <= scratch_bytes - sizeof(struct ob_system_process) && *count < capacity;) {
        const struct ob_system_process *entry = (const void *)(scratch + offset);
        const ULONG_PTR pid = (ULONG_PTR)entry->pid;
        const ULONG_PTR parent = (ULONG_PTR)entry->parent_pid;
        if (pid != 0 && pid <= UINT32_MAX) {
            struct ob_table_process *row = &rows[(*count)++];
            row->creation_time = entry->create_time.QuadPart > 0 ? (uint64_t)entry->create_time.QuadPart : 0;
            const LONGLONG processor = entry->user_time.QuadPart + entry->kernel_time.QuadPart;
            row->processor_us = processor > 0 ? (uint64_t)processor / 10 : 0;
            row->memory_bytes = (uint64_t)entry->private_bytes;
            row->pid = (uint32_t)pid;
            row->parent_pid = parent <= UINT32_MAX ? (uint32_t)parent : 0;
            row->reserved = 0;
            const uint32_t units = entry->image_name.Buffer == NULL ? 0 : entry->image_name.Length / 2;
            row->name_length = units < OB_NAME_UNITS ? units : OB_NAME_UNITS;
            if (row->name_length != 0) memcpy(row->name, entry->image_name.Buffer, row->name_length * 2);
        }
        if (entry->next == 0 || entry->next > scratch_bytes - offset) break;
        offset += entry->next;
    }
    return 1;
}

/* The members of `job`, at most `capacity` of them. Return 1 with every member,
 * 2 when more are listed than fit, or 0 when the Job cannot be read. */
int ob_windows_table_members(HANDLE job, uint32_t *pids, uint32_t capacity, uint32_t *count) {
    struct {
        DWORD assigned;
        DWORD listed;
        ULONG_PTR ids[1024];
    } list;
    *count = 0;
    list.assigned = 0;
    list.listed = 0;
    const BOOL whole = QueryInformationJobObject(job, JobObjectBasicProcessIdList, &list, sizeof(list), NULL);
    if (!whole && GetLastError() != ERROR_MORE_DATA) return 0;
    int result = whole ? 1 : 2;
    for (DWORD index = 0; index < list.listed && index < 1024; ++index) {
        if (list.ids[index] == 0 || list.ids[index] > UINT32_MAX) continue;
        if (*count == capacity) return 2;
        pids[(*count)++] = (uint32_t)list.ids[index];
    }
    return result;
}

/* Opens the process that has `pid` and started at `creation_time` when it is a
 * member of `job`, or whatever it belongs to without one: 1 with the handle, 0 when
 * no such process lives, 2 when it is not a member, or 3 when the process denies the
 * access. Every check reads the handle returned, so a reused PID never passes for the
 * process it replaced. */
static int open_member(HANDLE job, uint32_t pid, uint64_t creation_time, DWORD access, HANDLE *out) {
    HANDLE process = OpenProcess(access | PROCESS_QUERY_LIMITED_INFORMATION | SYNCHRONIZE, FALSE, pid);
    if (process == NULL) return GetLastError() == ERROR_ACCESS_DENIED ? 3 : 0;
    FILETIME created, exited, kernel, user;
    BOOL member = FALSE;
    int result = 1;
    if (!GetProcessTimes(process, &created, &exited, &kernel, &user)) {
        result = 3;
    } else if ((((uint64_t)created.dwHighDateTime << 32) | created.dwLowDateTime) != creation_time ||
            WaitForSingleObject(process, 0) != WAIT_TIMEOUT) {
        result = 0;
    } else if (job != NULL && (!IsProcessInJob(process, job, &member) || !member)) {
        result = 2;
    }
    if (result != 1) {
        CloseHandle(process);
        return result;
    }
    *out = process;
    return 1;
}

/* ProcessCommandLineInformation needs only limited rights. A command line longer
 * than the bound keeps its first units. */
static uint32_t command_line(HANDLE process, unsigned char *scratch, uint32_t scratch_bytes, uint16_t *out) {
    FARPROC address = ntdll_function("NtQueryInformationProcess");
    ob_query_process query = NULL;
    _Static_assert(sizeof(query) == sizeof(address), "function pointer ABI");
    memcpy(&query, &address, sizeof(query));
    if (query == NULL || scratch_bytes < sizeof(UNICODE_STRING)) return OB_ABSENT;
    if (query(process, 60, scratch, scratch_bytes, NULL) < 0) return OB_ABSENT;
    UNICODE_STRING text;
    memcpy(&text, scratch, sizeof(text));
    const uintptr_t first = (uintptr_t)scratch;
    const uintptr_t start = (uintptr_t)text.Buffer;
    if ((text.Length & 1) != 0) return OB_ABSENT;
    if (text.Length == 0) return 0;
    if (start < first || start - first > scratch_bytes - text.Length) return OB_ABSENT;
    const uint32_t units = text.Length / 2 < OB_TEXT_UNITS ? text.Length / 2 : OB_TEXT_UNITS;
    memcpy(out, (const void *)start, (size_t)units * 2);
    return units;
}

/* The program file and command line of one member of `job`, or without one of any
 * process. Return 1 with what could be read, each length OB_ABSENT where it could
 * not, or 0 when the process is gone or no member. */
int ob_windows_table_text(HANDLE job, uint32_t pid, uint64_t creation_time,
        unsigned char *scratch, uint32_t scratch_bytes, struct ob_table_text *text) {
    text->image_length = OB_ABSENT;
    text->command_length = OB_ABSENT;
    HANDLE process = NULL;
    const int opened = open_member(job, pid, creation_time, 0, &process);
    if (opened == 3) return 1;
    if (opened != 1) return 0;
    text->image_length = ob_windows_program_path(process, text->image, OB_TEXT_UNITS);
    text->command_length = command_line(process, scratch, scratch_bytes, text->command);
    CloseHandle(process);
    return 1;
}

/* The process that has `pid` and started at `creation_time`, for reading its
 * memory, or NULL when it ended or withholds that. */
HANDLE ob_windows_table_open(uint32_t pid, uint64_t creation_time) {
    HANDLE process = NULL;
    return open_member(NULL, pid, creation_time, PROCESS_VM_READ, &process) == 1 ? process : NULL;
}

/* Ends one member of `job`, or without one any process: 1 once Windows took the
 * termination, 0 when no such process lives, 2 when it is not a member, or 3 when
 * Windows refused. */
int ob_windows_table_end(HANDLE job, uint32_t pid, uint64_t creation_time) {
    HANDLE process = NULL;
    const int opened = open_member(job, pid, creation_time, PROCESS_TERMINATE, &process);
    if (opened != 1) return opened;
    int result = 1;
    if (!TerminateProcess(process, 1)) {
        /* A process whose end is under way refuses another. */
        result = WaitForSingleObject(process, 0) == WAIT_TIMEOUT ? 3 : 0;
    }
    CloseHandle(process);
    return result;
}

static void add_listener(struct ob_table_listener *rows, uint32_t capacity, uint32_t *count,
        DWORD pid, DWORD port, uint16_t family, const void *address, size_t address_bytes) {
    if (*count == capacity) return;
    struct ob_table_listener *row = &rows[(*count)++];
    memset(row, 0, sizeof(*row));
    row->pid = pid;
    /* The table holds the port in network byte order. */
    const unsigned char *port_bytes = (const unsigned char *)&port;
    row->port = (uint16_t)((port_bytes[0] << 8) | port_bytes[1]);
    row->family = family;
    memcpy(row->address, address, address_bytes);
}

/* Every listening TCP socket of the computer with the process that holds it, at
 * most `capacity`, IPv4 before IPv6. `scratch` holds one table at a time. Return
 * 1 with the rows, 2 when a table needs `*needed` bytes of scratch, or 0. */
int ob_windows_table_listeners(unsigned char *scratch, uint32_t scratch_bytes, uint32_t *needed,
        struct ob_table_listener *rows, uint32_t capacity, uint32_t *count) {
    *count = 0;
    *needed = 0;
    DWORD size = scratch_bytes;
    DWORD status = GetExtendedTcpTable(scratch, &size, FALSE, AF_INET, TCP_TABLE_OWNER_PID_LISTENER, 0);
    if (status == ERROR_INSUFFICIENT_BUFFER) {
        *needed = size + (1u << 14);
        return 2;
    }
    if (status != NO_ERROR) return 0;
    const MIB_TCPTABLE_OWNER_PID *four = (const void *)scratch;
    for (DWORD index = 0; index < four->dwNumEntries; ++index) {
        const MIB_TCPROW_OWNER_PID *row = &four->table[index];
        add_listener(rows, capacity, count, row->dwOwningPid, row->dwLocalPort, 4, &row->dwLocalAddr, 4);
    }
    size = scratch_bytes;
    status = GetExtendedTcpTable(scratch, &size, FALSE, AF_INET6, TCP_TABLE_OWNER_PID_LISTENER, 0);
    if (status == ERROR_INSUFFICIENT_BUFFER) {
        *needed = size + (1u << 14);
        return 2;
    }
    /* A computer without IPv6 still has its IPv4 listeners. */
    if (status != NO_ERROR) return 1;
    const MIB_TCP6TABLE_OWNER_PID *six = (const void *)scratch;
    for (DWORD index = 0; index < six->dwNumEntries; ++index) {
        const MIB_TCP6ROW_OWNER_PID *row = &six->table[index];
        add_listener(rows, capacity, count, row->dwOwningPid, row->dwLocalPort, 6, row->ucLocalAddr, 16);
    }
    return 1;
}

/* A handle of this process to the same Job, so another thread may read it while
 * the terminal that owns the first one ends. NULL when it cannot be made. */
HANDLE ob_windows_table_job(HANDLE job) {
    HANDLE copy = NULL;
    const HANDLE self = GetCurrentProcess();
    if (!DuplicateHandle(self, job, self, &copy, 0, FALSE, DUPLICATE_SAME_ACCESS)) return NULL;
    return copy;
}

uint64_t ob_windows_table_now(void) {
    FILETIME now;
    GetSystemTimeAsFileTime(&now);
    return ((uint64_t)now.dwHighDateTime << 32) | now.dwLowDateTime;
}
