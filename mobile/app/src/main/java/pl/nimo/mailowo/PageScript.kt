package pl.nimo.mailowo

/**
 * Odczytuje liczbę nieprzeczytanych ze strony poczty (Outlook i zwykły webmail).
 * Wynik: liczba, "login" na stronie logowania albo null, gdy strona jeszcze się ładuje.
 * Te same reguły co src/preload/account.ts w wersji na Windows.
 */
fun unreadScript(provider: Provider): String = """
(function () {
  function num(s) {
    var m = (s || '').replace(/[\s\u00a0.,](?=\d{3}\b)/g, '').match(/\d+/);
    return m ? Number(m[0]) : null;
  }
  var pass = document.querySelector('input[type=password]');
  if (/^(login\.microsoftonline\.com|login\.live\.com|login\.microsoft\.com)$/.test(location.hostname) ||
      (pass && pass.offsetParent !== null)) return 'login';
  if (${provider.isOutlook}) {
    var word = '(unread|nieprzeczyt\\S*|ungelesen\\S*|non lus?|no le[ií]dos?|non lett[ie])';
    var items = document.querySelectorAll('[role="treeitem"]');
    for (var i = 0; i < items.length; i++) {
      var el = items[i];
      var label = (el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
      var name = (label || el.textContent || '').trim();
      if (!/^(inbox|skrzynka odbiorcza|odebrane|posteingang|boîte de réception|bandeja de entrada|posta in arrivo)/i.test(name)) continue;
      var before = label.match(new RegExp('(\\d[\\d\\s.,]*)\\s*' + word, 'i'));
      if (before) return num(before[1]);
      var after = label.match(new RegExp(word + '\\D{0,4}(\\d[\\d\\s.,]*)', 'i'));
      if (after) return num(after[2]);
      var spans = el.querySelectorAll('span, div');
      for (var j = 0; j < spans.length; j++) {
        var t = (spans[j].textContent || '').trim();
        if (spans[j].children.length === 0 && /^\d{1,6}$/.test(t)) return Number(t);
      }
      return 0;
    }
    return null;
  }
  if (document.readyState !== 'complete' || !document.title) return null;
  var m = document.title.match(/\((\d[\d\s\u00a0.,]*)\)/) || document.title.match(/^\s*\[?(\d+)\]?\s/);
  return m ? num(m[1]) : 0;
})()
""".trim()

/** Wynik evaluateJavascript jako stan skrzynki; null = jeszcze nie wiadomo. */
fun parseScriptResult(json: String?): CheckResult? = when {
    json == "\"login\"" -> CheckResult.SignedOut
    else -> json?.toDoubleOrNull()?.let { CheckResult.Ok(it.toInt()) }
}
