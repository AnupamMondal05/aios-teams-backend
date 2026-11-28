import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const audioTypes = new Map([
  ['.mp3', new Set(['audio/mpeg', 'audio/mp3'])],
  ['.wav', new Set(['audio/wav', 'audio/x-wav', 'audio/wave'])],
  ['.m4a', new Set(['audio/mp4', 'audio/x-m4a'])],
  ['.webm', new Set(['audio/webm'])],
  ['.ogg', new Set(['audio/ogg', 'application/ogg'])]
]);

function getExtension(originalName) {
  return extname(originalName).toLowerCase();
}

function validateAudioSignature(buffer, extension) {
  if (extension === '.mp3') {
    return (
      buffer.length >= 3 &&
      (buffer.toString('ascii', 0, 3) === 'ID3' ||
        (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0))
    );
  }
  if (extension === '.wav') {
    return buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WAVE';
  }
  if (extension === '.m4a') {
    return buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp';
  }
  if (extension === '.webm') {
    return buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
  }
  if (extension === '.ogg') {
    return buffer.length >= 4 && buffer.toString('ascii', 0, 4) === 'OggS';
  }
  return false;
}

export function validateAudioFile(file) {
  const extension = getExtension(file.originalname);
  const allowedMimes = audioTypes.get(extension);
  const mimeType = file.mimetype.split(';', 1)[0].trim().toLowerCase();

  if (!allowedMimes || !allowedMimes.has(mimeType)) {
    throw new ApiError(422, 'Audio file extension and MIME type must match an allowed audio format');
  }

  if (!validateAudioSignature(file.buffer, extension)) {
    throw new ApiError(422, 'Audio file content does not match its declared format');
  }

  return extension;
}

function encodeObjectPath(path) {
  return path.split('/').map(encodeURIComponent).join('/');
}

function storageHeaders(extra = {}) {
  return {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    ...extra
  };
}

async function parseStorageResponse(response, operation) {
  if (response.ok) {
    if (response.status === 204) {
      return null;
    }
    try {
      return await response.json();
    } catch {
      throw new ApiError(502, `Supabase Storage ${operation} returned invalid JSON`);
    }
  }

  if (response.status === 404) {
    throw new ApiError(404, 'Audio file not found in storage');
  }
  throw new ApiError(502, `Supabase Storage ${operation} failed`);
}

export async function uploadMeetingAudio(meetingId, file) {
  const extension = validateAudioFile(file);
  const path = `meetings/${meetingId}/${randomUUID()}${extension}`;
  const storageBaseUrl = env.SUPABASE_URL.replace(/\/+$/, '');
  const url = `${storageBaseUrl}/storage/v1/object/${encodeURIComponent(env.SUPABASE_STORAGE_BUCKET)}/${encodeObjectPath(path)}`;
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: storageHeaders({
        'Content-Type': file.mimetype,
        'x-upsert': 'false'
      }),
      body: file.buffer,
      signal: AbortSignal.timeout(30000)
    });
  } catch {
    throw new ApiError(502, 'Supabase Storage upload failed');
  }

  await parseStorageResponse(response, 'upload');
  return {
    storagePath: path,
    audioUrl: `${storageBaseUrl}/storage/v1/object/${encodeURIComponent(env.SUPABASE_STORAGE_BUCKET)}/${encodeObjectPath(path)}`,
    mimeType: file.mimetype,
    size: BigInt(file.size),
    metadata: {
      extension,
      originalName: file.originalname.replace(/[\\/]/g, '_').slice(0, 255),
      uploadedAt: new Date().toISOString()
    }
  };
}

export async function createSignedAudioUrl(storagePath) {
  const storageBaseUrl = env.SUPABASE_URL.replace(/\/+$/, '');
  const url = `${storageBaseUrl}/storage/v1/object/sign/${encodeURIComponent(env.SUPABASE_STORAGE_BUCKET)}/${encodeObjectPath(storagePath)}`;
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: storageHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ expiresIn: env.AUDIO_SIGNED_URL_TTL_SECONDS }),
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw new ApiError(502, 'Supabase Storage signed URL request failed');
  }

  const result = await parseStorageResponse(response, 'signed URL request');
  const signedUrl = result?.signedURL ?? result?.signedUrl;
  if (typeof signedUrl !== 'string') {
    throw new ApiError(502, 'Supabase Storage returned an invalid signed URL');
  }

  return signedUrl.startsWith('http')
    ? signedUrl
    : `${storageBaseUrl}/storage/v1${signedUrl.startsWith('/') ? '' : '/'}${signedUrl}`;
}

export async function deleteStoredAudio(storagePath) {
  const url = `${env.SUPABASE_URL.replace(/\/+$/, '')}/storage/v1/object/${encodeURIComponent(env.SUPABASE_STORAGE_BUCKET)}`;
  let response;
  try {
    response = await fetch(url, {
      method: 'DELETE',
      headers: storageHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prefixes: [storagePath] }),
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw new ApiError(502, 'Supabase Storage delete failed');
  }

  await parseStorageResponse(response, 'delete');
}
