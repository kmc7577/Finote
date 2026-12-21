// Bound Apps Script. Set SHEET_ID in Script Properties and create the difficulty tab first.
function doPost(e) {
  const reply = (ok, token) => ContentService.createTextOutput(JSON.stringify({ok, token}))
    .setMimeType(ContentService.MimeType.JSON);
  let lock;
  try {
    const body = e.postData.contents;
    if (body.length > 256) return reply(false);
    const row = JSON.parse(body);
    if (Object.keys(row).sort().join(',') !== 'code,question,reason,token' ||
        !Object.values(row).every(x => typeof x === 'string')) return reply(false);
    const {code, question, reason, token} = row;
    if (!/^\d{6}$/.test(code) || !/^(none|V[12]|[0-9]-[A-Za-z0-9-]{1,16})$/.test(question) ||
        !['','word','evidence','choice','other'].includes(reason) || (question === 'none' && reason) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(token)) return reply(false);
    lock = LockService.getScriptLock();
    lock.waitLock(5000);
    const sheet = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID')).getSheetByName('difficulty');
    const last = sheet.getLastRow();
    if (!last || last > 100000) return reply(false);
    if (!sheet.getRange(1, 1, last, 1).createTextFinder(token).matchEntireCell(true).findNext()) {
      sheet.getRange(last + 1, 1, 1, 5).setNumberFormat('@')
        .setValues([[token,new Date().toISOString(),code,question,reason]]);
      SpreadsheetApp.flush();
    }
    return reply(true, token);
  } catch (_) {
    return reply(false);
  } finally {
    if (lock && lock.hasLock()) lock.releaseLock();
  }
}
