/**
 * TaskChute PWA ⇄ Notion「Tasklist」データベースの中継（Google Apps Script のウェブアプリ）。
 *
 * Notion API はブラウザから直接呼べず（CORS 非対応）、統合のトークンを公開中のアプリに
 * 置くこともできないため、このスクリプトが間に入る。
 *
 * 本人確認：アプリは Google のアクセストークンを本文に入れて送る。ここで Google の
 * tokeninfo に問い合わせ、メールアドレスが ALLOWED_EMAILS に入っているときだけ応じる。
 *
 * スクリプトのプロパティ（プロジェクトの設定 → スクリプト プロパティ）：
 *   NOTION_TOKEN        必須。Notion の内部インテグレーションのシークレット
 *   NOTION_DATABASE_ID  必須。Tasklist データベースの ID
 *   ALLOWED_EMAILS      必須。アプリにログインする Google アカウント（カンマ区切りで複数可）
 *   GOOGLE_CLIENT_ID    任意。入れると、そのアプリが発行したトークンだけを受け付ける
 *
 * 要求（POST、本文は JSON 文字列。Content-Type は text/plain にして事前確認を避ける）：
 *   { token, op: 'list',  from: ISO, to: ISO }
 *   { token, op: 'update', id, title?, start?, end?, status?, someday? }   start/end は時刻つき ISO
 *   { token, op: 'trash', id }
 * 応答：{ ok: true, result } または { ok: false, code, error }
 */

var NOTION_VERSION = '2025-09-03';
var PROP_TITLE = '名前';
var PROP_DATE = '日時';
var PROP_STATUS = 'ステータス';
var PROP_SOMEDAY = 'いつかやる';
var STATUSES = ['未着手', '実行中', '完了', '中止'];
var MAX_PAGES = 10;

function doGet() {
  return json_({ ok: true, result: { service: 'taskchute-notion-relay' } });
}

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    verifyCaller_(req.token);
    var result;
    switch (req.op) {
      case 'list':
        result = list_(req.from, req.to);
        break;
      case 'update':
        result = update_(req);
        break;
      case 'trash':
        result = trash_(req.id);
        break;
      default:
        throw relayError_('bad_request', 'unknown op');
    }
    return json_({ ok: true, result: result });
  } catch (err) {
    return json_({ ok: false, code: err.code || 'error', error: String(err.message || err) });
  }
}

/* ---------- 本人確認 ---------- */

function verifyCaller_(token) {
  if (!token || typeof token !== 'string') throw relayError_('unauthenticated', 'no token');
  var cache = CacheService.getScriptCache();
  var key =
    'tok:' +
    Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token),
    );
  if (cache.get(key) === 'ok') return;

  var res = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(token),
    { muteHttpExceptions: true },
  );
  if (res.getResponseCode() !== 200) throw relayError_('unauthenticated', 'invalid token');
  var info = JSON.parse(res.getContentText());
  var props = PropertiesService.getScriptProperties();
  var clientId = props.getProperty('GOOGLE_CLIENT_ID');
  if (clientId && info.aud !== clientId && info.azp !== clientId) {
    throw relayError_('forbidden', 'token from another app');
  }
  var allowed = (props.getProperty('ALLOWED_EMAILS') || '')
    .split(',')
    .map(function (s) {
      return s.trim().toLowerCase();
    })
    .filter(String);
  var email = String(info.email || '').toLowerCase();
  if (!email || String(info.email_verified) !== 'true' || allowed.indexOf(email) < 0) {
    throw relayError_('forbidden', 'account not allowed');
  }
  var ttl = Math.min(Number(info.expires_in) || 0, 600);
  if (ttl > 30) cache.put(key, 'ok', ttl);
}

/* ---------- 操作 ---------- */

function list_(from, to) {
  if (!from || !to) throw relayError_('bad_request', 'from/to required');
  var dsId = dataSourceId_();
  var items = [];
  var cursor = null;
  for (var i = 0; i < MAX_PAGES; i++) {
    var body = {
      page_size: 100,
      filter: {
        and: [
          { property: PROP_DATE, date: { on_or_after: from } },
          { property: PROP_DATE, date: { before: to } },
        ],
      },
    };
    if (cursor) body.start_cursor = cursor;
    var data = notion_('post', '/data_sources/' + dsId + '/query', body);
    data.results.forEach(function (page) {
      var item = toItem_(page);
      if (item) items.push(item);
    });
    if (!data.has_more) break;
    cursor = data.next_cursor;
  }
  return items;
}

