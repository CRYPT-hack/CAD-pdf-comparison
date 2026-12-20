// CSV is a transient lookup. Never merge source rows into the saved review.
function parseBoq(text) {
  const rows = [];
  let row = [],
    field = "",
    quoted = false,
    ended = false;
  function finishField() {
    if (row.length >= 64) throw Error("Use at most 64 columns.");
    row.push(field.trim());
    field = "";
    ended = false;
  }
  function finishRow() {
    finishField();
    if (row.some(Boolean)) {
      if (rows.length && row.length !== rows[0].length)
        throw Error(
          "Check the column count near record " + (rows.length + 1) + ".",
        );
      if (rows.length > 10000) throw Error("Use at most 10,000 lines.");
      rows.push(row);
    }
    row = [];
  }
  text = text.replace(/^\uFEFF/, "");
  if (text.includes("\0")) throw Error("Save as UTF-8 CSV first.");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        ended = true;
      }
    } else if (c === ",") finishField();
    else if (c === "\r" || c === "\n") {
      finishRow();
      if (c === "\r" && text[i + 1] === "\n") i++;
    } else if (c === '"' && !field && !ended) quoted = true;
    else if (ended || c === '"') throw Error("Check CSV quotation marks.");
    else field += c;
  }
  if (quoted) throw Error("A quoted value is incomplete.");
  finishRow();
  const headers = rows.shift();
  if (!headers || headers.length < 2 || !rows.length)
    throw Error("Include headers and data separated by commas.");
  if (
    headers.includes("") ||
    new Set(headers.map((h) => h.toLowerCase())).size !== headers.length
  )
    throw Error("Give every column a unique name.");
  return { headers, rows };
}

function boqLines({ headers, rows }, ref, rate) {
  const status = headers.findIndex((h) => /^(pricing )?status$/i.test(h));
  const title = headers.findIndex(
    (h, i) => i !== ref && i !== rate && /^(location|room|area)$/i.test(h),
  );
  const seen = new Set(),
    duplicate = new Set();
  for (const row of rows) {
    const key = row[ref].toLowerCase();
    if (seen.has(key)) duplicate.add(key);
    seen.add(key);
  }
  return rows.map((row) => {
    const id = row[ref],
      value = row[rate];
    const problem = !id
      ? "Missing reference"
      : id.length > 120 || /[\x00-\x1F]/.test(id)
        ? "Invalid reference"
        : duplicate.has(id.toLowerCase())
          ? "Duplicate reference"
          : "";
    const number = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value)
      ? Number(value.replaceAll(",", ""))
      : NaN;
    const priced =
      Number.isFinite(number) &&
      number > 0 &&
      (status < 0 || /^priced$/i.test(row[status]));
    const detail = row
      .map((v, i) =>
        v && i !== ref && i !== rate && i !== title
          ? headers[i] + " · " + v
          : "",
      )
      .filter(Boolean)
      .join("  /  ");
    return {
      id,
      value,
      problem,
      priced,
      title: row[title],
      detail,
      search: row.join(" ").toLowerCase(),
    };
  });
}

if (typeof module !== "undefined") module.exports = { parseBoq, boqLines };

