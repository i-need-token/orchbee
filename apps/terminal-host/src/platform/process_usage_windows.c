#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <psapi.h>
#include <stddef.h>
#include <stdint.h>

enum { OB_USAGE_PROCESS_LIMIT = 256 };

/* This fixed ABI is mirrored and asserted in process_usage.zig. */
struct ob_usage {
    uint64_t processor_us;
    uint64_t memory_bytes;
};
_Static_assert(offsetof(struct ob_usage, memory_bytes) == 8, "usage ABI");
_Static_assert(sizeof(struct ob_usage) == 16, "usage size");

/* FILETIME-style durations count 100 ns units. */
static uint64_t microseconds(uint64_t hundreds) {
    return hundreds / 10;
}

static uint64_t filetime_units(FILETIME time) {
    return ((uint64_t)time.dwHighDateTime << 32) | time.dwLowDateTime;
}

/* Private commit: the memory the process alone holds, as Process Explorer's
 * Private Bytes shows it. A process that refuses the read adds none. */
static uint64_t private_bytes(HANDLE process) {
    PROCESS_MEMORY_COUNTERS_EX counters;
    ZeroMemory(&counters, sizeof(counters));
    counters.cb = sizeof(counters);
    if (!GetProcessMemoryInfo(process, (PROCESS_MEMORY_COUNTERS *)&counters, sizeof(counters))) return 0;
    return (uint64_t)counters.PrivateUsage;
}

/* Job accounting counts the processor time of every process the Job ever held,
 * so it only grows. Memory counts the members listed now, at most the bound's
 * first members when more are listed; each is opened and confirmed a member, so
 * a PID recycled since the listing is never counted. Return 1 with the usage, or
 * 0 when the Job cannot be read. */
int ob_windows_job_usage(HANDLE job, struct ob_usage *usage) {
    usage->processor_us = 0;
    usage->memory_bytes = 0;
    JOBOBJECT_BASIC_ACCOUNTING_INFORMATION accounting;
    ZeroMemory(&accounting, sizeof(accounting));
    if (!QueryInformationJobObject(job, JobObjectBasicAccountingInformation,
            &accounting, sizeof(accounting), NULL)) {
        return 0;
    }
    const LONGLONG total = accounting.TotalUserTime.QuadPart + accounting.TotalKernelTime.QuadPart;
    usage->processor_us = total > 0 ? microseconds((uint64_t)total) : 0;
    struct {
        DWORD assigned;
        DWORD listed;
        ULONG_PTR ids[OB_USAGE_PROCESS_LIMIT];
    } list;
    ZeroMemory(&list, sizeof(list));
    if (!QueryInformationJobObject(job, JobObjectBasicProcessIdList, &list, sizeof(list), NULL) &&
            GetLastError() != ERROR_MORE_DATA) {
        return 1;
    }
    const DWORD listed = list.listed < OB_USAGE_PROCESS_LIMIT ? list.listed : OB_USAGE_PROCESS_LIMIT;
    for (DWORD index = 0; index < listed; ++index) {
        const ULONG_PTR pid = list.ids[index];
        if (pid == 0 || pid > UINT32_MAX) continue;
        HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ, FALSE, (DWORD)pid);
        if (process == NULL) process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, (DWORD)pid);
        if (process == NULL) continue;
        BOOL member = FALSE;
        if (IsProcessInJob(process, job, &member) && member) {
            usage->memory_bytes += private_bytes(process);
        }
        CloseHandle(process);
    }
    return 1;
}

/* The Host process itself. Return 1 with the usage, or 0. */
int ob_windows_self_usage(struct ob_usage *usage) {
    usage->processor_us = 0;
    usage->memory_bytes = 0;
    FILETIME creation, exit, kernel, user;
    if (!GetProcessTimes(GetCurrentProcess(), &creation, &exit, &kernel, &user)) return 0;
    usage->processor_us = microseconds(filetime_units(kernel) + filetime_units(user));
    usage->memory_bytes = private_bytes(GetCurrentProcess());
    return 1;
}
