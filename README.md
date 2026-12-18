# DatePe Profile Photo Analyzer

A responsive React/Vite application for thoughtful dating profile photo feedback. The Gemini Vision model evaluates the photographic presentation; the Express API independently calculates the final weighted score in JavaScript. Uploaded image bytes are held in Multer memory for the request and are never written to disk or included in a report.

## Requirements

- Node.js 20.19+ or 22.12+
- A Gemini API key from Google AI Studio for live photo analysis

## Setup

```bash
npm install
npm --prefix server install
npm --prefix client install
```

Copy `.env.example` to `server/.env`, then add your key:

```env
GEMINI_API_KEY=your_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_TIMEOUT_MS=25000
PORT=3001
CLIENT_ORIGIN=http://localhost:5173
MAX_FILE_SIZE_MB=8
MAX_TOTAL_SIZE_MB=12
```

Start the API and frontend together from the repository root:

```bash
npm run dev
```

Open <http://localhost:5173>. The API health indicator reports whether the server has a Gemini key. Without a key, the app shows setup guidance and the API returns a clear configuration error; it never substitutes sample or generated mock analysis.

## Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Run Express and Vite together |
| `npm test` | Run backend scoring and image validation tests |
| `npm run build` | Create the production frontend in `client/dist` |
| `npm start` | Serve the production frontend and API from Express (after build) |

## How the score works

Gemini returns structured JSON ratings for face visibility, lighting, expression, framing, and background, along with written feedback and clarity/resolution observations. The server validates the ratings, calculates resolution from the decoded image dimensions, then applies the fixed weights below. Gemini never chooses the final score, verdict, or ranking. Image clarity is shown as informational feedback and is not weighted separately.

| Category | Weight |
| --- | ---: |
| Face visibility | 25% |
| Lighting | 20% |
| Expression | 20% |
| Framing | 15% |
| Background | 10% |
| Resolution | 10% |

## Gemini request behavior

The API sends one structured Gemini 3.5 Flash-Lite request for the selected one to three photos. Sharp creates JPEG analysis copies at quality 76 with a maximum edge of 896 pixels; the score still uses the original decoded dimensions. Thinking is set to `minimal`. Requests are paced to stay below five per minute per model, with at most one retry for a temporary rate limit or transient server error. The SDK itself does not retry, and the performance benchmark disables the application retry too. A 30-second server deadline covers upload through scoring; the provider call is capped at 25 seconds and the browser has a 31-second network watchdog. Daily-quota errors are not retried. Timings are returned in `Server-Timing` and logged by stage.

One live benchmark run on December 18, 2026, using the bundled sample photos, completed one-photo analysis in 3.31 seconds and three-photo analysis in 12.74 seconds. Each used one Gemini request, had zero retries, and passed output-quality checks. Gemini request time was 3.09 seconds and 3.76 seconds respectively; the three-photo request also spent 8.74 seconds in the free-tier rate limiter because it immediately followed the single-photo request. This is one measurement, not a guarantee across networks or future provider load.

The weighted average is rounded to one decimal point on a 10-point scale. Verdict bands are 8.5+ (Excellent), 7+ (Strong), 5+ (Promising), and below 5 (Consider a new photo). Comparisons are sorted by this calculated score, with original order breaking ties.

## Upload safety and privacy

- Upload one to three JPEG, PNG, or WebP images, up to 8 MB each and 12 MB total by default.
- The API checks the declared MIME type, file signature, supported format, pixel limit, and full image decoding before analysis.
- Multer uses memory storage only. No database, upload folder, or server-side photo archive is used.
- The backend sends the images to Gemini for analysis with `store: false`; the service provider still processes the request. Configure `GEMINI_API_KEY` only on the server.
- The safety review rejects images Gemini flags for explicit sexual content, a possible minor, graphic violence/hate, or uncertainty.
- The prompt limits feedback to photographic presentation. It must not assess attractiveness or infer demographic traits. This is a general-purpose project, not a professional moderation or dating-safety system.
- Reports contain analysis and dimensions, not the uploaded image bytes or original filenames.

## Project layout

```text
client/                 React/Vite UI and Tailwind CSS
server/src/              Express API, Gemini service, validation, scoring
server/test/             Node test-runner unit tests
docs/                    Verification record and project documentation
submission/              Final sample report, write-up, demo script, interview prep
.env.example             Backend configuration template
```

## Verification status

See [`docs/verification.md`](docs/verification.md) for the recorded checks. The latest run passed all 20 tests and the production build. A live Gemini request returned actual single-photo and three-photo analyses on generated test images. The browser drop zone was tested with browser drag events and a generated PNG; the moderation rejection branch was tested with a harmless fixture and a mocked provider response. [`docs/sample-report.json`](docs/sample-report.json) records actual model output and server-calculated scores; it is not a review of a real user's photo. The complete assignment package is in [`submission/`](submission/README.md).
