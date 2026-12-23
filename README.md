# 틔움 Tium

A mobile web app that puts an AI plant friend in your room. Describe a plant and get a 3D model, scan your room to find a good spot for it, and grow it by walking.

**Try it:** https://seeun59.github.io/tium/ (best on a phone)

![Tium screens](docs/screens.jpg)

## What it does

| Screen | How it works |
|---|---|
| **Create a plant** | Reads colour, leaf shape, flower, pot, size and glow words from a Korean or English prompt and builds a 3D plant with Three.js, on the device |
| **Scan a room** | Takes a camera shot or photo, then estimates light, colour mood, light direction and the floor line from the pixels, and recommends a spot |
| **Place it** | Drag and resize on the photo with perspective scaling and undo, then save the picture |
| **AR** | Places the 3D plant on a real floor with WebXR hit testing (Android Chrome with ARCore) |
| **Talk to 틔우미** | Answers change with the weather, step count and time of day. Three scenarios: a normal day, goal reached, and a low-energy day |
| **Walk and grow** | Counts steps with the motion sensor while the screen is open, or takes a number you type. Rewards level up plants or sprout a rare one |

Everything above runs without an account, a server or an API key. If you add your own Gemini API key in Settings, chat, room analysis and plant images can use Gemini instead.

## Notes

- Plants, steps, chat and photos stay in the browser's local storage. The optional weather card sends a location rounded to about 1 km to Open-Meteo. Gemini features send the chat or photo to Google only after you add a key.
- Room light is estimated from the photo's brightness, so exposure affects it.
- iPhone browsers do not support WebXR AR. Use photo placement there.
- 틔우미 is not a counsellor. If a message suggests a crisis, the app stops the role-play and shows Korean crisis lines.

## Run it locally

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

## Code

```
index.html, style.css   app shell
js/app.js               screens and saved data
js/plant3d.js           prompt to 3D plant, viewer, thumbnails
js/room.js              room photo analysis and grid
js/ar.js                WebXR placement
js/chat.js              offline conversation
js/gemini.js            optional Gemini calls
vendor/three.js         Three.js 0.188 (MIT)
```

`analysis.html`, `chatbot.html` and `plant-gen.html` are redirects that keep older links working, including `chatbot.html?steps=6500`.
