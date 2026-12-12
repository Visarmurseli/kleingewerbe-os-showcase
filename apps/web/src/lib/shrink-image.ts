/** Fotos werden vor dem Hochladen auf diese Kantenlänge verkleinert: gut lesbar, aber ein Bruchteil der Größe. */
const MAX_EDGE = 2000;
const QUALITY = 0.82;
const SHRINK_FROM_BYTES = 1_000_000;

/**
 * Verkleinert große Fotos (JPEG, PNG, HEIC, WebP) im Browser. Ein Handyfoto mit 3 bis 5 MB wird so etwa 300 bis 600 KB groß.
 * Das spart Platz in der Datenbank und in jeder täglichen Sicherung. Bei Fehlern bleibt das Original.
 */
export async function shrinkImage(
  file: File,
  { maxEdge = MAX_EDGE, quality = QUALITY, fromBytes = SHRINK_FROM_BYTES, fallbackName = "Beleg" } = {},
): Promise<File> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) || file.size < fromBytes) return file;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode(); // Browser drehen das Bild dabei nach den EXIF-Angaben richtig herum
    const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff"; // transparente PNGs bekommen einen weißen statt schwarzen Hintergrund
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file;
    const base = file.name.replace(/\.(heic|heif|png|webp|jpe?g)$/i, "") || fallbackName;
    return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}
