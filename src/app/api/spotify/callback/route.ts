// Static response, with no query values interpolated into HTML.
// The authorizing tab verifies the popup, origin and one-time OAuth state.
export function GET() {
  return new Response(
    `<!doctype html><html lang="en"><title>Return to Loop</title>
 <body>Return to Loop to finish syncing your playlists.
 <script>
 const params = new URLSearchParams(location.search);
 const state = params.get("state");
 const target = new URL(location.origin);
 if (target.hostname === "127.0.0.1" && state?.startsWith("local-")) target.hostname="localhost";
 history.replaceState(null,"",location.pathname);
 if (window.opener && state) {
   window.opener.postMessage({state,code:params.get("code"),error:params.get("error")},target.origin);
   window.close();
 }
 </script></body></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy":
          "default-src 'none'; script-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      },
    },
  );
}
