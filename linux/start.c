/* Where a Linux x86_64 program begins: hands main to the C library. Only for linux.sh, which links
   without a Linux toolchain and so without the C library's own crt1.o. Needs glibc 2.34 or newer. */
extern int main(int, char **, char **);
extern int __libc_start_main(int (*)(int, char **, char **), int, char **, void (*)(void), void (*)(void), void (*)(void), void *);

__attribute__((used)) static void begin(long *sp, void (*at_exit)(void)) {
  __libc_start_main(main, (int)sp[0], (char **)(sp + 1), 0, 0, at_exit, sp);
  __builtin_trap();
}

__attribute__((naked)) void _start(void) {
  __asm__("xor %ebp, %ebp\n mov %rsp, %rdi\n mov %rdx, %rsi\n and $-16, %rsp\n call begin\n");
}

/* glibc keeps these two out of libc.so, in the libc_nonshared.a that a toolchain adds. */
extern int __cxa_atexit(void (*)(void *), void *, void *);
extern int __register_atfork(void (*)(void), void (*)(void), void (*)(void), void *);

int atexit(void (*f)(void)) { return __cxa_atexit((void (*)(void *))f, 0, 0); }
int pthread_atfork(void (*before)(void), void (*parent)(void), void (*child)(void)) {
  return __register_atfork(before, parent, child, 0);
}

/* Without any initialised data the last segment is zeros only, and Rosetta, which runs x86_64
   programs in Docker on a Mac, stops with "bss_size overflow". Linux itself doesn't mind. */
__attribute__((used, retain)) static volatile long for_rosetta = 1;
