// Tells Blink clients (X, dial.to, wallets) which pages on this site are Solana Actions.
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Content-Encoding, Accept-Encoding",
  "Content-Type": "application/json",
};

export const OPTIONS = () => new Response(null, { headers: HEADERS });

export function GET() {
  return new Response(
    JSON.stringify({
      rules: [
        { pathPattern: "/call/*", apiPath: "/api/actions/call/*" },
        { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
      ],
    }),
    { headers: HEADERS },
  );
}
