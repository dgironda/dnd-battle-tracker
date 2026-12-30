// Hearing of what another tab, or dmOS through the bridge, writes to this
// browser's storage: the browser tells every page but the one that wrote it.

/** Call `hear` when `key` is written elsewhere, or all of storage is cleared. Returns what stops it. */
export function whenStored(key: string, hear: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === key || e.key === null) hear();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}
