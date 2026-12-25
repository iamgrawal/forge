import { readFileSync } from 'node:fs';

export function dashboard(runs, demo = false) {
  const html = readFileSync(new URL('./observatory/index.html',import.meta.url),'utf8');
  const json = JSON.stringify({runs,demo}).replaceAll('<','\\u003c');
  return html.replace('id="saved">{}</script>', () => 'id="saved">' + json + '</script>');
}
