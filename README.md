# CARTRIDGE

CARTRIDGE is a playable token launchpad with a six-chapter showcase, the Arcade, Studio, a public cartridge library, and product documentation. Studio cartridges can enter a separate Solana Mainnet launch and publishing flow when online storage is configured.

## Run locally

Use Node.js 22.13+ and npm.

```sh
npm ci
npm run dev
```

Open [the homepage](http://127.0.0.1:46345/), [Studio](http://127.0.0.1:46345/studio/), [the Arcade](http://127.0.0.1:46345/arcade/), [the Library](http://127.0.0.1:46345/library/), [Docs](http://127.0.0.1:46345/docs/), or [the independent model preview](http://127.0.0.1:46345/genesis/). Building and playing cartridges works without a wallet or environment variables. By default, the launch preview stores wallet-verified files in a local SQLite database and disables transaction approval.

```sh
npm run build
npm run preview
```

The build writes the pages to `dist-home/`. Stop the dev server before starting the build preview, since they use the same port. The [Phase 1 notes](PHASE-01.md) cover the separately served model preview.

## Phase 2

- Six scroll chapters cover the assembled cartridge, its anatomy, its transparent housing, the Studio workflow, three cartridge editions, and the final assembly.
- The HOME collection changes the model's finish, printed cover, and edition description. Arcade includes playable versions of all three HOME editions.
- `project.js` stores the official X link and mint when available. The preview shows the CA as unreleased until a mint is configured.

## Phase 3

- Click the floating GENESIS cartridge, or press 1. The cartridge lifts, turns, and seats into the CRG–01. The console powers up once it latches. Press Start to play.
- The desktop rack shows GENESIS, PIXEL FRONTIER, ORBIT DEFENDER, OVERDRIVE, BELOW ZERO, and BREAKPOINT. On a phone, swipe the three-cartridge rack or use its arrows. Select a cartridge or press 1–6, then use Start to play.
- Use the D-pad, arrow keys, or WASD to move and duck. Press the console's A button, Space, or X to jump, and press B on the console or Z to boost. Enter is Start, C is Select, O toggles power, and E toggles the cartridge.
- Start pauses, resumes, or retries. Select exits from the pause or retry screen.
- Drag the shell to rotate, scroll or pinch to zoom, and drag the side wheel to set volume. Tap the LCD for a close-up. Use the reset icon or R to return to the standard camera. The modeled buttons also accept touch. The LCD view in Controls uses the same game state and loads automatically if WebGL is unavailable.
- GENESIS uses a fixed-step, local Canvas runner with original artwork and synthesized sound.

## Phase 4

- Create a game from the Endless Runner, Platformer, or Space Shooter template in Studio. Edit its sprites, palette, pace, difficulty, hazards, and artwork. Save a draft locally for each template.
- Playtest the current revision to enable Press cartridge. The press saves a playable package in the browser and provides a `.cartridge.json` download.
- Select Insert in Arcade to load the package into the CRG–01. You can also reopen a saved game from Controls → My cartridges. To move a package to a different browser, import its file in Studio's My cartridges.
- The export contains the normalized game settings, cover image, and manifest with version, runtime, timestamp, and SHA-256. The hash covers the UTF-8 JSON object with `runtimeId`, `game`, and `coverImage` in that order. The `cartridge://` URI identifies the game inside the local package. Studio and Arcade verify the same format. Publishing associates the verified creator wallet with the original package in the release record.
- Studio and Arcade share the controlled `cartridge.canvas.v1` runtime. Packages use CARTRIDGE JSON. TIC-80 uses its own binary cartridge format. [TIC-80 cartridge format specification](https://github.com/nesbox/TIC-80/wiki/.tic-File-Format)

## Phase 5

1. In Studio, playtest the current revision and press a cartridge. Choose **Launch token** in the press dialog or the cartridge library. Imported cartridges must pass the same package and SHA-256 checks.
2. Connect Phantom, Solflare, or a Wallet Standard wallet that supports Solana Mainnet message and transaction signing. A message signature proves address ownership for saving and recovering releases. It carries no transaction fee.
3. Review the token name, symbol, description, artwork, website, and X link. The optional initial buy starts at 0 SOL. Select **Review transaction** for the network fee, estimated account costs, and wallet debit. Select **Confirm & launch** to review and sign the quoted transaction with the connected wallet.
4. After Solana finalizes the mint transaction, select **Publish cartridge**. The public release at `/cartridge/<release-id>` includes the original package, creator address, mint, and transaction link. Visitors can play on the detail page or in the Arcade without a wallet. A shareable link requires the site and its API to be served at a reachable origin.

### Online storage and launch settings

- Apply [the schema](server/supabase.sql) to a dedicated Supabase project. The server stores the original package, version, content hash, verified creator, and release state in Postgres. The public `crg-assets` bucket serves the token image and metadata. The release API serves the playable package only after publication.
- Copy [the environment template](.env.example) to `.env.local` in the project directory. Set `CARTRIDGE_SUPABASE_URL`, the server-only `CARTRIDGE_SUPABASE_SECRET_KEY`, and a stable, randomly generated `CARTRIDGE_SESSION_SECRET` of at least 32 characters. Set `CARTRIDGE_APP_ORIGIN` to `http://127.0.0.1:46345` for local review. Use the site's HTTPS origin if it is later hosted. Keep both secrets on the server.
- `CARTRIDGE_SOLANA_RPC_URL` accepts an HTTPS Mainnet RPC endpoint. Keep `CARTRIDGE_ENABLE_MAINNET_LAUNCH=0` during storage and wallet checks. Set it to `1` only when enabling real wallet-approved issuance. Restart the server after a settings change. `/api/phase5/config` reports whether Mainnet and online storage are reachable.

### Protocol, fees, and recovery

- CARTRIDGE builds Pump's `create_v2` instruction with the official `@pump-fun/pump-sdk` at version 4.3.1. A positive buy amount adds `buy_exact_quote_in_v3` to that same transaction, with a minimum output of 99% of the current estimate. Network fees and Solana account costs are estimated using Mainnet RPC. The Pump creation fee is currently 0 SOL. The optional buy budget includes applicable trade fees. [Pump creation instructions](https://github.com/pump-fun/pump-public-docs/blob/main/docs/instructions/COIN_CREATION.md) · [Pump trade instructions](https://github.com/pump-fun/pump-public-docs/blob/main/docs/instructions/TRADE_V3.md) · [Pump fee schedule](https://pump.fun/docs/fees)
- The server saves the pending release and transaction signature before submission. If confirmation or publishing is interrupted, reconnect the same wallet, choose **Find saved releases**, and open the previous attempt. **Check chain status** looks up the recorded signature. **Resend same transaction** uses the exact bytes already signed by the wallet. After mint finality, retry **Publish cartridge** without creating a new mint.
- The Solana transaction establishes the mint and recorded creator. The relationship between the mint and the verified playable package is stored in the CARTRIDGE database. The public page shows the package hash and the original Solana transaction separately.

## Phases 6 and 7

- **Library** loads published, chain-confirmed releases from the existing registry. Search by game, creator, cartridge number, symbol, or mint. Filter by game type and sort by publication date. The official GENESIS game is available at `/cartridge/genesis`.
- **Cartridge details** show the original 3D cartridge model, playable hardware controls, token and explorer links, and the verified package hash. The version history records the published snapshot for that content-addressed cartridge. A package with changed content has a new cartridge number. Earlier `/cartridge/?release=<release-id>` links continue to work.
- **Docs** covers Studio, Arcade controls, the exported file and hash, wallet authorization, fees, recovery, and local setup. The source and its third-party license texts are included.
- **Pre-release checks** run `npm run build` and open the built site on desktop and mobile. Use **Play game** in the Library and on a detail page, press a new Studio cartridge and insert it in the Arcade, and check wallet connection and recovery before approving any Mainnet transaction.

## Credits

The homepage adapts [Interactive Product Showcase](https://github.com/NachoTorresRD/interactive-product-showcase/tree/90204be1874562f08ceb93368548f0988a057832) by Nacho Torres. Its scroll choreography, lighting, projected annotations, and editorial layout are the basis of the CARTRIDGE showcase. See the [upstream MIT license](LICENSE) and [Three.js license](genesis/public/licenses/three.txt).

The Arcade directly adapts the Three.js scene, raycaster, pointer controller, camera, hardware and cartridge classes from Andrii Babintsev's [Interactive Game Boy](https://github.com/Snokke/game-boy-challenge/tree/fef5a726715c5c6e29aa44c80f2753c044bed3cd). The adapted code runs from `arcade/scene/` and `arcade/console-view.js`. CRG–01 and the cartridge art use CARTRIDGE geometry and finishes. The reference's baked lighting is replaced with shadows and reflections calculated for these meshes. The existing GENESIS engine draws through a canvas texture in the original scene structure. See the [upstream MIT license](genesis/public/licenses/interactive-game-boy.txt).
