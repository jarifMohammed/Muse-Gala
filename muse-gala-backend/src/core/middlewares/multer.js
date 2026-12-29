import { resolve, extname, basename } from "path";
import { existsSync, mkdirSync } from "fs";
import crypto from "crypto";
import multer from "multer";
import { fileURLToPath } from "url";
import path from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const uploadDir = resolve(__dirname, "../../../uploads");
const imageDir = resolve(uploadDir, "images");
const fileDir = resolve(uploadDir, "files");

if (!existsSync(uploadDir)) mkdirSync(uploadDir, { recursive: true });
if (!existsSync(imageDir)) mkdirSync(imageDir, { recursive: true });
if (!existsSync(fileDir)) mkdirSync(fileDir, { recursive: true });

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "video/mp4",
  "video/quicktime",
]);

const SAFE_EXT_RE = /^\.[a-z0-9]{1,8}$/i;

/**
 * Builds a collision-resistant filename without trusting client path segments.
 */
export const buildSafeFilename = (fieldname, originalname) => {
  const safeField = String(fieldname || "file").replace(/[^a-zA-Z0-9_-]/g, "");
  const rawExt = extname(basename(String(originalname || "")));
  const ext = SAFE_EXT_RE.test(rawExt) ? rawExt.toLowerCase() : "";
  return `${safeField}-${crypto.randomUUID()}${ext}`;
};

export const isAllowedMimeType = (mimetype) => ALLOWED_MIME_TYPES.has(mimetype);

const storage = multer.diskStorage({
  destination: function (_req, file, cb) {
    if (file.mimetype.startsWith("image/")) {
      cb(null, imageDir);
    } else {
      cb(null, fileDir);
    }
  },
  filename: function (_req, file, cb) {
    cb(null, buildSafeFilename(file.fieldname, file.originalname));
  },
});

const fileFilter = (_req, file, cb) => {
  if (!isAllowedMimeType(file.mimetype)) {
    cb(new Error(`Unsupported file type: ${file.mimetype}`));
    return;
  }
  cb(null, true);
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
});

const multerUpload = (fields) => upload.fields(fields);

export { upload, multerUpload };
