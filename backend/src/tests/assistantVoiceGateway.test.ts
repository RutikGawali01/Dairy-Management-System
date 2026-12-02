import assert from "node:assert/strict";
import {
  assertValidAudioBuffer,
  hasValidAudioSignature,
} from "../modules/ai/assistant-voice.middleware.js";

// 1. Magic-byte validation tests
const webmBuf = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x02]);
const oggBuf = Buffer.from("OggS\x00\x02", "binary");
const wavBuf = Buffer.from("RIFF\x24\x00\x00\x00WAVE", "binary");
const mp3Buf = Buffer.from("ID3\x03\x00\x00", "binary");
const m4aBuf = Buffer.from("\x00\x00\x00\x20ftypM4A ", "binary");
const badBuf = Buffer.from("not-an-audio-file", "utf8");

assert.equal(hasValidAudioSignature(webmBuf), true, "WebM signature should pass");
assert.equal(hasValidAudioSignature(oggBuf), true, "OGG signature should pass");
assert.equal(hasValidAudioSignature(wavBuf), true, "WAV signature should pass");
assert.equal(hasValidAudioSignature(mp3Buf), true, "MP3 signature should pass");
assert.equal(hasValidAudioSignature(m4aBuf), true, "M4A signature should pass");
assert.equal(hasValidAudioSignature(badBuf), false, "Plain text signature must fail");

// 2. Buffer validation errors (missing, unsupported, valid)
assert.throws(
  () => assertValidAudioBuffer(undefined),
  (err: any) => err.statusCode === 400
);

assert.throws(
  () =>
    assertValidAudioBuffer({
      buffer: badBuf,
      originalname: "fake.webm",
      mimetype: "audio/webm",
    } as any),
  (err: any) => err.statusCode === 415
);

const validFile = assertValidAudioBuffer({
  buffer: webmBuf,
  originalname: "voice.webm",
  mimetype: "audio/webm",
} as any);
assert.equal(validFile.originalname, "voice.webm");

console.log("✅ assistantVoiceGateway.test.ts passed all assertions");

