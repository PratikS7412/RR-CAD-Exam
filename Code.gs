/* RR Lisp Library Exam — Google Apps Script backend
   Deploy this bound to a Google Sheet (see SETUP.md). No API key is
   ever exposed to the exam page — the deployed Web App URL is the
   only thing the client talks to, and it only ever appends/reads rows.

   Device lock: each email's attempt is pinned to the sessionId (a random
   id the exam page generates once per device/browser and stores in
   localStorage) that first registered a 'start'. A second device/browser
   trying to start or submit under the same email is rejected with
   'started_elsewhere' unless it carries the matching sessionId, so an
   in-progress attempt cannot be opened or finished from anywhere else.
*/

var SHEET_NAME = 'Results';
var HEADERS = [
  'name','examCode','email','team','set','total','correct','wrong','unanswered',
  'percent','pass','startedAt','submittedAt','durationSeconds','durationLabel',
  'autoSubmitted','submitted','answersJson','sessionId','status'
];

function getSheet_(){
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet){
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
  } else {
    migrateHeaders_(sheet);
  }
  return sheet;
}

// Keeps row 1 in sync with HEADERS so an older sheet (e.g. one predating
// the sessionId/status columns) gets them labeled on the next request,
// without touching any existing data rows or column positions.
function migrateHeaders_(sheet){
  var lastCol = Math.max(sheet.getLastColumn(), HEADERS.length);
  var current = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var needsUpdate = false;
  for (var i = 0; i < HEADERS.length; i++){
    if (current[i] !== HEADERS[i]){ needsUpdate = true; break; }
  }
  if (needsUpdate){
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
  }
}

function respond_(obj){
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Returns {rowIndex (1-based incl. header), obj} or null.
function findRowByEmail_(sheet, email){
  var data = sheet.getDataRange().getValues();
  var emailCol = HEADERS.indexOf('email');
  for (var i = 1; i < data.length; i++){
    if (String(data[i][emailCol]).toLowerCase().trim() === email){
      var obj = {};
      HEADERS.forEach(function(h, idx){ obj[h] = data[i][idx]; });
      return { rowIndex: i + 1, obj: obj };
    }
  }
  return null;
}

// GET ?email=... -> existing result/attempt for duplicate-attempt check, or {found:false}
function doGet(e){
  var email = String((e.parameter && e.parameter.email) || '').toLowerCase().trim();
  if (!email) return respond_({ error: 'missing_email' });
  var sheet = getSheet_();
  var found = findRowByEmail_(sheet, email);
  if (found) return respond_(found.obj);
  return respond_({ found: false });
}

// POST body: JSON payload, sent as text/plain to avoid CORS preflight.
// payload.action: 'start' (register/confirm a device lock before the exam
// renders) or 'submit' (default, finalize a result — backward compatible
// with payloads that omit action).
function doPost(e){
  var payload;
  try{
    payload = JSON.parse(e.postData.contents);
  }catch(err){
    return respond_({ error: 'invalid_payload' });
  }
  if (!payload || !payload.email){
    return respond_({ error: 'invalid_payload' });
  }
  payload.email = String(payload.email).toLowerCase().trim();
  var action = payload.action || 'submit';
  var sheet = getSheet_();
  var existing = findRowByEmail_(sheet, payload.email);

  if (action === 'start'){
    if (!payload.sessionId) return respond_({ error: 'invalid_payload' });

    if (!existing){
      var row = HEADERS.map(function(h){
        if (h === 'status') return 'in_progress';
        if (h === 'submitted') return false;
        if (h === 'answersJson') return '';
        return payload[h] !== undefined ? payload[h] : '';
      });
      sheet.appendRow(row);
      return respond_({ ok: true, status: 'started' });
    }

    if (existing.obj.status === 'submitted' || existing.obj.submitted === true){
      return respond_({ error: 'already_submitted' });
    }
    if (String(existing.obj.sessionId) === String(payload.sessionId)){
      return respond_({ ok: true, status: 'resumed' });
    }
    return respond_({ error: 'started_elsewhere' });
  }

  // action === 'submit'
  if (!existing){
    // No start record on file (e.g. legacy client) — finalize fresh.
    var newRow = HEADERS.map(function(h){
      if (h === 'answersJson') return JSON.stringify(payload.answers || []);
      if (h === 'status') return 'submitted';
      return payload[h] !== undefined ? payload[h] : '';
    });
    sheet.appendRow(newRow);
    return respond_({ ok: true });
  }

  if (existing.obj.status === 'submitted' || existing.obj.submitted === true){
    return respond_({ error: 'already_submitted' });
  }
  if (payload.sessionId && existing.obj.sessionId &&
      String(existing.obj.sessionId) !== String(payload.sessionId)){
    return respond_({ error: 'started_elsewhere' });
  }

  var updatedRow = HEADERS.map(function(h){
    if (h === 'answersJson') return JSON.stringify(payload.answers || []);
    if (h === 'status') return 'submitted';
    if (h === 'sessionId') return payload.sessionId || existing.obj.sessionId || '';
    return payload[h] !== undefined ? payload[h] : '';
  });
  sheet.getRange(existing.rowIndex, 1, 1, HEADERS.length).setValues([updatedRow]);
  return respond_({ ok: true });
}
