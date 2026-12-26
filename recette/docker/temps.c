/*
 * Temps simulé (LD_PRELOAD) : ajoute un décalage en secondes à l'horloge murale du processus.
 * Le décalage est un entier 64 bits dans le fichier GN_TEMPS_FICHIER, projeté en mémoire : tous les
 * conteneurs qui partagent ce fichier changent d'heure au même instant, sans redémarrer.
 * L'horloge monotone (minuteries, délais) n'est jamais touchée : un saut ne déclenche ni ne bloque rien.
 * Le moteur de Prisma est chargé avec RTLD_DEEPBIND, qui ignore LD_PRELOAD : dlopen corrige sa table d'adresses.
 * Non couvert : les attentes à échéance ABSOLUE en temps réel (pthread_cond_timedwait sur CLOCK_REALTIME,
 * sem_timedwait) ; Node, Prisma et PostgreSQL attendent en monotone ou en durée relative.
 */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <elf.h>
#include <fcntl.h>
#include <link.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/syscall.h>
#include <sys/time.h>
#include <time.h>
#include <unistd.h>

static const volatile int64_t zero = 0;
static const volatile int64_t *decalage = &zero;
static int (*vraie)(clockid_t, struct timespec *) = 0;

__attribute__((constructor)) static void ouvrir(void) {
  vraie = (int (*)(clockid_t, struct timespec *))dlsym(RTLD_NEXT, "clock_gettime");
  const char *chemin = getenv("GN_TEMPS_FICHIER");
  if (!chemin || !*chemin) return;
  int fd = open(chemin, O_RDONLY | O_CLOEXEC);
  if (fd < 0) return;
  /* Fichier plus court que 8 octets : le lire tuerait le processus (SIGBUS), on garde l'heure réelle. */
  if (lseek(fd, 0, SEEK_END) >= (off_t)sizeof(int64_t)) {
    void *p = mmap(0, sizeof(int64_t), PROT_READ, MAP_SHARED, fd, 0);
    if (p != MAP_FAILED) decalage = (const volatile int64_t *)p;
  }
  close(fd);
}

int clock_gettime(clockid_t horloge, struct timespec *t) {
  int r = vraie ? vraie(horloge, t) : (int)syscall(SYS_clock_gettime, horloge, t);
  if (r == 0 && t && (horloge == CLOCK_REALTIME || horloge == CLOCK_REALTIME_COARSE || horloge == CLOCK_TAI)) t->tv_sec += *decalage;
  return r;
}

int gettimeofday(struct timeval *restrict tv, void *restrict tz) {
  (void)tz;
  if (!tv) return 0;
  struct timespec t;
  int r = clock_gettime(CLOCK_REALTIME, &t);
  tv->tv_sec = t.tv_sec;
  tv->tv_usec = t.tv_nsec / 1000;
  return r;
}

time_t time(time_t *sortie) {
  struct timespec t;
  clock_gettime(CLOCK_REALTIME, &t);
  if (sortie) *sortie = t.tv_sec;
  return t.tv_sec;
}

int timespec_get(struct timespec *t, int base) {
  if (base != TIME_UTC) return 0;
  return clock_gettime(CLOCK_REALTIME, t) == 0 ? base : 0;
}

#if defined(__x86_64__)
#define FONCTION(type) ((type) == R_X86_64_JUMP_SLOT || (type) == R_X86_64_GLOB_DAT || (type) == R_X86_64_64)
#elif defined(__aarch64__)
#define FONCTION(type) ((type) == R_AARCH64_JUMP_SLOT || (type) == R_AARCH64_GLOB_DAT || (type) == R_AARCH64_ABS64)
#else
#error "Temps simulé : architecture non prévue (x86_64 et arm64 seulement)."
#endif

static void remplacer(const struct link_map *lib, const ElfW(Rela) *table, size_t octets, const ElfW(Sym) *symboles, const char *noms) {
  const long page = sysconf(_SC_PAGESIZE);
  for (size_t i = 0; table && i < octets / sizeof *table; i++) {
    const ElfW(Sym) *s = &symboles[ELF64_R_SYM(table[i].r_info)];
    const char *nom = noms + s->st_name;
    void *nouvelle = !strcmp(nom, "clock_gettime") ? (void *)clock_gettime : !strcmp(nom, "gettimeofday") ? (void *)gettimeofday : !strcmp(nom, "time") ? (void *)time : 0;
    if (!nouvelle || !FONCTION(ELF64_R_TYPE(table[i].r_info))) continue;
    void **case_ = (void **)(lib->l_addr + table[i].r_offset);
    /* La page peut être en lecture seule (RELRO) ; elle reste ensuite inscriptible, sans conséquence en recette. */
    if (mprotect((void *)((uintptr_t)case_ & ~(uintptr_t)(page - 1)), (size_t)page, PROT_READ | PROT_WRITE) == 0) *case_ = nouvelle;
  }
}

void *dlopen(const char *fichier, int options) {
  static void *(*vrai)(const char *, int) = 0;
  if (!vrai) vrai = (void *(*)(const char *, int))dlsym(RTLD_NEXT, "dlopen");
  void *poignee = vrai(fichier, options);
  struct link_map *lib = 0;
  if (!poignee || !(options & RTLD_DEEPBIND) || dlinfo(poignee, RTLD_DI_LINKMAP, &lib) != 0 || !lib) return poignee;
  const ElfW(Sym) *symboles = 0;
  const char *noms = 0;
  const ElfW(Rela) *appels = 0, *donnees = 0;
  size_t tailleAppels = 0, tailleDonnees = 0;
  for (const ElfW(Dyn) *d = lib->l_ld; d->d_tag != DT_NULL; d++) {
    if (d->d_tag == DT_SYMTAB) symboles = (const void *)d->d_un.d_ptr;
    else if (d->d_tag == DT_STRTAB) noms = (const void *)d->d_un.d_ptr;
    else if (d->d_tag == DT_JMPREL) appels = (const void *)d->d_un.d_ptr;
    else if (d->d_tag == DT_PLTRELSZ) tailleAppels = d->d_un.d_val;
    else if (d->d_tag == DT_RELA) donnees = (const void *)d->d_un.d_ptr;
    else if (d->d_tag == DT_RELASZ) tailleDonnees = d->d_un.d_val;
  }
  if (symboles && noms) {
    remplacer(lib, appels, tailleAppels, symboles, noms);
    remplacer(lib, donnees, tailleDonnees, symboles, noms);
  }
  return poignee;
}
