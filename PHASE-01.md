# CARTRIDGE GENESIS 0000

Phase 1 is an interactive design review of the first CARTRIDGE housing. It runs from the `genesis/` entry and shares the approved model with the Phase 2 homepage.

## Run the preview

Use Node.js 20.19+ or 22.12+ with npm.

```sh
npm ci
npm run dev:genesis
```

Open [the local preview](http://127.0.0.1:46344/). The WebGL preview has no environment variables or runtime network dependencies.

```sh
npm run build:genesis
npm run preview:genesis
```

Stop the development server before starting the build preview, since both use the same port.

## Inspect the model

- Drag to orbit in any direction. Scroll, pinch, or use the zoom controls to change the distance. With the view focused, the arrow keys rotate, `+` and `-` zoom, and `Home` resets the camera.
- Choose a 3/4, front, side, or back view. Select **Assembled**, **Exploded**, or **Transparent** independently of the camera angle.
- Choose a component to open the assembly and select its marker. The front and rear housings, circuit board, program memory, contact connector, and fasteners are six separate moving groups.
- `genesis/cartridge-model.js` owns the cartridge mesh and assembly poses. `genesis/artwork.js` draws the original markings and circuit artwork. `genesis/viewer.js` owns the preview scene and input.

## Source provenance

- [Interactive Product Showcase](https://github.com/NachoTorresRD/interactive-product-showcase/tree/90204be1874562f08ceb93368548f0988a057832) by Nacho Torres, revision `90204be`. The original [MIT license](LICENSE) is in this checkout.
- [Interactive Game Boy](https://github.com/Snokke/game-boy-challenge/tree/fef5a726715c5c6e29aa44c80f2753c044bed3cd) by Andrii Babintsev, revision `fef5a72`. Its local checkout is a separate reference. The project publishes an MIT license for its software and lists the third-party marks in its README.
- The preview uses Three.js 0.160.0 and Vite 7.3.8, both under their included MIT licenses. The model and its prints are built in code.
