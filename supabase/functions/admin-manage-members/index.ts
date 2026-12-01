import { withSupabase } from "npm:@supabase/server";

const ADMIN_UID = "ae855edd-056e-4fcd-bdbe-52e82d290816";
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function isCurrentlyBanned(bannedUntil: string | null | undefined): boolean {
  if (!bannedUntil) return false;
  const timestamp = Date.parse(bannedUntil);
  return Number.isFinite(timestamp) && timestamp > Date.now();
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

const authenticatedHandler = withSupabase(
  { auth: "user" },
  async (req, ctx) => {
    const callerId = String(ctx.userClaims?.id ?? ctx.userClaims?.sub ?? "");
    if (callerId !== ADMIN_UID) {
      return jsonResponse({ error: "Admin access denied." }, 403);
    }

    if (req.method !== "POST") {
      return jsonResponse({ error: "Method not allowed." }, 405);
    }

    let body: { action?: string; user_id?: string };
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON request." }, 400);
    }

    const admin = ctx.supabaseAdmin;
    if (!admin) {
      return jsonResponse({ error: "Admin service is not configured." }, 500);
    }

    if (body.action === "list") {
      const authUsers = [];
      const perPage = 1000;
      for (let page = 1; page <= 100; page += 1) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
        if (error) {
          return jsonResponse({ error: error.message || "Could not load members." }, 500);
        }
        const pageUsers = data?.users ?? [];
        authUsers.push(...pageUsers);
        if (pageUsers.length < perPage) break;
        if (page === 100) {
          return jsonResponse({ error: "Member list exceeds the safe pagination limit." }, 500);
        }
      }

      const profileById = new Map<string, { full_name?: string | null; mobile_number?: string | null }>();
      for (let offset = 0; offset < authUsers.length; offset += 500) {
        const ids = authUsers.slice(offset, offset + 500).map((user) => user.id);
        if (!ids.length) continue;
        const { data: profiles, error } = await admin
          .from("profiles")
          .select("id,full_name,mobile_number")
          .in("id", ids);
        if (error) {
          return jsonResponse({ error: error.message || "Could not load member profiles." }, 500);
        }
        for (const profile of profiles ?? []) profileById.set(profile.id, profile);
      }

      const users = authUsers
        .filter((user) => !user.deleted_at)
        .map((user) => {
          const profile = profileById.get(user.id);
          const isBanned = isCurrentlyBanned(user.banned_until);
          return {
            id: user.id,
            email: user.email ?? "",
            full_name: profile?.full_name ??
              user.user_metadata?.full_name ??
              user.user_metadata?.name ??
              "Member",
            mobile_number: profile?.mobile_number ?? user.phone ?? "",
            created_at: user.created_at,
            last_sign_in_at: user.last_sign_in_at ?? null,
            banned_until: user.banned_until ?? null,
            is_banned: isBanned,
            is_admin: user.id === ADMIN_UID,
          };
        });

      const banned = users.filter((user) => user.is_banned).length;
      return jsonResponse({
        ok: true,
        users,
        totals: {
          total: users.length,
          banned,
          active: users.length - banned,
        },
      });
    }

    if (body.action !== "ban" && body.action !== "unban") {
      return jsonResponse({ error: "Unsupported action." }, 400);
    }

    if (!isUuid(body.user_id)) {
      return jsonResponse({ error: "A valid member ID is required." }, 400);
    }

    if (body.user_id === ADMIN_UID) {
      return jsonResponse({ error: "The administrator account cannot be banned here." }, 400);
    }

    const { data: existing, error: getUserError } = await admin.auth.admin.getUserById(body.user_id);
    if (getUserError || !existing?.user) {
      return jsonResponse({ error: getUserError?.message || "Member not found." }, 404);
    }

    const banDuration = body.action === "ban" ? "876000h" : "none";
    const { data: updated, error: updateError } = await admin.auth.admin.updateUserById(
      body.user_id,
      { ban_duration: banDuration },
    );
    if (updateError || !updated?.user) {
      return jsonResponse({ error: updateError?.message || "Could not update member access." }, 500);
    }

    return jsonResponse({
      ok: true,
      action: body.action,
      user: {
        id: updated.user.id,
        email: updated.user.email ?? "",
        banned_until: updated.user.banned_until ?? null,
        is_banned: isCurrentlyBanned(updated.user.banned_until),
      },
    });
  },
);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    const response = await authenticatedHandler(req);
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch (error) {
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Unexpected server error." },
      500,
    );
  }
});
