import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_LOOK, parseLook, withLook } from "../../../apps/mobile/lib/biti-look.ts";

test("a look is always valid and girls have no facial hair", () => {
  assert.deepEqual(parseLook(undefined), DEFAULT_LOOK);
  assert.deepEqual(parseLook({ sex: "x", hair: "mohawk", face: 3 }), DEFAULT_LOOK);
  assert.deepEqual(parseLook({ sex: "boy", hair: "curly", face: "beard" }), { sex: "boy", hair: "curly", face: "beard" });
  const girl = withLook({ sex: "boy", hair: "short", face: "beard" }, { sex: "girl" });
  assert.deepEqual(girl, { sex: "girl", hair: "short", face: "none" });
  assert.equal(withLook(girl, { face: "mustache" }).face, "none");
});
