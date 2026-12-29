const crypto = require("crypto");

function timingSafeEqualHex(expected, supplied) {
  try {
    const a = Buffer.from(expected, "hex");
    const b = Buffer.from(supplied, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch (_) {
    return false;
  }
}

function activationKey(email) {
  return "activation:" + crypto.createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

async function redisCommand(method, path, body) {
  const base = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!base || !token) throw new Error("Redis environment variables are not configured");
  const response = await fetch(base + path, {
    method,
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!response.ok) throw new Error("Redis request failed");
  return response.json();
}

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") return { statusCode: 405, body: "Method not allowed" };
  const rawBody = event.isBase64Encoded ? Buffer.from(event.body || "", "base64").toString("utf8") : (event.body || "");
  const signature = event.headers["paddle-signature"] || event.headers["Paddle-Signature"];
  const secret = process.env.PADDLE_WEBHOOK_SECRET;
  if (!signature || !secret) return { statusCode: 400, body: "Missing signature or secret" };

  const parts = Object.fromEntries(signature.split(";").map((part) => part.trim().split("=")));
  const timestamp = Number(parts.ts);
  const supplied = parts.h1;
  if (!timestamp || !supplied || Math.abs(Date.now() / 1000 - timestamp) > 300) {
    return { statusCode: 400, body: "Invalid timestamp" };
  }
  const expected = crypto.createHmac("sha256", secret).update(timestamp + ":" + rawBody).digest("hex");
  if (!timingSafeEqualHex(expected, supplied)) return { statusCode: 400, body: "Invalid signature" };

  let payload;
  try { payload = JSON.parse(rawBody); } catch (_) { return { statusCode: 400, body: "Invalid JSON" }; }

  const eventId = payload.event_id;
  if (!eventId) return { statusCode: 400, body: "Missing event_id" };

  try {
    const duplicate = await redisCommand("POST", "/get/processed:" + encodeURIComponent(eventId));
    if (duplicate.result) return { statusCode: 200, body: "{\"received\":true}" };

    if (payload.event_type === "transaction.completed") {
      const data = payload.data || {};
      const email = data.custom_data && data.custom_data.email;
      const plan = data.custom_data && data.custom_data.plan;
      if (email && ["ultra", "ultra_plus", "mini_camera", "mini_director", "livcast_pro"].includes(plan)) {
        const key = activationKey(email);
        const subscriptionId = data.subscription_id || "";
        await redisCommand("POST", "/hset/" + key, {
          plan,
          email: email.trim().toLowerCase(),
          transaction_id: data.id || "",
          customer_id: data.customer_id || "",
          subscription_id: subscriptionId,
          subscription_status: subscriptionId ? "active" : "",
          amount: data.details && data.details.totals ? data.details.totals.total : "",
          currency: data.currency_code || "",
          updated_at: new Date().toISOString()
        });
        if (subscriptionId) {
          await redisCommand("POST", "/set/" + encodeURIComponent("subscription:" + subscriptionId), [key]);
        }
      }
    }

    if (payload.event_type.startsWith("subscription.")) {
      const data = payload.data || {};
      const subscriptionId = data.id || "";
      if (subscriptionId) {
        const mapping = await redisCommand("POST", "/get/" + encodeURIComponent("subscription:" + subscriptionId));
        const email = data.custom_data && data.custom_data.email;
        const key = mapping.result || (email ? activationKey(email) : "");
        if (key) {
          if (!mapping.result) {
            await redisCommand("POST", "/set/" + encodeURIComponent("subscription:" + subscriptionId), [key]);
          }
          const [currentSubscription, currentPlan] = await Promise.all([
            redisCommand("POST", "/hget/" + key + "/subscription_id"),
            redisCommand("POST", "/hget/" + key + "/plan")
          ]);
          const status = String(data.status || (payload.event_type === "subscription.canceled" ? "canceled" : "")).toLowerCase();
          const active = status === "active" || status === "trialing";
          const resumed = ["subscription.activated", "subscription.resumed", "subscription.trialing"].includes(payload.event_type);
          if (currentSubscription.result === subscriptionId && (currentPlan.result === "livcast_pro" || (active && resumed))) {
            await redisCommand("POST", "/hset/" + key, {
              plan: active ? "livcast_pro" : "basic",
              subscription_status: status,
              updated_at: new Date().toISOString()
            });
          }
        }
      }
    }

    if (payload.event_type === "adjustment.created" || payload.event_type === "adjustment.updated") {
      const data = payload.data || {};
      const status = String(data.status || "").toLowerCase();
      const kind = String(data.action || data.type || "").toLowerCase();
      if (status === "approved" && kind.includes("refund")) {
        const email = data.custom_data && data.custom_data.email;
        if (email) {
          const key = activationKey(email);
          await redisCommand("POST", "/hset/" + key, { plan: "basic", email: email.trim().toLowerCase(), updated_at: new Date().toISOString() });
        }
      }
    }
    await redisCommand("POST", "/set/processed:" + encodeURIComponent(eventId), ["1"]);
  } catch (error) {
    console.error("Paddle webhook processing failed:", error.message);
    return { statusCode: 500, body: "Webhook processing failed" };
  }
  return { statusCode: 200, body: "{\"received\":true}" };
};
