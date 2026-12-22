import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import jsonata from "jsonata";

const config = JSON.parse(readFileSync(new URL("../default.json", import.meta.url), "utf8"));
const minManager = config.customManagers.find(
  (manager: { depNameTemplate: string }) => manager.depNameTemplate === "android-min-sdk",
);
const sdkManager = config.customManagers.find(
  (manager: { depNameTemplate: string }) => manager.depNameTemplate === "android-sdk",
);

interface AndroidRelease {
  isEol?: boolean | null;
  releaseDate?: string;
  custom?: { apiVersion?: string };
}

function release(apiVersion: string, isEol = false, releaseDate = "2024-01-01"): AndroidRelease {
  return { isEol, releaseDate, custom: { apiVersion } };
}

async function transform(releases: AndroidRelease[], datasource = "android-supported-api") {
  const expression = jsonata(config.customDatasources[datasource].transformTemplates[0]);
  expression.registerFunction("now", () => "2025-01-01T00:00:00.000Z");
  // Compare JSON values rather than JSONata's object prototypes.
  return structuredClone(await expression.evaluate({ result: { releases } }));
}

function extract(manager: { matchStrings: string[] }, content: string) {
  return [...content.matchAll(new RegExp(manager.matchStrings[0], "g"))].map(
    (match) => match.groups?.currentValue,
  );
}

test("minSdk gets only the lowest security-supported API, independent of source order", async () => {
  const releases = [release("36"), release("33", true), release("34"), release("35")];
  const expected = { releases: [{ version: "34" }] };
  assert.deepEqual(await transform(releases), expected);
  assert.deepEqual(await transform(releases.toReversed()), expected);
});

test("the minimum advances when the oldest supported release reaches EOL", async () => {
  assert.deepEqual(await transform([release("34", true), release("36"), release("35")]), {
    releases: [{ version: "35" }],
  });
});

test("API levels are compared numerically, not lexicographically", async () => {
  assert.deepEqual(await transform([release("100"), release("99")]), {
    releases: [{ version: "99" }],
  });
});

test("released and confirmed security support are required", async () => {
  assert.deepEqual(
    await transform([
      release("31", false, "2025-01-02"),
      { ...release("32"), isEol: null },
      { releaseDate: "2024-01-01", custom: { apiVersion: "33" } },
      { isEol: false, custom: { apiVersion: "30" } },
      release("34", false, "2025-01-01"),
      release("35"),
    ]),
    { releases: [{ version: "34" }] },
  );
});

test("no eligible releases produce an empty list, not a fabricated version", async () => {
  for (const releases of [
    [],
    [release("33", true)],
    [release("38", false, "2025-01-02")],
    [{ isEol: false, releaseDate: "2024-01-01" }],
  ]) {
    assert.deepEqual(await transform(releases), { releases: [] });
  }
});

test("unsupported historical API ranges do not interfere with the minimum", async () => {
  assert.deepEqual(await transform([release("14-15", true), release("34")]), {
    releases: [{ version: "34" }],
  });
});

test("compileSdk and targetSdk still receive all API levels, including newer ones", async () => {
  assert.deepEqual(
    await transform([release("33", true), release("34"), release("35")], "android-api"),
    { releases: [{ version: "33" }, { version: "34" }, { version: "35" }] },
  );
});

test("the managers independently extract numeric Kotlin SDK assignments", () => {
  const content = [
    "android {",
    "    compileSdk = 35",
    "    defaultConfig {",
    "        minSdk = 23",
    "        targetSdk = 35",
    "    }",
    "}",
  ].join("\n");
  assert.deepEqual(extract(minManager, content), ["23"]);
  assert.deepEqual(extract(sdkManager, content), ["35", "35"]);
  assert.deepEqual(extract(minManager, "minSdk=24\r\n\tminSdk = 25 // comment\r\n"), ["24", "25"]);
  assert.deepEqual(extract(minManager, [
    "// minSdk = 21",
    "minSdkPreview = 22",
    "minSdkVersion = 23",
    "minSdk = libs.versions.minSdk.get().toInt()",
    "compileSdk = 35",
    "targetSdk = 35",
  ].join("\n")), []);
});

test("minSdk uses a distinct dependency and datasource within the existing file scope", () => {
  assert.equal(minManager.datasourceTemplate, "custom.android-supported-api");
  assert.equal(sdkManager.datasourceTemplate, "custom.android-api");
  assert.notEqual(minManager.depNameTemplate, sdkManager.depNameTemplate);
  assert.deepEqual(minManager.managerFilePatterns, ["/^app/build\\.gradle\\.kts$/"]);
  assert.deepEqual(minManager.managerFilePatterns, sdkManager.managerFilePatterns);
  assert.equal(minManager.versioningTemplate, "regex:^(?<major>\\d+)$");
});

test("minSdk updates explicitly disable automerge and rollbacks", () => {
  const rule = config.packageRules.find(
    (rule: { matchPackageNames?: string[] }) => rule.matchPackageNames?.includes("android-min-sdk"),
  );
  assert.equal(rule.automerge, false);
  assert.equal(rule.rollbackPrs, false);
  assert.deepEqual(rule.matchDatasources, [minManager.datasourceTemplate]);
});
