// Files dropped on the home page travel with the client-side navigation into the
// new room (module state survives router.push), where the host uploads them.
let pending: File[] | null = null;

export function setPendingFiles(files: File[]) {
  pending = files.length ? files : null;
}

/** Returns the pending files once, then clears them. */
export function takePendingFiles(): File[] | null {
  const files = pending;
  pending = null;
  return files;
}
