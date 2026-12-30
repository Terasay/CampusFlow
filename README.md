# CampusFlow

[Try CampusFlow in English](https://campusflow-kz.limonorigin.workers.dev/?lang=en) · [Қазақша](https://campusflow-kz.limonorigin.workers.dev/?lang=kk) · [Русский](https://campusflow-kz.limonorigin.workers.dev/?lang=ru)

CampusFlow helps a college turn a printed timetable into a schedule students can use on their phones. Teachers can take attendance, assign work to a class, request revisions and grade the result. Students see their own grades and in-app notifications. The interface supports Kazakh, Russian and English.

## Try the scanner without signing up

On the [start page](https://campusflow-kz.limonorigin.workers.dev/?lang=en), choose **Try the scanner** and **Try a sample**. The browser reads a real [two-line timetable](examples/timetable.png). Check the two classes, select a date and download the calendar file. Open it in a calendar app that accepts `.ics` files. Times are interpreted in Kazakhstan time (UTC+5). The file is a snapshot. Later changes require a fresh export.

You can also use a JPG or PNG of one printed day, up to 8 MB. Include a start and end time on every line. The scanner runs on your device. Check the results carefully, especially for multi-column sheets, unusual fonts and unfamiliar teacher names. Photos and guest edits stay out of the school's database.

## Try the full college workflow

1. Choose **Create account**, save the recovery code privately and choose **Create institution**. Use fictional details and a group such as **CS-24**.
2. Choose **Add teacher** and enter **Dana Kim**. Save the [sample image](https://raw.githubusercontent.com/Terasay/CampusFlow/main/examples/timetable.png) to your device.
3. Select an empty day, choose **Import** and open the image. Check the teacher, times and rooms. Photo recognition runs in the browser and works best with a clear crop of one day.
4. Change the second start time to **10:10** and press **Publish**. The first class ends at **10:20**, so the server rejects the entire import. Restore **10:40** and publish both classes.
5. To try all three roles, open **Manage** and add a student to CS-24. Use **Issue code** separately for the teacher and student. In two other browser profiles, create accounts and choose **Enter invitation code**. Keep the codes private.
6. As the teacher, open **Assignments**, create an assignment for Algorithms and set a future deadline in Astana time. Submit an answer as the student. Return it for revision, resubmit, then save a grade and check the student's **Gradebook**.

## Run locally

Use Node.js 24.11 or newer in the 24.x series and npm.

```sh
npm ci
npm run build
npm start
```

Open [localhost:4178](http://127.0.0.1:4178). The local server creates an empty SQLite database in `data/`. It uses separate accounts from the hosted app. Run `npm test` for the application tests and `npm run test:cloud` for a local Workers test that restarts the service and checks the saved session and attachment.

## Implementation and credits

React, TypeScript and Vite power the interface. Tesseract.js uses Kazakh, Russian and English recognition models. ExcelJS handles spreadsheets. Express serves the API locally and on Cloudflare Workers, where a SQLite-backed Durable Object stores records and attachments. Lucide provides icons. Fontsource supplies Manrope and Noto Sans.

Terasay is the solo participant from Kazakhstan in the College / University division of Cosmo Hacks 2026. The project started during the event on December 30, 2026. The idea came from colleges that still distribute printed schedules. Terasay chose the problem, set the feature priorities and directed the project. OpenAI Codex generated substantial parts of the implementation, helped with design, translations and debugging, ran tests, deployed the app and prepared demo materials. Staff review the imported timetable and teachers decide grades.
