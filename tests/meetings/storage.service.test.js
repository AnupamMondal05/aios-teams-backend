import { describe, expect, it } from 'vitest';
import { validateAudioFile } from '../../src/services/storage.service.js';

function audioFile({ originalname, mimetype, signature }) {
  return {
    originalname,
    mimetype,
    size: signature.length,
    buffer: signature
  };
}

describe('audio validation', () => {
  it('accepts a WAV file when extension, MIME type, and signature agree', () => {
    const header = Buffer.alloc(12);
    header.write('RIFF', 0);
    header.write('WAVE', 8);

    expect(
      validateAudioFile(
        audioFile({ originalname: 'meeting.wav', mimetype: 'audio/wav', signature: header })
      )
    ).toBe('.wav');
  });

  it('rejects mismatched extensions and MIME types', () => {
    expect(() =>
      validateAudioFile(
        audioFile({
          originalname: 'meeting.wav',
          mimetype: 'audio/mpeg',
          signature: Buffer.from('ID3')
        })
      )
    ).toThrow(/extension and MIME type/i);
  });

  it('rejects content with an invalid file signature', () => {
    expect(() =>
      validateAudioFile(
        audioFile({
          originalname: 'meeting.ogg',
          mimetype: 'audio/ogg',
          signature: Buffer.from('NOPE')
        })
      )
    ).toThrow(/content does not match/i);
  });
});
