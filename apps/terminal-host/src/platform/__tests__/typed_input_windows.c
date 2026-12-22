#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdio.h>

/* Writes each character its console hands it to the file argv[1] names, until Enter, so a test
 * sees exactly what a program that reads its own keys was typed; the screen is no such record,
 * since a console may draw it again. A dot on the screen tells that a character was read. */
int main(int argc, char **argv) {
    const HANDLE input = GetStdHandle(STD_INPUT_HANDLE);
    FILE *typed = argc == 2 ? fopen(argv[1], "wb") : NULL;
    if (typed == NULL || !SetConsoleMode(input, ENABLE_VIRTUAL_TERMINAL_INPUT)) return 2;
    if (fputs("ready", stdout) < 0 || fflush(stdout) != 0) return 2;
    INPUT_RECORD record;
    DWORD count = 0;
    while (ReadConsoleInputW(input, &record, 1, &count) && count == 1) {
        const KEY_EVENT_RECORD *key = &record.Event.KeyEvent;
        if (record.EventType != KEY_EVENT || !key->bKeyDown) continue;
        /* Some consoles report the Ctrl and Shift of a control character as keys of their own. */
        if (key->wVirtualKeyCode == VK_CONTROL || key->wVirtualKeyCode == VK_SHIFT) continue;
        if (key->uChar.UnicodeChar == L'\r') return fclose(typed) == 0 ? 0 : 2;
        if (key->uChar.UnicodeChar > 0x7f || fputc(key->uChar.UnicodeChar, typed) == EOF) return 2;
        if (fputs(".", stdout) < 0 || fflush(stdout) != 0) return 2;
    }
    return 2;
}
