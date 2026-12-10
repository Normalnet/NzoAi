export interface ValidatedFileInfo {
  mime: string;
  extension: string;
}

/**
 * Validates image file magic bytes to prevent disguised SVG/HTML/script XSS uploads.
 * Permitted formats: PNG, JPEG, GIF, WEBP.
 */
export function validateImageBuffer(buffer: Buffer, originalName = ""): ValidatedFileInfo {
  if (!buffer || buffer.length < 12) {
    throw Object.assign(new Error("Uploaded image file is empty or corrupted"), { statusCode: 400 });
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: "image/png", extension: "png" };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: "image/jpeg", extension: "jpg" };
  }

  // GIF: GIF87a or GIF89a
  const header6 = buffer.subarray(0, 6).toString("ascii");
  if (header6 === "GIF87a" || header6 === "GIF89a") {
    return { mime: "image/gif", extension: "gif" };
  }

  // WEBP: RIFF....WEBP
  const riff = buffer.subarray(0, 4).toString("ascii");
  const webp = buffer.subarray(8, 12).toString("ascii");
  if (riff === "RIFF" && webp === "WEBP") {
    return { mime: "image/webp", extension: "webp" };
  }

  const lowerName = originalName.toLowerCase();
  if (lowerName.endsWith(".svg") || buffer.subarray(0, 256).toString("utf8").toLowerCase().includes("<svg")) {
    throw Object.assign(
      new Error("SVG uploads are not permitted for security reasons. Please upload PNG, JPG, WEBP, or GIF."),
      { statusCode: 400 }
    );
  }

  throw Object.assign(
    new Error("Unsupported or invalid image format. Allowed formats: PNG, JPEG, WEBP, GIF."),
    { statusCode: 400 }
  );
}

const ALLOWED_TEXT_EXTENSIONS = new Set(["txt", "md", "markdown", "csv", "json"]);

/**
 * Validates uploaded knowledge-base documents (PDF, DOCX, TXT, MD, CSV, JSON) by magic bytes & content.
 */
export function validateDocumentBuffer(buffer: Buffer, fileName: string, declaredMime = ""): ValidatedFileInfo {
  if (!buffer || buffer.length === 0) {
    throw Object.assign(new Error("Uploaded document is empty"), { statusCode: 400 });
  }

  // Block Windows PE ('MZ') and Linux ELF ('\x7fELF') executables immediately
  if (
    (buffer.length >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) ||
    (buffer.length >= 4 && buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46)
  ) {
    throw Object.assign(new Error("Executable files are not permitted"), { statusCode: 400 });
  }

  // PDF: %PDF-
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return { mime: "application/pdf", extension: "pdf" };
  }

  const ext = (fileName.split(".").pop() || "").toLowerCase();

  // DOCX (ZIP container PK\x03\x04)
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04 &&
    (ext === "docx" || declaredMime.includes("officedocument.wordprocessingml"))
  ) {
    return {
      mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      extension: "docx",
    };
  }

  if (ALLOWED_TEXT_EXTENSIONS.has(ext) || declaredMime.startsWith("text/") || declaredMime === "application/json") {
    const resolvedExt = ALLOWED_TEXT_EXTENSIONS.has(ext) ? ext : "txt";
    const resolvedMime =
      resolvedExt === "csv"
        ? "text/csv"
        : resolvedExt === "json"
        ? "application/json"
        : resolvedExt === "md" || resolvedExt === "markdown"
        ? "text/markdown"
        : "text/plain";
    return { mime: resolvedMime, extension: resolvedExt };
  }

  throw Object.assign(
    new Error("Unsupported document format. Allowed formats: PDF, DOCX, TXT, MD, CSV, JSON."),
    { statusCode: 400 }
  );
}
