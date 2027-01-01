import test from "node:test";
import assert from "node:assert/strict";
import worker, { allowed } from "../worker.js";

const LIST = "203.0.113.7/32, 198.51.100.0/21,2001:db8:1::/48";

test("허용 주소만 들어온다", () => {
  for (const ip of ["203.0.113.7", "198.51.96.1", "198.51.103.254", "2001:db8:1::5"]) assert.equal(allowed(ip, LIST), true, ip);
  for (const ip of ["203.0.113.8", "198.51.104.1", "2001:db8:2::5", "", "abc", "1.2.3", "999.1.1.1"]) assert.equal(allowed(ip, LIST), false, ip);
  for (const list of ["", "0.0.0.0/0", "::/0", "203.0.113.7/33", "203.0.113.7/", "쓰레기"]) assert.equal(allowed("203.0.113.7", list), false, list);
});

const env = { OMG_EDGE_KEY: "test-key", OMG_ALLOW: "203.0.113.7", ASSETS: { fetch: async () => new Response("정적") } };
const ask = (path, ip, extra = {}, e = env) => worker.fetch(new Request("https://carvit.ai" + path, { headers: { "CF-Connecting-IP": ip, ...extra } }), e);

test("다른 경로는 정적 파일, /omgx 도 마찬가지", async () => {
  for (const p of ["/", "/ko/", "/omgx", "/o"]) assert.equal(await (await ask(p, "9.9.9.9")).text(), "정적", p);
});

test("비밀이 없으면 닫고, 허용 밖이면 막고, 서버로는 부르지 않는다", async () => {
  let calls = 0; globalThis.fetch = async () => { calls++; return new Response("x"); };
  assert.equal((await ask("/omg/", "203.0.113.7", {}, { ...env, OMG_EDGE_KEY: "" })).status, 503);
  assert.equal((await ask("/omg/", "203.0.113.7", {}, { ...env, OMG_ALLOW: undefined })).status, 503);
  assert.equal((await ask("/omg", "9.9.9.9")).status, 403);
  assert.equal(calls, 0);
});

test("허용 주소는 같은 경로로 넘기고, 손님이 지어낸 머리값은 덮어쓴다", async () => {
  let seen; globalThis.fetch = async (r) => { seen = r; return new Response("ok"); };
  await ask("/omg/app?x=1", "203.0.113.7", { "X-OMG-Edge": "fake", "X-OMG-Client": "1.1.1.1", Cookie: "cv=1; omg_session=abc" });
  assert.equal(seen.url, "https://omg-simplifier.koreacentral.cloudapp.azure.com:8443/omg/app?x=1");
  assert.equal(seen.headers.get("X-OMG-Edge"), "test-key");
  assert.equal(seen.headers.get("X-OMG-Client"), "203.0.113.7");
  assert.equal(seen.headers.get("Cookie"), "omg_session=abc");
});
