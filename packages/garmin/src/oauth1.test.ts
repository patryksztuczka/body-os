import { assert, describe, it } from "@effect/vitest";
import { Effect, Redacted } from "effect";

import { buildOAuth1AuthorizationHeader, buildOAuth1BaseString, percentEncode } from "./oauth1.ts";

describe("oauth1 (Web Crypto HMAC-SHA1)", () => {
  it("percent-encodes RFC 3986 reserved characters including !'()*", () => {
    assert.strictEqual(percentEncode("a b!c'd(e)f*g~h"), "a%20b%21c%27d%28e%29f%2Ag~h");
  });

  it.effect("matches the RFC 5849 Section 3.4 official HMAC-SHA1 signature test vector", () =>
    Effect.gen(function* () {
      const url = new URL("http://photos.example.net/photos?size=original&file=vacation.jpg");

      const header = yield* buildOAuth1AuthorizationHeader({
        method: "GET",
        url,
        consumerKey: "dpf43f3p2l4k3l03",
        consumerSecret: Redacted.make("kd94hf93k423kf44"),
        token: "nnch734d00sl2jdk",
        tokenSecret: Redacted.make("pfkkdhi9sl3r4s00"),
        timestampSeconds: 1191242096,
        nonce: "kllo9940pd9333jh",
      });

      const expectedEncodedSignature = percentEncode("tR3+Ty81lMeYAr/Fid0kMTYa/WM=");

      assert.include(header, `oauth_signature="${expectedEncodedSignature}"`);
      assert.include(header, 'oauth_consumer_key="dpf43f3p2l4k3l03"');
      assert.include(header, 'oauth_token="nnch734d00sl2jdk"');
      assert.include(header, 'oauth_signature_method="HMAC-SHA1"');
      assert.include(header, 'oauth_version="1.0"');
    }),
  );

  it("sorts duplicate keys by encoded value in the signature base string", () => {
    const baseString = buildOAuth1BaseString(
      "POST",
      new URL("https://connectapi.garmin.com/oauth-service/oauth/exchange/user/2.0"),
      [
        ["b", "2"],
        ["a", "z"],
        ["a", "1"],
      ],
    );

    assert.strictEqual(
      baseString,
      "POST&https%3A%2F%2Fconnectapi.garmin.com%2Foauth-service%2Foauth%2Fexchange%2Fuser%2F2.0&a%3D1%26a%3Dz%26b%3D2",
    );
  });
});
