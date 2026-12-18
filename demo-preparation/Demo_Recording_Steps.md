# Demo recording steps

These steps are for a 3-5 minute screen recording of the working app. The video has not been recorded.

## Before recording

1. Open PowerShell in the project folder: `C:\Users\dpate\OneDrive\Desktop\datepe`.
2. Start both servers with `npm run dev` and leave the terminal running.
3. Open `http://localhost:5173` in Edge or Chrome. The API is on port 3001; its health endpoint is `http://localhost:3001/api/health`.
4. Confirm the page says the analysis service is ready. Do not open `server/.env` or show any credentials on screen.
5. Use the three prepared fictional AI-generated adult portraits in `demo-preparation/sample-photos/`. They are PNG files, fully decoded and checked against the app limits:

   | File | Dimensions | File size | Suggested use |
   | --- | ---: | ---: | --- |
   | `01-outdoor-portrait.png` | 1122 x 1402 | 2,698,546 bytes | Single-photo analysis |
   | `02-cafe-portrait.png` | 1122 x 1402 | 2,434,460 bytes | Comparison photo 2 |
   | `03-park-portrait.png` | 1122 x 1402 | 2,593,738 bytes | Comparison photo 3 |

   The three total 7,726,744 bytes (about 7.37 MiB), under the 12 MB combined limit. They are fictional generated images, not photos of real people. They have not been analyzed in this recording session, so do not promise a particular result.
6. If using the exact previously tested comparison variants, identify them accurately as the original, medium, and reduced/darkened variants of one generated portrait. Scores from new requests may differ from the saved report.
7. Close unrelated browser tabs and hide notifications. Keep the app and project title visible.

## Record the single-photo analysis

1. Start at the top of the DatePe page and introduce the project in one sentence: it reviews photo presentation, not attractiveness or demographic traits.
2. Drag the single test image onto the upload area, or choose it with the file picker.
3. Pause on the preview. Point out the `1 / 3 photos` counter and supported file types.
4. Click **Analyze my photo**. Keep the loading indicator visible long enough to show that analysis is in progress.
5. Wait for the live Gemini request to finish. Do not substitute values from the sample report. If the request is slow, stop the capture after showing the loading state, wait for the response, and join the clips in editing. Add a clear caption such as **"Live request; waiting time shortened in edit."**
6. Point out the score, verdict, category breakdown, strengths, weaknesses, and one suggestion. If the score differs from 9.4, use the value on screen and explain that the saved 9.4 report came from a separate live request.
7. Briefly show the report download button. If you download the JSON, keep the Downloads window limited to this report.

## Record the three-photo comparison

1. Remove the single photo using its remove control.
2. Add three supported image files. Pause to show all three previews and the `3 / 3 photos` count.
3. Click **Analyze these photos** and show the loading state.
4. Wait for the actual Gemini request. If you shorten the wait in editing, label the cut as a shortened wait; keep the real returned result.
5. Show the ranking from first to third, then open or point to one category observation for a photo. Explain that ranking is based on the server-calculated weighted scores. Tied scores keep their original upload order.
6. If you also show the saved sample comparison, say that it is the output of a separate earlier live request. Its recorded scores were 9.6, 9.0, and 7.2 for the three quality variants.

## End the recording

1. Explain in one sentence that the app processes files in memory and sends the images to Gemini for analysis.
2. State the test limitation accurately: the moderation route was tested with a safe color image and a mocked provider flag; unsafe-content detection itself was not tested.
3. Stop the recording. Do not state that a video is finished until you have recorded and reviewed it.
4. Check the final recording for visible keys, personal photos, file paths, or unrelated windows before sharing it.

## Editing target

Aim for about 4 minutes. If live requests make the unedited capture longer, remove idle waiting sections while retaining the real request and its response. Disclose shortened waiting time on screen. Do not speed up or edit the displayed score, verdict, ranking, or category results.
