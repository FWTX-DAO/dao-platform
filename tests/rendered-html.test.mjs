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
