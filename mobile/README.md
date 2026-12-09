# Tap2Explain for iPhone

This is the iPhone app for the same Tap2Explain backend the web UI uses. It uploads a photo or PDF, opens rhyme books, and speaks a tap in kids mode.

The phone cannot use `127.0.0.1`. That address is the phone itself. Point the app at your Mac’s Wi‑Fi address, and start the server so it accepts connections from the network.

## One-time setup

Xcode is required to install the app on an iPhone. Install it from the App Store, then:

```bash
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
sudo xcodebuild -runFirstLaunch
```

On the iPhone: Settings → Privacy & Security → Developer Mode → on. Plug the phone in, tap Trust, and unlock it.

## Run

In one terminal, from the repo:

```bash
cd backend
source venv/bin/activate
uvicorn main:app --host 0.0.0.0 --port 8000
```

Find the Mac’s address (use the Wi‑Fi interface the phone is on):

```bash
ipconfig getifaddr en0
```

In another terminal:

```bash
cd mobile
flutter run
```

Pick your iPhone when Flutter asks. The first launch needs a signing team: if the build stops on signing, open `mobile/ios/Runner.xcworkspace` in Xcode, select the Runner target, and choose your Apple ID under Signing & Capabilities.

In the app, tap the server icon and enter:

```text
http://YOUR_MAC_IP:8000
```

Example: `http://192.168.1.20:8000`. Leave off a trailing slash. The phone and the Mac have to be on the same Wi‑Fi, and the Mac firewall has to allow incoming connections on port 8000.

## What you can do

- Upload a JPG, PNG, or PDF from Photos, the camera, or Files.
- Turn on kids mode (the switch in the top bar, or in the menu) and open a rhyme book.
- Tap a word or picture. The app asks the server for neighbors and an explanation, and in kids mode it reads them aloud.
- Pinch to zoom when the words are small.

Rhymes come from the dataset. If the list is empty, build it on the computer:

```bash
python research/build_dataset.py
```
