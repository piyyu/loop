// The browser uses OAuth PKCE. No client secret or user token goes to this route.
export function GET() {
  const id = process.env.SPOTIFY_CLIENT_ID?.trim();
  return Response.json(
    { clientId: id && /^[a-z0-9]{32}$/i.test(id) ? id : null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
