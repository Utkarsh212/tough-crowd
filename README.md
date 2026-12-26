# Tough Crowd

You are the whole audience of a very nervous cartoon comedian, and he can see your face.

| You | Gus |
|---|---|
| Laugh or smile | Gets braver, and tells more jokes like that one |
| Keep a straight face | Sweats, shakes, apologises |
| Look away | Stops the joke, wins you back, starts it again |
| Leave | Performs for your chair, and ends the show if you stay away |

**[Watch the demo (1 min 44 s)](https://youtu.be/X8gBHQ-7xog)**

At the end, *The Morning Heckler* prints a review of the show, with your favourite joke.

Your reactions are read live with the [Presage SmartSpectra SDK](https://github.com/Presage-Security/SmartSpectra).
The jokes are scripted, and Gus's voice was recorded in advance with an AI voice. No AI service is used while playing.

## Run it

You need Node 24, and Windows x64, an Apple Silicon Mac or Linux (glibc 2.35 or newer). So far it has been tested only
on Windows 11.

```
npm install
npm start
```

**Try it without a camera** works straight away, with no key. Hold 1 to laugh, 2 to smile, 3 to look away, 4 to leave.

To play with your face:

1. Create an API key at [physiology.presagetech.com](https://physiology.presagetech.com/auth/register).
2. Copy `.env.example` to `.env` and paste the key after `PRESAGE_API_KEY=`.
3. `npm start`, then **Play with my camera**.

### No webcam? Use your phone

Choose **Use my phone** in the camera list and scan the QR code with a phone on the same Wi-Fi. The phone warns that the
connection is not private, because the app makes its own certificate; check that the address matches, then continue. Video
goes directly from the phone to the computer. Stand the phone next to the screen, upright or sideways, and look at the
screen. An upright picture is cropped to a square that slowly follows your face.
Tested with an iPhone.

### Windows says the SDK is blocked (Smart App Control)

Smart App Control can block the SDK's unsigned files. Instead of turning that protection off, you can run the SDK inside WSL:

1. Install Ubuntu 24.04 in WSL, with the name `Ubuntu`.
2. In Ubuntu, unpack Node 24 for Linux x64 from [nodejs.org](https://nodejs.org) into `~/tough-crowd-node`.
3. In Windows, run `npm run start:wsl`.

The window and camera stay in Windows. Frames and readings pass through the `wsl.exe` pipe, so no network port is opened.

## How it reads you

- Only face metrics are requested: expression and face landmarks are used. No pulse or breathing. SDK telemetry is off.
- Before each show Gus asks for a relaxed face, then a smile. That sets the limits for this player and this camera angle.
- **Smile and laugh** come from the "happy" score, **looking away** from how far the nose sits from the middle of the face, and
  **leaving** from one second without a face.
- Talking was dropped. In our own test it was caught only 40% of the time, almost 4 seconds late.

Measured on one person in one scan (640x360, about 29 frames a second), so treat it as an example, not a benchmark:

| | Result |
|---|---|
| Happy score: relaxed, smile, laugh | under 1, about 46, over 99 |
| Smiling caught / false alarms | 93% / 0% |
| Looking away caught / false alarms | 100% / 0% |
| Typical SDK delay | 56 ms |

## Privacy

- The game asks before it uses the camera. It never uses the microphone.
- Video is processed on your computer and is not saved. The game keeps readings in memory for a few seconds and writes no files.
- The SDK contacts Presage to check the key and usage, pair the device and download its face model.
- Gus's lines are sound files that come with the game. If one is missing, a voice installed on your computer reads it.
- The separate measuring tool (`npm run signal-test`) does save a file of scores and timings in `signal-logs/`, without images.
  Delete the folder whenever you like.

This is a game. It is not a medical or emotion-diagnosis tool.

## For developers

| Command | What it does |
|---|---|
| `npm test` | Tests for the show, the face reader, the measuring tool and the WSL pipe |
| `npm run start:sim` | The camera route with made-up scores. Needs WSL, uses no Presage credits |
| `npm run signal-test` | The measuring tool: 11 steps, about 75 seconds. Uses credits |

`game/script.js` has the jokes, `game/engine.js` the rules of the show, `game/signals.js` the face reading,
`game/comedian.js` the drawing, `voice/` Gus's recorded lines, `phone/` the phone camera and `wsl/` the WSL route.

After changing a line in `game/script.js`, record it with `voice/make-voice.mjs`; the steps are at the top of that file.
`npm test` tells you if a recording is missing.

## Credits

- Face readings: [Presage SmartSpectra SDK](https://github.com/Presage-Security/SmartSpectra).
- Gus's voice: made with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0), voice `am_puck`, through
  [kokoro-js](https://www.npmjs.com/package/kokoro-js).

## Licence

This project's own code, drawings and jokes are under the [MIT licence](LICENSE). The SmartSpectra SDK and the other packages that
`npm install` downloads have their own licences.
