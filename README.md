# AURA COURT — Arcade Dodgeball

A retro pixel-art arcade dodgeball game built with zero build tools so it deploys straight to **GitHub Pages** and supports **Online P2P (Room Codes)**, **Local 2P**, and **VS AI**.

## Features
- **4v4 Infield & Outfield Court Rules**:
  - **4 Infielders** per team with individual HP bars. Knock out all 4 opposing infielders to win!
  - **3 Outfielders** per team stationed along the enemy's sidelines & baseline — they snag loose balls, receive passes, and launch pincer attacks from behind.
  - **Up to 8 Human Players Online (4v4)**: Each human controls their own dedicated infield character (`P1`–`P8`), and any empty slots automatically fill with AI!
  - **Mirrored Perspective**: All Red Team players online automatically get a mirrored Left→Right view so everyone uses the same `S → D → W + Left Click` special combo!
- **Skill-Based Catching & Combo Specials**:
  - **Perfect Catch**: Tap Throw/Catch right before impact to catch even Special Throws with 0 damage and `+35 Aura`.
  - **Combined Catch**: Stand close to a teammate while catching a Special Throw to link up and absorb heavy shots (`+45 Aura`).
  - **Earned Aura (No Pass Farming)**: Aura is earned only from combat — catching throws, landing hits, or taking hits. Passing is strictly for tactical positioning and pincer setups.
  - **Combo Input Specials** (`50 Aura`, or `100 Aura` for **MAX POWER**):
    - Execute **Dash → Jump → Throw** (mid-air) **OR** **Forward, Forward + Throw** (quick double-tap toward the opponent + Throw).
  - **12 Unique Fighters & Signature Shots**:
    - **KAI** (*Striker*) — **Meteor Shot**: Blazing power cannon with heavy knockback.
    - **ZANE** (*Trickster*) — **Boomerang Snap**: Curves around defenders and snaps back for a second pass.
    - **RAIZO** (*Curve Ace*) — **Crimson Curve**: Mid-air curve that bends sharply and dives like a heavy spike.
    - **SORA** (*Speedster*) — **Volt Zigzag**: High-speed lightning zig-zag shot that briefly stuns on hit.
    - **MIRA** (*Mirage*) — **Triple Mirage**: Splits into 3 glowing spheres (1 real + 2 decoys).
    - **GAIUS** (*Anchor*) — **Quake Drop**: Hovers above the target then slams down with an AoE shockwave.
    - **NOVA** (*Sniper*) — **Warp Blink**: Phase-blinks forward mid-flight to beat early catches.
    - **BLAZE** (*Brawler*) — **Solar Flare**: Molten shot that explodes into fiery splash damage.
    - **FROST** (*Controller*) — **Glacier Lock**: Icy blast that chills targets, halving their speed for 3 seconds.
    - **VEX** (*Tactician*) — **Ricochet Pin**: Banks sharply off the sideline to strike from the flank.
    - **LYRA** (*Acrobat*) — **Orbit Spiral**: Corkscrew helix shot with deceptive vertical & lateral weave.
    - **TITAN** (*Fortress*) — **Gravity Vortex**: Heavy gravity orb that pulls nearby foes into its path.
- **Play With Friends**:
  - **Online P2P + Live Snake Draft**: Create a 4-letter room code, draft 3 unique fighters each in an alternating snake draft (`1-2-2-1`), and battle on mirrored left-to-right screens (WebRTC via PeerJS — no backend server needed).
  - **Local 2P**: Shared keyboard or Gamepad API support.
  - **VS AI**: 3 difficulty levels (*Rookie*, *Pro*, *Master*).

## Controls

| Action | Player 1 (Mouse + 1-Hand Keyboard) | Player 2 (Red — Local) |
| :--- | :--- | :--- |
| **Move** | `W A S D` | `Arrow Keys` |
| **Jump** | `Space` | `N` or `Numpad 2` |
| **Dash** | `Left Shift` | `Right Shift` |
| **Throw / Pass / Catch** | `Left Click` (aim with mouse — hit a teammate to pass; face incoming ball to catch!) | `M` or `Numpad 1` |
| **Switch Defender** | `Q` or `E` | `.` or `Numpad 0` |
| **Special Move (50 Aura)** | `S → D → W + Left Click` (mirrored online so both players use `S → D → W`) | `↓ → ← → ↑ + M` |

## Deploy to GitHub Pages (2 Minutes)
Because this project uses standard ES Modules with no build step:
1. Create a new GitHub repository and upload all files in this folder (`index.html`, `styles.css`, `src/`, `README.md`).
2. Go to **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment → Source**, select **Deploy from a branch**, pick `main` and `/ (root)`, then click **Save**.
4. Share your `https://<your-username>.github.io/<repo-name>/` link with friends and click **ONLINE P2P** to play!
