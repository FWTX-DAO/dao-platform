import assert from "node:assert/strict";
import test from "node:test";

async function render(path = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request(`http://localhost${path}`, { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

async function postTalent(payload) {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}-${Math.random()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request("http://localhost/api/talent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

const validTalentPayload = {
  fullName: "Schema Test",
  email: "schema@example.com",
  location: "Fort Worth, TX",
  currentWork: "Testing the talent form",
  skills: "testing, accessibility",
  opportunityInterests: ["collaboration"],
  workPreferences: ["fort-worth-first"],
  githubUrl: "https://github.com/schema-test",
  whatDoYouWantToBuild: "A dependable talent network for Fort Worth.",
  vision25Years: "A thriving and connected civic technology community.",
  consent: true,
  turnstileToken: "not-reached-by-schema-tests",
};

test("server-renders the talent questionnaire", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  const html = await response.text();
  assert.match(html, /<title>Fort Worth Talent Network \| FWTX DAO<\/title>/i);
  assert.match(html, /rel="canonical" href="https:\/\/talent\.fwtx\.city\/"/i);
  assert.match(html, /https:\/\/fwtx\.city\/logo\.svg/i);
  assert.match(html, /name="twitter:site" content="@FWTX_DAO"/i);
  assert.match(html, /What should we call you/);
  assert.match(html, /talent@fort-worth/);
  assert.match(html, /new-profile\.conf/);
  assert.match(html, /GitHub is required/);
  assert.match(html, /id="github-url"/);
  assert.match(html, /aria-label="GitHub profile URL"/);
  assert.match(html, /type="email"[^>]*aria-label="Email address"/);
  assert.match(html, /type="tel"[^>]*aria-label="Phone number"/);
  assert.match(html, /aria-describedby="githubUrl-error"/);
  assert.match(html, /name="linkedinUrl"/);
  assert.match(html, /name="xUrl"/);
  assert.match(html, /name="instagramUrl"/);
  assert.match(html, /name="portfolioUrl"/);
  assert.match(html, /questionnaire-progress/);
  assert.doesNotMatch(html, /class="(?:site-header|intro-panel|site-footer)"/);
  assert.doesNotMatch(html, /verified by email|check your inbox/i);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton/i);
});

test("requires a GitHub profile URL", async () => {
  const response = await postTalent({ ...validTalentPayload, githubUrl: undefined });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { message: "GitHub is required.", field: "githubUrl" });
});

test("rejects a non-GitHub URL in the GitHub field", async () => {
  const response = await postTalent({
    ...validTalentPayload,
    githubUrl: "https://linkedin.com/in/not-github",
  });
  assert.equal(response.status, 400);
});

test("rejects a URL assigned to the wrong optional social field", async () => {
  const response = await postTalent({
    ...validTalentPayload,
    linkedinUrl: "https://instagram.com/not-linkedin",
  });
  assert.equal(response.status, 400);
});

const invalidFieldCases = [
  { field: "fullName", value: "A", message: "Full name is too short." },
  { field: "email", value: "not-an-email", message: "Enter a valid email address." },
  { field: "phone", value: "12-34", message: "Enter a valid phone number with 7 to 15 digits." },
  { field: "location", value: "F", message: "Location is too short." },
  { field: "currentWork", value: "I", message: "Current work is too short." },
  { field: "skills", value: "A", message: "Skills is too short." },
  { field: "githubUrl", value: "https://github.com", message: "Enter a valid GitHub profile URL." },
  { field: "linkedinUrl", value: "https://github.com/not-linkedin", message: "Enter a valid LinkedIn profile URL." },
  { field: "xUrl", value: "https://example.com/not-x", message: "Enter a valid X profile URL." },
  { field: "instagramUrl", value: "https://x.com/not-instagram", message: "Enter a valid Instagram profile URL." },
  { field: "portfolioUrl", value: "ftp://example.com/portfolio", message: "Enter a valid portfolio URL beginning with http:// or https://." },
  { field: "whatDoYouWantToBuild", value: "Too short", message: "What you want to build is too short." },
  { field: "vision25Years", value: "Too short", message: "Your 25-year vision is too short." },
  { field: "anythingElse", value: "x".repeat(2001), message: "Anything else must be 2000 characters or fewer." },
];

for (const testCase of invalidFieldCases) {
  test(`returns a field-specific validation error for ${testCase.field}`, async () => {
    const response = await postTalent({ ...validTalentPayload, [testCase.field]: testCase.value });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { message: testCase.message, field: testCase.field });
  });
}

test("new, duplicate and archived submissions receive the same public response", {skip:!process.env.DAO_TEST_DATABASE_URL}, async () => {
  const url=new URL(process.env.DAO_TEST_DATABASE_URL);
  assert.ok(url.hostname==="127.0.0.1" && url.port==="55433" && ["/dao_referral_test","/dao_learn_test"].includes(url.pathname));
  const {Client}=await import("pg");
  const admin=new Client({connectionString:url.toString()});
  await admin.connect();
  const originalFetch=globalThis.fetch;
  const previous={};
  const fixture={DATABASE_URL:url.toString(),TURNSTILE_SECRET:"render-test",TURNSTILE_HOSTNAMES:"localhost"};
  const email=crypto.randomUUID()+"@example.test";
  try{
    for(const [key,value] of Object.entries(fixture)){
      previous[key]=process.env[key];process.env[key]=value;
    }
    globalThis.fetch=async (input,init)=>{
      assert.equal(input.toString(),"https://challenges.cloudflare.com/turnstile/v0/siteverify");
      assert.equal(init.body.get("secret"),"render-test");
      return Response.json({success:true,action:"turnstile-spin-v1",hostname:"localhost"});
    };
    async function send(fullName){
      const res=await postTalent({...validTalentPayload,email,fullName});
      return {status:res.status,body:await res.json()};
    }
    const accepted={status:200,body:{ok:true}};
    assert.deepEqual(await send("Original Profile"),accepted);
    assert.deepEqual(await send("Duplicate Profile"),accepted);
    await admin.query("UPDATE talent.profiles SET status='archived' WHERE lower(email)=$1",[email]);
    assert.deepEqual(await send("Archived Profile"),accepted);
    const {rows}=await admin.query("SELECT id,full_name,status FROM talent.profiles WHERE lower(email)=$1",[email]);
    assert.equal(rows.length,1);
    assert.equal(rows[0].status,"archived");
    assert.equal(rows[0].full_name,"Original Profile");
    assert.equal((await admin.query("SELECT count(*)::int AS n FROM analytics.job_outbox WHERE source_key=$1",["talent:"+rows[0].id+":followup"])).rows[0].n,1);
  }finally{
    globalThis.fetch=originalFetch;
    for(const [key,value] of Object.entries(previous)){
      if(value===undefined)delete process.env[key];else process.env[key]=value;
    }
    try{
      await admin.query("DELETE FROM analytics.job_outbox WHERE payload->>'profileId' IN (SELECT id::text FROM talent.profiles WHERE lower(email)=$1)",[email]);
      await admin.query("DELETE FROM talent.profiles WHERE lower(email)=$1",[email]);
    }finally{await admin.end();}
  }
});
