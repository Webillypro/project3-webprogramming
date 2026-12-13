/*
 * leaderboard.js — reads ranked runs from api/list_runs.php and renders them.
 * Every outcome is shown to the player: results, an empty list, or a real error. A failed request
 * is never shown as "no runs".
 */
(function () {
  'use strict';
  var form = document.getElementById('filters');
  var statusEl = document.getElementById('lb-status');
  var table = document.getElementById('lb-table');
  var body = document.getElementById('lb-body');
  var caption = document.getElementById('lb-caption');

  function td(text, cls) {
    var c = document.createElement('td');
    c.textContent = text;
    if (cls) c.className = cls;
    return c;
  }

  function setStatus(cls, text) {
    statusEl.className = 'notice ' + cls;
    statusEl.textContent = text;
  }

  function load() {
    var size = form.board_size.value, diff = form.difficulty.value, assisted = form.assisted.value;
    var url = 'api/list_runs.php?board_size=' + encodeURIComponent(size) +
              '&difficulty=' + encodeURIComponent(diff) + '&assisted=' + encodeURIComponent(assisted);
    setStatus('warn', 'Loading…');
    table.hidden = true;

    var ctl = new AbortController();
    var to = setTimeout(function () { ctl.abort(); }, 8000);
    fetch(url, { credentials: 'same-origin', signal: ctl.signal })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) { return { res: res, data: data }; });
      })
      .then(function (r) {
        clearTimeout(to);
        if (r.res.status === 401) { setStatus('error', 'Your session ended. Please log in again.'); return; }
        if (!r.res.ok || !r.data.ok) {
          setStatus('error', (r.data && r.data.error) || 'The leaderboard could not be loaded.');
          return;
        }
        body.innerHTML = '';
        var label = size + '×' + size + ', difficulty ' + diff + ', ' + (assisted === '1' ? 'assisted' : 'unassisted');
        if (r.data.count === 0) {
          setStatus('', 'No completed runs yet for ' + label + '. Be the first!');
          return;
        }
        r.data.runs.forEach(function (run) {
          var tr = document.createElement('tr');
          tr.appendChild(td(run.rank, 'num'));
          tr.appendChild(td(run.username));
          tr.appendChild(td((run.time_ms / 1000).toFixed(1), 'num'));
          tr.appendChild(td(run.moves, 'num'));
          tr.appendChild(td(run.created_at));
          body.appendChild(tr);
        });
        caption.textContent = 'Top ' + r.data.count + ' completed runs: ' + label;
        table.hidden = false;
        setStatus('ok', r.data.count + ' completed run' + (r.data.count === 1 ? '' : 's') + ' shown for ' + label + '.');
      })
      .catch(function (err) {
        clearTimeout(to);
        setStatus('error', err && err.name === 'AbortError' ? 'The request timed out.' : 'Could not reach the server.');
      });
  }

  form.addEventListener('submit', function (e) { e.preventDefault(); load(); });
  ['f-size', 'f-diff', 'f-assist'].forEach(function (id) {
    document.getElementById(id).addEventListener('change', load);
  });
  load();
})();
