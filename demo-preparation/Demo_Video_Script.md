# DatePe - Profile Photo Analyzer

## Demo narration

**Target length:** about 4 minutes after editing. The live Gemini requests may take longer than the final video. If you shorten a waiting segment, add a small on-screen note such as "Live request; wait shortened in edit." Do not replace the response with mock data.

### Opening, 0:00-0:25

"Hello, I am Deepak Patel. This is DatePe, a profile photo analyzer. It gives feedback about how a photo is presented, such as lighting, framing, and background. It does not rate a person's attractiveness or demographic traits. I will show one photo first, then compare three."

### Single photo, 0:25-1:35

"I am choosing one safe test photo. Before analysis, DatePe shows me a preview and confirms that one photo is selected. I will start the analysis now."

Click **Analyze** and leave the loading state visible briefly.

"The browser sends the file to the Express API. The API checks that it is a real supported image and measures its pixel dimensions. It sends the image to Gemini, which returns structured category feedback. The API key stays on the server."

When the actual response appears:

"Here is the response from this live request. Gemini provides the five presentation ratings and written feedback. The server calculates the final score itself. An earlier live test on a different generated portrait returned 9.4 out of 10. These prepared images have not been analyzed yet, and a fresh result can vary, so I will use the score that this screen actually shows."

### Scoring and feedback, 1:35-2:05

"Face visibility counts for 25 percent. Lighting and expression count for 20 percent each. Framing is 15 percent, and background and resolution are 10 percent each. The resolution score comes from the decoded image dimensions. The app rounds the total to one decimal place and assigns a fixed suitability label."

Point to one strength, one possible improvement, and one suggestion on screen.

### Three-photo comparison, 2:05-3:35

"Now I will remove the first photo and select three photos for comparison. DatePe accepts up to three. I can review each preview before sending the request. I will start a second live analysis."

Click **Analyze**. Show the loading state. If shortening this wait, keep a visible note that the wait is shortened and the returned results are from the live request.

When the result appears:

"The app has analyzed all three photos and sorted them by the scores calculated by the server. The top photo is the strongest by this scoring rule. These scores describe photo presentation; they do not say which person is more attractive or predict dating success."

### Close, 3:35-4:15

"The app keeps uploads in memory and does not save them to its own database or disk. Images are sent to Gemini for analysis. Safety rejection is implemented, but the automated safety test used a harmless image and a mocked provider flag, so it does not prove the model can detect unsafe content."

"That is DatePe. The report and write-up include the actual test evidence and the limits of the project. Thank you for watching."

## Recording note

This file is a narration script only. The demo video has not been recorded.