function installBoq({ $, state, changeLocations, update }) {
  const dialog = $("boq"),
    open = $("openBoq"),
    file = $("boqFile");
  const ref = $("boqRef"),
    rate = $("boqRate"),
    query = $("boqSearch");
  const missing = $("boqMissing"),
    body = $("boqRows");
  let data,
    target,
    lines = [],
    generation = 0;
  function sync() {
    open.disabled = $("review").hidden || $("estimateLine").disabled;
    open.title = open.disabled
      ? "Confirm a drawing change first"
      : "Look up an estimate reference";
  }
  function error(message) {
    $("boqError").textContent = message;
    $("boqError").hidden = !message;
  }
  function forget() {
    generation++;
    data = null;
    lines = [];
    body.replaceChildren();
    ref.replaceChildren();
    rate.replaceChildren();
    query.value = file.value = "";
    missing.checked = false;
    $("boqSummary").textContent = "";
    $("boqData").hidden = $("boqClear").hidden = true;
    $("boqSource").textContent =
      "Choose a UTF-8 CSV with a header row, line references and unit rates.";
    error("");
  }
  function clear() {
    dialog.close();
    forget();
    target = null;
    $("boqTarget").textContent = "";
    open.disabled = true;
  }
  function link(id, impact) {
    if (
      !target ||
      target !== changeLocations()[state.currentChange]?.box ||
      state.busy ||
      target.decision !== "Confirmed" ||
      $("review").hidden
    )
      return;
    if (
      (target.estimateLine || (target.impact && target.impact !== "Pending")) &&
      (target.estimateLine !== id || target.impact !== impact) &&
      !confirm(
        "Replace the current estimate decision with " +
          impact +
          " · " +
          id +
          "?",
      )
    )
      return;
    target.estimateLine = id;
    target.impact = impact;
    showPricing($, target);
    update();
    dialog.close();
  }
  function render() {
    body.replaceChildren();
    $("boqScroll").scrollTop = 0;
    if (!lines.length) {
      $("boqSummary").textContent =
        "Select different columns for the reference and rate.";
      return;
    }
    const term = query.value.trim().toLowerCase();
    const found = lines.filter(
      (line) => (!missing.checked || !line.value) && line.search.includes(term),
    );
    const blanks = lines.filter((line) => !line.value).length;
    $("boqSummary").textContent =
      found.length +
      " of " +
      lines.length +
      " lines · " +
      blanks +
      (blanks === 1 ? " blank rate" : " blank rates") +
      " in file" +
      (found.length > 100
        ? " · Showing the first 100. Refine your search."
        : "");
    for (const line of found.slice(0, 100)) {
      const tr = body.insertRow();
      if (target?.estimateLine && target.estimateLine === line.id)
        tr.className = "linked";
      tr.insertCell().textContent = line.id || "—";
      const cell = tr.insertCell();
      if (line.title) {
        const title = document.createElement("strong");
        title.textContent = line.title;
        cell.append(title);
      }
      cell.append(document.createTextNode(line.detail));
      const amount = tr.insertCell();
      amount.textContent = line.value || "Missing";
      if (!line.priced) amount.className = "missing";
      const actions = tr.insertCell();
      if (line.problem) {
        actions.textContent = line.problem;
        continue;
      }
      function choice(label, impact) {
        const button = document.createElement("button");
        button.className = impact === "Priced" ? "button primary" : "button";
        button.textContent = label;
        button.onclick = () => link(line.id, impact);
        actions.append(button);
      }
      if (line.priced) choice("Link as priced", "Priced");
      choice("Link as pending", "Pending");
    }
  }
  function mapColumns() {
    lines =
      ref.value && rate.value && ref.value !== rate.value
        ? boqLines(data, +ref.value, +rate.value)
        : [];
    render();
  }
  file.onchange = async () => {
    const source = file.files[0];
    if (!source) return;
    forget();
    const current = generation;
    try {
      if (source.size > 2 * 1024 * 1024)
        throw Error("Choose a CSV up to 2 MiB.");
      const bytes = await source.arrayBuffer();
      if (generation !== current) return;
      data = parseBoq(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      $("boqSource").textContent = source.name;
      for (const select of [ref, rate]) {
        select.add(new Option("Choose column", ""));
        data.headers.forEach((h, i) => select.add(new Option(h, String(i))));
        const pattern =
          select === ref
            ? /^(estimate reference|reference|item no\.?|ref)$/i
            : /^(?:rev b )?(?:unit )?rate(?: \([^)]+\))?$/i;
        const matches = data.headers
          .map((h, i) => (pattern.test(h) ? i : -1))
          .filter((i) => i >= 0);
        if (matches.length === 1) select.value = String(matches[0]);
      }
      $("boqData").hidden = $("boqClear").hidden = false;
      mapColumns();
      query.focus();
    } catch (e) {
      if (generation === current)
        error(e instanceof TypeError ? "Save as UTF-8 CSV first." : e.message);
    }
  };
  ref.onchange = rate.onchange = mapColumns;
  query.oninput = missing.onchange = render;
  $("boqLoad").onclick = () => file.click();
  $("boqClear").onclick = forget;
  $("boqClose").onclick = () => dialog.close();
  open.onclick = () => {
    const location = changeLocations()[state.currentChange];
    if (
      state.busy ||
      location?.box.decision !== "Confirmed" ||
      $("review").hidden
    )
      return;
    target = location.box;
    $("boqTarget").textContent =
      "Drawing row " +
      location.item.page +
      " · Region " +
      (location.index + 1) +
      " · " +
      (target.estimateLine || "No reference yet");
    query.value = "";
    missing.checked = false;
    if (data) render();
    dialog.showModal();
    (data ? query : $("boqLoad")).focus();
  };
  return { clear, sync };
}
