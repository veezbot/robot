# VeezBot Robot

Drive your robot from any browser: live video, sound and real-time control. **[veezbot.com](https://veezbot.com)**

Install this app on the machine next to your robot, add it to your account on veezbot.com with the code it shows, and
anyone you invite can drive it.

## Install

Nothing to copy: on its first start the robot creates its own identity (a key that never leaves it) and shows a code
and a link in its logs. Open the link, or enter the code on [veezbot.com](https://veezbot.com) (Robots → Add a robot):
it comes online at once.

### Raspberry Pi

For a robot with motors, servos or lights (GPIO) and the Pi camera. Either way, the robot installs under
`/opt/veezbot`, starts on boot, shows up on veezbot.com and [updates by itself](#updates).

#### When flashing the card

Flash Raspberry Pi OS with [Raspberry Pi Imager](https://www.raspberrypi.com/software/) (set its Wi-Fi there), then, on
the card's boot partition, add to the end of `user-data`:

```yaml
runcmd:
  - curl -fsSL https://github.com/veezbot/robot/releases/latest/download/install.sh | bash
```

The Pi installs the robot on its first boot (a few minutes). To pair it, either:

- **Prepare its SD card** (no code to type, works on any network, an office's included): on veezbot.com, **Robots → Add
  a robot → Prepare its SD card** downloads `veezbot-setup.json` (a one-time key, valid 7 days; optionally the Wi-Fi and
  the camera, which stay in the file and never reach veezbot). Copy it to the card's boot partition, next to
  `veezbot.config.json` if there is one: the robot applies it when it starts, deletes it, and joins your account. The
  same file on the card of a robot already installed pairs it, or moves it to another Wi-Fi.
- **Its code**: on its page, `http://veezbot.local` from a device on the same network (which lists the other robots
  there), and in `veezbot logs`; enter it on veezbot.com.

The page also sets up the camera and the Wi-Fi. Once the robot is paired it is read-only, unless its owner set a PIN on
veezbot.com (the robot's Network tab, which also sets the Wi-Fi from anywhere; the camera is on its Hardware tab):
typed on the page, it unlocks it for 30 minutes, also through the robot's hotspot.

#### On a running Pi

```bash
curl -fsSL https://github.com/veezbot/robot/releases/latest/download/install.sh | sudo bash
```

Run it again to repair an install: the robot keeps its identity and config. Lost or given away? **Revoke** its identity
on veezbot.com (the robot's General tab): it disconnects and shows a new code to pair it again.

Moved away from its Wi-Fi, or the Wi-Fi changed? A minute after boot without a network, the robot opens its own open
network, `veezbot-XXXX`: join it from a phone, its page opens on its own and lists the networks to choose from; the Pi
then joins yours. Through that hotspot only the Wi-Fi can be set, for 15 minutes after it starts (restart the Pi to
reopen it), or anything with the page's PIN; unused, it steps aside every 5 minutes to try the known networks again. (A first install needs the
Wi-Fi set in Raspberry Pi Imager: the robot isn't there yet to open its hotspot.)

| On the Pi | |
|---|---|
| `veezbot status` / `logs` / `version` | Service and robot status (config, identity, last connection), live logs (the pairing code), installed version |
| `sudo veezbot update [x.y.z]` | Install a release now, without waiting for the automatic update |
| `veezbot config get` / `camera get` / `wifi list` / `pin get` | The local config as it stands, or one part of it (camera passwords masked, Wi-Fi networks by name), also readable from veezbot.com on request |
| `sudo veezbot config set --rtsp-url … --onvif …` | Change the local config (applied on the next start) |
| `sudo veezbot wifi scan` / `wifi add --ssid … --password …` / `wifi remove --name …` | Networks in range, add one (joined when in range), forget a saved one (never the one in use) |
| `veezbot help` / `veezbot <command> --help` | Every command and its options; `--json` on any of them for scripts |

#### Maintenance

Takes a paired robot back without its account: its page then offers everything again, a new identity (to pair it
again) and a factory reset included. Like WPS, a trigger opens a 2 minute window: the first device to press **Take
control** on the page gets it, the others stay read-only, until it leaves (or 30 minutes without using the page). The
triggers prove someone is at the robot:

- **Jumper**: GPIO 26 to GND, header pins 37 and 39 (inner row, the last two pins at the USB ports' end): in place at
  boot, or held 3 s while running (a screwdriver's tip will do). Left in place it opens nothing more until it is removed
  and held again, but it opens a window at every start: the page and veezbot.com remind you to remove it.
- **SD card**: an empty file named `veezbot-maintenance` next to `veezbot.config.json`, removed once read.

```
 pin 37  GPIO 26  o o  pin 38
 pin 39  GND      o o  pin 40     <- end of the header next to the USB ports
```

GPIO 26 is never driven, whatever the robot's config. A HAT that uses it: `sudo veezbot config set --maintenance-jumper off`.

### Docker

For an IP camera alone (video, sound, pan / tilt / zoom; no GPIO), from any Linux machine: a NAS, a server, the
Frigate box.

Get the [`docker-compose.yml`](docker/docker-compose.yml) of the latest release:

```bash
curl -fsSLO https://github.com/veezbot/robot/releases/latest/download/docker-compose.yml
# fill in your camera (ONVIF_URL or RTSP_URL, see IP camera), then:
docker compose up -d --build    # the first build takes a few minutes
docker compose logs robot       # its pairing link, code and QR (or its page: http://<this machine>:4320)
```

Follow the link (or enter the code on veezbot.com, **Robots → Add a robot**): the robot is paired and connects at
once. Its identity is a key generated in the `veezbot` volume: `docker compose down && up` keeps it paired, deleting
the volume pairs it again. To set the key yourself (provisioning several robots), give a 64-hex-character
`IDENTITY_KEY`; the robot then pairs once with that key like any other.

The robot [updates by itself](#updates) like a Pi, the container keeps running. Logs:
`docker compose exec robot /opt/veezbot/current/veezbot logs`. [Maintenance](#maintenance): `MAINTENANCE: "1"` in the
compose file (no jumper in a container).

## IP camera

Tell the robot where the camera is, then pick **RTSP** as the video and / or audio source in the robot's settings on
veezbot.com.

On a Pi: `sudo veezbot config set --onvif … --rtsp-url …`, or edit `veezbot.config.json` (`/boot`, or the SD card's
boot partition from a PC).

| | Pi: `veezbot.config.json` | Docker: `docker-compose.yml` |
|---|---|---|
| ONVIF camera: stream + pan / tilt / zoom | `"onvif": "http://user:password@host:port"` | `ONVIF_URL` |
| Stream only: a camera without ONVIF, a Frigate / go2rtc restream | `"rtspUrl": "rtsp://user:password@host:554/stream"` | `RTSP_URL` |

Set both to stream from a restream and keep pan / tilt / zoom. The credentials stay on the robot, never on
veezbot.com.

## Updates

veezbot.com keeps the robot up to date by itself while it sleeps, or right away with **Update now**. If a new version
never connects, the robot goes back to the previous one and you are notified. Turn automatic updates off in the
robot's settings.

## Development

The Pi to deploy to goes in this repo's `scripts/.env` (`PI_USER`, `PI_HOST`, `PI_DIR`); once, here:
`pnpm setup:ssh-key` installs a dedicated SSH key on it (asks its password once). Then, from the `workspace` repo:

| Command | |
|---|---|
| `pnpm dev:robot:remote [dev\|stg\|prd]` | Build on save and run it on the Pi, against your local server or that env |
| `pnpm pi:release [dev\|stg\|prd]` | Put the Pi back on its installed release |
| `pnpm pi:mode` | Show whether the Pi runs the dev build or the release |
| `porlocal run robot` | A mock robot (no hardware, no video) on the local server |

Releases (maintainers): `pnpm ci-scripts release robot` tags `robot@x.y.z` and publishes the GitHub release
(`robot.tar.gz`, `install.sh`, the `veezbot` CLI and its Node part `cli.js`).
