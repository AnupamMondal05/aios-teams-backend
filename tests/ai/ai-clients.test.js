import { describe, expect, it } from 'vitest';
import { summarizeTranscript, transcribeAudio } from '../../src/integrations/ai-meeting.client.js';
import { extractActionItems } from '../../src/integrations/ai-workflow.client.js';

describe('mock AI adapters', () => {
  it('returns a schema-valid transcription and summary without live credentials', async () => {
    const transcription = await transcribeAudio(
      { meetingId: 'meeting-id', audioUrl: 'https://storage.example/signed', mimeType: 'audio/wav' },
      'meeting:meeting-id:transcribe:audio'
    );
    const summary = await summarizeTranscript(
      { meetingId: 'meeting-id', transcript: transcription.transcript, language: 'en' },
      'meeting:meeting-id:summarize:1'
    );

    expect(transcription).toMatchObject({ language: 'en' });
    expect(transcription.transcript).toContain('Mock transcription');
    expect(summary.keyPoints.length).toBeGreaterThan(0);
    expect(summary.decisions.length).toBeGreaterThan(0);
  });

  it('returns schema-valid workflow action items', async () => {
    const result = await extractActionItems(
      { meetingId: 'meeting-id', transcript: 'We will follow up.' },
      'meeting:meeting-id:actions:1'
    );

    expect(result.actionItems.length).toBeGreaterThan(0);
    expect(result.actionItems[0]).toMatchObject({
      suggestedTitle: expect.any(String),
      assigneeId: null,
      priority: 'MEDIUM'
    });
  });
});
