// carvit.ai/omg 만 OMG 서버로 넘기고, 나머지는 지금까지처럼 정적 파일을 그대로 준다.
// 비밀 둘(Cloudflare에만 저장, 이 공개 저장소에는 없음): OMG_EDGE_KEY(서버가 우리 중계인지 확인), OMG_ALLOW(들어올 수 있는 주소 대역, 쉼표로 구분).
// 둘 중 하나라도 없으면 아무에게도 열지 않는다.
const ORIGIN = { hostname: "omg-simplifier.koreacentral.cloudapp.azure.com", port: "8443" };

// 주소를 [값, 비트 수]로 바꾼다. 읽을 수 없으면 null.
function parse(ip) {
  if (ip.includes(":")) {
    const [head, tail, extra] = ip.split("::");
    if (extra !== undefined) return null;
    const a = head ? head.split(":") : [], b = tail ? tail.split(":") : [];
    const fill = 8 - a.length - b.length;
    if (tail === undefined ? a.length !== 8 : fill < 1) return null;
    const all = tail === undefined ? a : [...a, ...Array(fill).fill("0"), ...b];
    if (!all.every((x) => /^[0-9a-fA-F]{1,4}$/.test(x))) return null;
    return [all.reduce((n, x) => (n << 16n) | BigInt("0x" + x), 0n), 128n];
  }
  const p = ip.split(".");
  if (p.length !== 4 || !p.every((x) => /^\d{1,3}$/.test(x) && +x < 256)) return null;
  return [p.reduce((n, x) => (n << 8n) | BigInt(x), 0n), 32n];
}

export function allowed(ip, list) {
  const me = parse(ip || "");
  if (!me) return false;
  return String(list || "").split(",").some((entry) => {
    const [base, len, extra] = entry.trim().split("/");
    const net = parse(base || "");
    if (!net || net[1] !== me[1] || extra !== undefined) return false;
    const bits = len === undefined ? net[1] : /^\d{1,3}$/.test(len) ? BigInt(len) : -1n;
    if (bits < 1n || bits > net[1]) return false;  // /0(전부 열기)은 받지 않는다
    return (me[0] >> (me[1] - bits)) === (net[0] >> (net[1] - bits));
  });
}

const text = (body, status) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/omg" && !url.pathname.startsWith("/omg/")) return env.ASSETS.fetch(request);
    if (!env.OMG_EDGE_KEY || !env.OMG_ALLOW) return text("아직 준비 중이에요.", 503);
    const client = request.headers.get("CF-Connecting-IP") || "";
    if (!allowed(client, env.OMG_ALLOW)) return text("지금은 정해진 곳에서만 열 수 있어요. 이 주소를 알려 주세요: " + client, 403);
    url.protocol = "https:"; url.hostname = ORIGIN.hostname; url.port = ORIGIN.port;
    const headers = new Headers(request.headers);
    headers.set("X-OMG-Edge", env.OMG_EDGE_KEY);
    headers.set("X-OMG-Client", client);
    // carvit.ai의 다른 쿠키는 OMG 서버로 보내지 않는다.
    const mine = (request.headers.get("Cookie") || "").split(";").map((c) => c.trim()).filter((c) => c.startsWith("omg_"));
    if (mine.length) headers.set("Cookie", mine.join("; ")); else headers.delete("Cookie");
    return fetch(new Request(url, { method: request.method, headers, body: request.body, redirect: "manual" }));
  },
};
