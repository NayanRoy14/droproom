/** Reads files (and folders, recursively) from a drop event, keeping relative paths in the name. */
export async function filesFromDataTransfer(dt: DataTransfer): Promise<File[]> {
  const out: File[] = [];
  const entries = Array.from(dt.items || [])
    .map(i => (i as any).webkitGetAsEntry?.())
    .filter(Boolean);

  async function walk(entry: any, path = ''): Promise<void> {
    if (entry.isFile) {
      await new Promise<void>(resolve => {
        entry.file(
          (file: File) => {
            out.push(path ? new File([file], `${path}/${file.name}`, { type: file.type, lastModified: file.lastModified }) : file);
            resolve();
          },
          () => resolve(),
        );
      });
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      const children: any[] = await new Promise(resolve => {
        const all: any[] = [];
        const read = () => reader.readEntries((batch: any[]) => {
          if (!batch.length) resolve(all);
          else { all.push(...batch); read(); }
        }, () => resolve(all));
        read();
      });
      const next = path ? `${path}/${entry.name}` : entry.name;
      for (const child of children) await walk(child, next);
    }
  }

  if (entries.length) {
    for (const entry of entries) await walk(entry);
  } else if (dt.files?.length) {
    out.push(...Array.from(dt.files));
  }
  return out;
}
