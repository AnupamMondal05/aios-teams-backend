# AI integration — PROPOSED contracts

> **PROPOSED — NOT CONFIRMED.** These endpoint paths and JSON shapes are integration assumptions for the backend adapter only. Person 3 (Meeting Intelligence) and Person 4 (Workflow Intelligence) must confirm or revise them before `AI_MODE=live` is enabled. No ML/LLM logic is implemented here.

## Configuration

| Variable | Purpose |
| --- | --- |
| `AI_MODE` | `mock` (default) or `live`; mock works without provider credentials. |
| `AI_MEETING_API_URL` | Base URL for the proposed Meeting Intelligence HTTP API. |
| `AI_MEETING_API_KEY` | Server-side bearer credential for that API. Never returned to clients. |
| `AI_WORKFLOW_API_URL` | Base URL for the proposed Workflow Intelligence HTTP API. |
| `AI_WORKFLOW_API_KEY` | Server-side bearer credential for that API. Never returned to clients. |
| `AI_REQUEST_TIMEOUT_MS` | Per-request timeout; default 30,000, range 1,000–120,000. |
| `AI_REQUEST_RETRIES` | Additional retries; default 2, range 0–5. |

`AI_MODE=live` requires both URLs and both keys at process startup. Keep keys only in the backend environment, never in frontend configuration or response bodies.

## Proposed provider contracts

Every request is an HTTP `POST`, uses `Content-Type: application/json`, and includes:

```http
Authorization: Bearer <server-side API key>
Idempotency-Key: meeting:<meeting UUID>:<operation>:<source reference>
```

### Person 3 — Meeting Intelligence

Proposed `POST /v1/transcriptions` request:

```json
{
  "meetingId": "UUID",
  "audioUrl": "short-lived signed Supabase Storage URL",
  "mimeType": "audio/wav"
}
```

Proposed response:

```json
{
  "transcript": "Recognized meeting speech...",
  "language": "en"
}
```

Proposed `POST /v1/summaries` request:

```json
{
  "meetingId": "UUID",
  "transcript": "Meeting transcript...",
  "language": "en"
}
```

Proposed response:

```json
{
  "summary": "Concise meeting summary...",
  "keyPoints": ["Discussion point"],
  "decisions": ["Decision made"]
}
```

The backend validates these response shapes before writing versioned `Transcript` and `MeetingSummary` records. Summary key points and decisions are stored separately from transcript text in `MeetingSummary.keyPoints`.

### Person 4 — Workflow Intelligence

Proposed `POST /v1/action-items` request:

```json
{
  "meetingId": "UUID",
  "transcript": "Meeting transcript...",
  "language": "en"
}
```

Proposed response:

```json
{
  "actionItems": [
    {
      "suggestedTitle": "Share the project update",
      "description": "Prepare and share the agreed update.",
      "assigneeId": null,
      "deadline": null,
      "priority": "MEDIUM",
      "category": "follow-up"
    }
  ]
}
```

`assigneeId` must be a UUID belonging to the meeting's team or `null`; `deadline` must be an ISO-8601 datetime or `null`; priority is `LOW`, `MEDIUM`, or `HIGH`. Invalid response shapes or out-of-team assignees are rejected before action items are stored.

## Errors and retries

The adapter sends bearer keys only to the configured provider and never logs request headers, keys, or signed audio URLs. Network errors/timeouts and HTTP `408`, `425`, `429`, `500`, `502`, `503`, and `504` are retried up to `AI_REQUEST_RETRIES` times with exponential delays (250 ms, 500 ms, then capped at 4 seconds). Other non-success provider statuses fail immediately. Provider errors are mapped to the backend envelope, for example:

```json
{
  "success": false,
  "message": "AI service request failed",
  "errors": []
}
```

Invalid JSON or Zod-invalid responses map to `502`. Failed processing marks the meeting `FAILED`; subsequent calls can retry. A compare-and-set on `Meeting.processingStatus` prevents concurrent jobs. Successful outputs record their source audio path/transcript version in meeting metadata so repeated requests for the same input return existing results instead of duplicating rows.

## Local mock mode and switching to live

The default `AI_MODE=mock` supplies realistic deterministic transcription, summary, and workflow fixtures; it makes no provider network requests. Local checks:

```powershell
npm test
npm run test:integration
```

Integration tests run only when a separate disposable `TEST_DATABASE_URL` is configured and migrated. To test live providers after Person 3/4 confirm the paths and JSON contracts, configure both URLs and keys in the backend `.env`, set `AI_MODE=live`, restart the server, and exercise the authenticated meeting AI endpoints. Never place provider keys in client requests.

## Backend routes

- `POST /api/v1/meetings/:meetingId/ai/transcribe`
- `POST /api/v1/meetings/:meetingId/ai/summarize`
- `POST /api/v1/meetings/:meetingId/ai/extract-actions`
- `GET /api/v1/meetings/:meetingId/ai/status`
- `GET /api/v1/meetings/:meetingId/summary`
- `GET /api/v1/meetings/:meetingId/action-items`
- `POST /api/v1/action-items/:actionItemId/approve`
- `POST /api/v1/action-items/:actionItemId/reject`
- `POST /api/v1/action-items/:actionItemId/convert-to-task`

Meeting team members may request AI processing and read its results. Only team `ADMIN`/`MANAGER` roles may approve, reject, or convert action items. Conversion requires `APPROVED` status, validates the assignee against team membership, and atomically creates the task and records the converted task reference.

Audio lives in a **private** Supabase Storage bucket. API meeting reads and the Meeting Intelligence adapter receive short-lived signed URLs; canonical storage object URLs in PostgreSQL are not public URLs.
