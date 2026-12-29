exports.handler = async function (event) {
  if (event.httpMethod !== "GET") return { statusCode: 405, body: "Method not allowed" };
  const email = (event.queryStringParameters && event.queryStringParameters.email || "").trim().toLowerCase();
  if (!email) return { statusCode: 400, body: "{\"plan\":\"basic\"}" };
  const crypto = require("crypto");
  const key = "activation:" + crypto.createHash("sha256").update(email).digest("hex");
  const base = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!base || !token) return { statusCode: 503, body: "{\"plan\":\"basic\"}" };
  try {
    const ip = (event.headers["x-forwarded-for"] || event.headers["client-ip"] || "unknown").split(",")[0].trim();
    const ipKey = "rate:" + crypto.createHash("sha256").update(ip).digest("hex");
    const increment = await fetch(base + "/incr/" + ipKey, { headers: { Authorization: "Bearer " + token } });
    const incrementResult = await increment.json();
    if (Number(incrementResult.result) === 1) {
      await fetch(base + "/expire/" + ipKey + "/60", { headers: { Authorization: "Bearer " + token } });
    }
    if (Number(incrementResult.result) > 30) return { statusCode: 429, body: "{\"plan\":\"basic\"}" };
    const response = await fetch(base + "/hget/" + key + "/plan", {
      headers: { Authorization: "Bearer " + token }
    });
    const result = await response.json();
    const plan = result.result;
    if (plan === "livcast_pro") {
      return {
        statusCode: 200,
        headers: { "Cache-Control": "no-store" },
        body: JSON.stringify({
          plan,
          entitlements: ["mini_camera", "mini_director", "ultra", "ultra_plus"]
        })
      };
    }
    if (plan === "mini_director") {
      return {
        statusCode: 200,
        headers: { "Cache-Control": "no-store" },
        body: JSON.stringify({ plan, entitlements: ["mini_camera", "mini_director"] })
      };
    }
    return {
      statusCode: 200,
      headers: { "Cache-Control": "no-store" },
      body: JSON.stringify({
        plan: ["ultra", "ultra_plus", "mini_camera"].includes(plan) ? plan : "basic",
        ...(plan === "mini_camera" ? { entitlements: ["mini_camera"] } : {})
      })
    };
  } catch (_) {
    return { statusCode: 503, body: "{\"plan\":\"basic\"}" };
  }
};
