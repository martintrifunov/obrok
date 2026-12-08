import multer from "multer";
import path from "path";
import crypto from "crypto";
import { AppError } from "../shared/errors/AppError.js";

export const MIME_TO_EXT = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.resolve("src/uploads"));
  },
  filename: (req, file, cb) => {
    // Derive extension from the validated MIME type, never from the client filename.
    const ext = MIME_TO_EXT[file.mimetype];
    if (!ext) {
      return cb(
        new AppError("Only .jpeg, .jpg, .png, and .webp files are allowed.", 400),
        "",
      );
    }
    const uniqueSuffix =
      Date.now() + "-" + crypto.randomBytes(6).toString("hex");
    cb(null, uniqueSuffix + ext);
  },
});

const fileFilter = (req, file, cb) => {
  if (Object.hasOwn(MIME_TO_EXT, file.mimetype)) {
    cb(null, true);
  } else {
    cb(new AppError("Only .jpeg, .jpg, .png, and .webp files are allowed.", 400));
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 },
});

export default upload;