function update_(req) {
  assertInDatabase_(req.id);
  var properties = {};
  if (typeof req.title === 'string') {
    properties[PROP_TITLE] = { title: [{ type: 'text', text: { content: req.title } }] };
  }
  if (req.start) {
    properties[PROP_DATE] = { date: { start: req.start, end: req.end || null } };
  }
  if (req.status !== undefined) {
    if (STATUSES.indexOf(req.status) < 0) throw relayError_('bad_request', 'unknown status');
    properties[PROP_STATUS] = { status: { name: req.status } };
  }
  if (typeof req.someday === 'boolean') {
    properties[PROP_SOMEDAY] = { checkbox: req.someday };
  }
  if (Object.keys(properties).length === 0) throw relayError_('bad_request', 'nothing to update');
  return toItem_(notion_('patch', '/pages/' + req.id, { properties: properties }));
}

function trash_(id) {
  assertInDatabase_(id);
  notion_('patch', '/pages/' + id, { in_trash: true });
  return null;
}

/** 他のページを書き換えられないよう、Tasklist の行であることを確かめる。 */
function assertInDatabase_(id) {
  if (!id || !/^[0-9a-f-]{32,36}$/i.test(id)) throw relayError_('bad_request', 'bad id');
  var page = notion_('get', '/pages/' + id);
  if (page.in_trash || page.archived) throw relayError_('not_found', 'page is in trash');
  var parent = page.parent || {};
  var dbId = normalizeId_(
    PropertiesService.getScriptProperties().getProperty('NOTION_DATABASE_ID'),
  );
  var ok =
    normalizeId_(parent.database_id) === dbId ||
    normalizeId_(parent.data_source_id) === normalizeId_(dataSourceId_());
  if (!ok) throw relayError_('forbidden', 'not a Tasklist page');
}

/* ---------- Notion ---------- */

function dataSourceId_() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('dataSourceId');
  if (cached) return cached;
  var dbId = PropertiesService.getScriptProperties().getProperty('NOTION_DATABASE_ID');
  if (!dbId) throw relayError_('config', 'NOTION_DATABASE_ID is not set');
  var db = notion_('get', '/databases/' + dbId);
  var id = db.data_sources && db.data_sources[0] && db.data_sources[0].id;
  if (!id) throw relayError_('config', 'database has no data source');
  cache.put('dataSourceId', id, 21600);
  return id;
}

function notion_(method, path, body) {
  var token = PropertiesService.getScriptProperties().getProperty('NOTION_TOKEN');
  if (!token) throw relayError_('config', 'NOTION_TOKEN is not set');
  var options = {
    method: method,
    muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + token, 'Notion-Version': NOTION_VERSION },
  };
  if (body) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(body);
  }
  for (var attempt = 0; ; attempt++) {
    var res = UrlFetchApp.fetch('https://api.notion.com/v1' + path, options);
    var code = res.getResponseCode();
    if (code === 429 && attempt < 2) {
      Utilities.sleep(1000 * (attempt + 1));
      continue;
    }
    var data = JSON.parse(res.getContentText() || '{}');
    if (code >= 200 && code < 300) return data;
    if (code === 404) throw relayError_('not_found', data.message || 'not found');
    throw relayError_('notion_error', 'Notion ' + code + ': ' + (data.message || ''));
  }
}

function toItem_(page) {
  var props = page.properties || {};
  var date = props[PROP_DATE] && props[PROP_DATE].date;
  if (!date || !date.start) return null;
  var title = ((props[PROP_TITLE] && props[PROP_TITLE].title) || [])
    .map(function (t) {
      return t.plain_text;
    })
    .join('');
  var status = props[PROP_STATUS] && props[PROP_STATUS].status;
  var isDatetime = date.start.indexOf('T') >= 0;
  return {
    id: page.id,
    title: title,
    start: isDatetime ? toIso_(date.start, date.time_zone) : date.start,
    end: date.end ? (isDatetime ? toIso_(date.end, date.time_zone) : date.end) : null,
    isDatetime: isDatetime,
    status: status ? status.name : null,
    someday: !!(props[PROP_SOMEDAY] && props[PROP_SOMEDAY].checkbox),
    url: page.url || null,
  };
}

/** タイムゾーン指定つきの日時（オフセットなし）を、オフセットつきの ISO にそろえる。 */
function toIso_(value, timeZone) {
  if (/(Z|[+-]\d\d:\d\d)$/.test(value) || !timeZone) return value;
  var d = Utilities.parseDate(value.slice(0, 19), timeZone, "yyyy-MM-dd'T'HH:mm:ss");
  return d.toISOString();
}

function normalizeId_(id) {
  return String(id || '')
    .replace(/-/g, '')
    .toLowerCase();
}

function relayError_(code, message) {
  var err = new Error(message);
  err.code = code;
  return err;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
