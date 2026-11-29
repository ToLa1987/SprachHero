export function unlockPage(message = "") {
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#4a90e2">
<title>SprachHero – Freischalten</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:1rem;background:#eef5ff;color:#1c3049;font:1rem/1.5 "Segoe UI",system-ui,sans-serif}
main{width:min(100%,26rem);background:#fff;border-radius:1rem;padding:clamp(1.25rem,5vw,2rem);box-shadow:0 8px 32px #24497526}
h1{margin:0;color:#2364ad}p{margin:.5rem 0 1rem}label{display:block;font-weight:600}
input,button{width:100%;padding:.75rem;border-radius:.55rem;font:inherit}
input{border:1px solid #677e99;margin:.35rem 0 1rem}
button{border:0;background:#266bb7;color:#fff;font-weight:700;cursor:pointer}
:focus-visible{outline:3px solid #235f9f;outline-offset:2px}
[role=alert]{color:#a51d2d}
</style></head>
<body><main><h1>SprachHero</h1><p>Gib den gemeinsamen Freischaltcode ein.</p>
${message ? `<p role="alert">${message}</p>` : ""}
<form method="post" action="/__access/unlock">
<label for="code">Freischaltcode</label>
<input id="code" name="code" type="password" required maxlength="128" autocomplete="current-password" autocapitalize="off" spellcheck="false">
<button type="submit">Freischalten</button>
</form></main></body></html>`;
}
