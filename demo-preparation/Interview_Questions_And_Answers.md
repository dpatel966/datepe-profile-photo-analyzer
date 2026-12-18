# Interview questions and answers

### 1. What does the application do?

DatePe gives feedback on dating profile photo presentation. The React interface accepts one to three images, previews them, shows loading and error states, and displays analysis and ranking results. It does not evaluate a person's attractiveness or demographic traits.

### 2. How is the project split between frontend and backend?

The frontend lives in `client/` and uses React, Vite, Tailwind CSS, and Lucide React. The Express API in `server/` validates uploads, measures image dimensions, calls Gemini, calculates scores, ranks photos, and formats errors. The root `npm run dev` command starts both development servers.

### 3. What does Gemini return?

`server/src/geminiAnalyzer.js` asks Gemini for JSON that follows a response schema. It includes five category ratings, observations, written feedback, and a safety flag for each photo. The schema and prompt state that the model must focus on photographic presentation and must not score attractiveness or infer demographic traits.

### 4. Why does the backend calculate the final score?

Keeping score math in `server/src/scoring.js` makes it deterministic and testable. Gemini provides category ratings, but it cannot choose the final total, verdict, or ranking. The backend validates each rating and applies the fixed formula.

### 5. What are the formula and weights?

The score is `face x 0.25 + lighting x 0.20 + expression x 0.20 + framing x 0.15 + background x 0.10 + resolution x 0.10`, rounded to one decimal point. Resolution is determined from decoded pixels, not from a Gemini score. Unit tests verify the weights, the live sample's 9.4 calculation, and the verdict boundaries.

### 6. How are verdicts selected?

`suitabilityVerdict` uses fixed bands: 8.5 or above is Excellent, 7 or above is Strong, 5 or above is Promising, and below 5 is Consider a new photo. Tests cover the boundary values and the score immediately below each boundary.

### 7. How are uploads checked?

Multer keeps files in memory and limits the upload to three files and eight megabytes per image. The API allowlists JPEG, PNG, and WebP, checks that the detected signature matches the declared type, and fully decodes images with `sharp`. It also checks the combined request size.

### 8. How does the moderation path work?

Gemini's structured response includes `safeToAnalyze`. The route rejects the request with HTTP 422 and does not return scores or rankings if any photo is false or uncertain. A test injects a mocked unsafe/uncertain response while uploading a harmless synthetic color image. This proves the route's rejection behavior; it does not test or prove Gemini's unsafe-content detection accuracy.

### 9. How do multiple photos get ranked?

`server/src/ranking.js` sorts photos by the backend-calculated score from highest to lowest. It preserves original upload order when scores tie. The live test submitted three quality variants and returned three scored, ranked results.

### 10. Are photos stored or is the API key exposed?

Uploaded bytes are processed in memory and are not persisted by the app. They are sent to Gemini for the requested analysis; this project does not make claims about provider-side data handling beyond the API configuration. The Gemini key is read by the server from `server/.env`; it is not sent to the browser or included in reports.

### 11. What testing was completed?

Twenty Node tests pass. They cover scoring, verdicts, ranking, image validation, missing-key and provider errors, and the mocked moderation rejection. A browser drag-and-drop check used the real page in Chromium with a browser `DataTransfer` containing an in-browser generated PNG. The production build also passes. A real Gemini request analyzed a generated fictional adult portrait and another live request compared three variants. These real outputs are labeled in the sample report.

### 12. What are the main limitations?

Gemini's written ratings can vary between requests. Photo-quality criteria and weights are subjective, and the thresholds are not scientifically validated against dating outcomes. A prompt cannot guarantee a model will never produce biased feedback. The automated moderation test verifies the API gate only, and the browser drop test simulates the browser event rather than a physical operating-system drag.
