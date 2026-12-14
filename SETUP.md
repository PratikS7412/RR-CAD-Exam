# RR Lisp Library Exam — Setup

Four files, all in this folder:
- `index.html` — the exam app (what test-takers open)
- `exam_data.js` — all 1,750 questions + the roster from `User_Set_Assignment.md`
- `logo.png` — RR Global logo shown in the header
- `Code.gs` — Google Apps Script backend that records results to a Google Sheet

No local server, no API key in the page. Works from any machine with internet access.

## 1. Deploy the backend (one-time)

1. Go to [sheets.google.com](https://sheets.google.com) and create a new blank spreadsheet. Name it e.g. "RR Lisp Exam Results".
2. In the sheet, open **Extensions → Apps Script**.
3. Delete the placeholder code in the editor and paste the full contents of `Code.gs`.
4. Click **Deploy → New deployment**.
   - Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Click **Deploy**, authorize when prompted, and copy the **Web app URL** (it ends in `/exec`).

That URL is not a secret — it can only append/update a row or read back a result for a given email, nothing else.

### Updating an existing deployment (e.g. after pulling a new `Code.gs`)

Go to **Deploy → Manage deployments → ✏️ (edit) → Version: New version → Deploy**. This keeps the same `/exec` URL, so `apiBase` in `exam_data.js` does not need to change. The first request after redeploying auto-updates the sheet's header row to match any new columns in `HEADERS` (see Notes) — no manual sheet editing needed.

## 2. Point the exam at it

Open `exam_data.js`, find:
```js
apiBase: "",
```
and paste the Web app URL between the quotes:
```js
apiBase: "https://script.google.com/macros/s/XXXXXXXXXXXX/exec",
```
Save.

## 3. Host or distribute `index.html`

Since it now needs no local server, you can:
- Upload the whole `RR_Exam_App` folder to any static host (SharePoint, a shared drive, GitHub Pages, etc.) and share the link to `index.html`, or
- Just email/share the folder and have people open `index.html` directly in a browser.

Either way, `index.html` and `exam_data.js` must stay in the same folder.

## Notes

- Each email in `User_Set_Assignment.md` gets exactly one attempt — the Apps Script backend rejects a second submission for the same email, and the exam page also remembers completed attempts locally.
- **Device lock**: a browser generates a random `sessionId` for its own email on first login and stores it in `localStorage`. Before the exam renders, the page registers that `sessionId` with the backend (`action: 'start'`). A second device or browser trying to log in with the same email is rejected (`started_elsewhere`) — only the device/browser that started the attempt can resume or submit it. This is lost if the test-taker clears site data or switches browsers mid-attempt; in that case they'll need the CAD Automation team to clear the row in the "Results" sheet so they can restart.
- Results land as rows in the "Results" sheet tab. Columns: `name, examCode, email, team, set, total, correct, wrong, unanswered, percent, pass, startedAt, submittedAt, durationSeconds, durationLabel, autoSubmitted, submitted, answersJson, sessionId, status`. `answersJson` holds the raw answer choices if you need to audit a specific attempt; `status` is `in_progress` until submission, then `submitted`.
- The header row self-heals: `Code.gs` rewrites row 1 to match its `HEADERS` array on the first request after any redeploy, so an older sheet picks up new columns (like `sessionId`/`status`) automatically. It never touches existing data rows.
- The answer key lives inside `exam_data.js` in plain text — anyone who views page source can read it. Fine for an honor-system internal exam; don't reuse this question bank for anything higher-stakes without server-side grading.
- If `apiBase` is left blank, the exam still runs and scores locally, but results only save as a downloadable `.json` file the test-taker must send you manually; the device lock is also skipped in that case since there's no server to enforce it.
