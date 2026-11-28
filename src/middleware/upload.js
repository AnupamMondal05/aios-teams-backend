import multer from 'multer';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.AUDIO_MAX_SIZE_MB * 1024 * 1024,
    files: 1
  }
});

export function uploadAudio(req, res, next) {
  audioUpload.single('audio')(req, res, (error) => {
    if (error) {
      if (error instanceof multer.MulterError) {
        next(error);
        return;
      }
      next(new ApiError(400, 'Invalid audio upload'));
      return;
    }

    if (!req.file) {
      next(new ApiError(422, 'Audio file is required in the "audio" field'));
      return;
    }

    next();
  });
}
