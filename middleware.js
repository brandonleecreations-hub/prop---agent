const ACCESS_KEY_HASH = "30b096f7d8bc0b49540655276d918ff8dfd291283233f2b7f0dd7815152b6be7";
const COOKIE_NAME = "sa_private";

function hex(buffer) {
  return Array.from(new Uint8Array(buffer), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

async function sha256(value) {
  return hex(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))
  );
}

async function expectedCookie() {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!secret) return "";
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return hex(
    await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode("stat-agent-private-v1")
    )
  );
}

function cookieValue(request, name) {
  const cookie = request.headers.get("cookie") || "";
  for (const part of cookie.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return "";
}

export default async function middleware(request) {
  const url = new URL(request.url);
  const expected = await expectedCookie();
  const suppliedKey = url.searchParams.get("private_key");

  if (suppliedKey && expected && (await sha256(suppliedKey)) === ACCESS_KEY_HASH) {
    url.searchParams.delete("private_key");
    return new Response(null, {
      status: 302,
      headers: {
        Location: url.toString(),
        "Set-Cookie":
          COOKIE_NAME +
          "=" +
          expected +
          "; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax",
        "Cache-Control": "no-store",
      },
    });
  }

  if (expected && cookieValue(request, COOKIE_NAME) === expected) {
    return;
  }

  url.pathname = "/maintenance.html";
  url.search = "";
  return new Response(null, {
    headers: { "x-middleware-rewrite": url.toString() },
  });
}

export const config = {
  matcher: ["/((?!maintenance.html|favicon.ico).*)"],
};
