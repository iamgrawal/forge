function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function report({ ok, answer, elapsedMs, trace }) {
  const rows = trace.map(({event, atMs, ...details}, i) => {
    const delta = atMs - (trace[i-1]?.atMs ?? 0);
    return `<details open><summary>${i+1} · ${escape(event)} ${escape(details.tool ?? '')}
      <small>+${delta.toFixed(3)} ms</small></summary>
      <progress max="${elapsedMs || 1}" value="${delta}"></progress>
      <pre>${escape(JSON.stringify(details, null, 2))}</pre></details>`;
  });
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Forge execution trace</title>
<style>
body{max-width:780px;margin:auto;padding:5vw;background:#121916;color:#eff4ee;font:17px/1.5 system-ui}
h1{font-size:clamp(32px,6vw,50px);margin:.3em 0}summary{cursor:pointer;font-weight:bold}
small{float:right;color:#cbbbff}details{padding:16px 0;border-top:1px solid #39463f}
progress{width:100%;height:7px;accent-color:#d9f578}pre{white-space:pre-wrap;overflow-wrap:anywhere;color:#d9f578;font-size:14px}
</style><body><header>FORGE / EXECUTION TRACE</header>
<h1>${ok ? 'Completed' : 'Stopped'} in ${elapsedMs.toFixed(3)} ms</h1>
<p>${trace.filter(e => e.event === 'result').length} tool results. Each bar shows the time since the previous event as a fraction of total time.</p>
${rows.join('')}<h2>Final output</h2><pre>${escape(JSON.stringify(answer, null, 2))}</pre></body></html>`;
}
