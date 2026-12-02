// Three scene setup adapted from Interactive Game Boy — src/core/base-scene.ts and src/scene/scene3d.ts (MIT).
import * as THREE from 'three';
import TWEEN from 'three/addons/libs/tween.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createStudioReflections, disposeScene } from '../genesis/scene-resources.js';
import GameBoyScene from './scene/game-boy-scene.js';

export default class Scene3D {
  constructor({ canvas, lcd, labels, events, reduced }) {
    this.canvas = canvas;
    this.labels = labels;
    this.clock = { time: 0, tweens: new TWEEN.Group(), reduced };
    this.coarse = matchMedia('(pointer: coarse)').matches;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.5, 70);
    this.camera.position.set(0, 0, 6);
    this.scene.add(this.camera);
    this.gameBoyScene = new GameBoyScene({ canvas, camera: this.camera, lcd, clock: this.clock, events });
    this.scene.add(this.gameBoyScene);
  }

  initRenderer() {
    const attributes = { antialias: true, alpha: false, powerPreference: 'high-performance' };
    const context = this.canvas.getContext('webgl2', attributes) || this.canvas.getContext('webgl', attributes);
    if (!context) return false;
    try {
      const renderer = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, context, ...attributes });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.shadowMap.enabled = !this.coarse;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.reflections = createStudioReflections(renderer);
      this.scene.environment = this.reflections.texture;
      this.initLights();
      if (!this.coarse) this.initOutlinePass();
      return true;
    } catch (error) {
      this.disableRenderer();
      console.warn('Arcade is using the LCD view.', error);
      return false;
    }
  }

  initLights() {
    const key = this.key = new THREE.DirectionalLight(0xfff2d9, 2.25);
    key.position.set(-3.8, 5.2, 7);
    key.castShadow = !this.coarse;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -5.4, right: 4.7, top: 4.2, bottom: -3.5, far: 16 });
    key.shadow.normalBias = 0.015;
    key.shadow.bias = -0.0004;
    const fill = new THREE.DirectionalLight(0xc9dfde, 0.80);
    fill.position.set(4.5, 0.8, 5);
    const rim = new THREE.DirectionalLight(0xffb889, 1.95);
    rim.position.set(2.6, 3.6, -4.4);
    this.scene.add(key, fill, rim, new THREE.HemisphereLight(0xeadfca, 0x6c5545, 0.48));
  }

  initOutlinePass() {
    const size = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(size);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.outline = new OutlinePass(size, this.scene, this.camera);
    this.outline.visibleEdgeColor.set(0xf7a861);
    this.outline.hiddenEdgeColor.set(0x503429);
    this.outline.edgeGlow = 0.32;
    this.outline.edgeStrength = 2.7;
    this.outline.edgeThickness = 0.85;
    this.composer.addPass(this.outline);
    this.output = new OutputPass();
    this.composer.addPass(this.output);
  }

  get controls() { return this.gameBoyScene.gameBoyController; }
  get slot() { return this.gameBoyScene.cartridges; }
  get cameraController() { return this.gameBoyScene.cameraController; }

  resize(width, height, immediate = false) {
    if (width < 1 || height < 1) return;
    this.gameBoyScene.resize(width, height, immediate);
    if (!this.renderer) return;
    const pixelRatio = Math.min(devicePixelRatio || 1, this.coarse ? 1.32 : 1.45);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.composer?.setPixelRatio(pixelRatio);
    this.composer?.setSize(width, height);
    this.scene.updateMatrixWorld(true);
  }

  draw(delta, state, in3D) {
    this.clock.time += delta * 1000;
    this.clock.tweens.update(this.clock.time);
    this.gameBoyScene.update(delta, state);
    if (!in3D || !this.renderer) return;
    this.scene.updateMatrixWorld(true);
    this.gameBoyScene.placeLabels(this.labels);
    const outlineTarget = this.controls.checkToGlow();
    if (outlineTarget && this.outline) {
      this.outline.selectedObjects = [outlineTarget];
      this.composer.render(delta);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  disableRenderer() {
    this.outline?.dispose();
    this.outline = null;
    this.output?.dispose();
    this.output = null;
    this.composer?.dispose();
    this.composer = null;
    this.reflections?.dispose();
    this.reflections = null;
    this.scene.environment = null;
    this.key?.shadow.map?.dispose();
    this.renderer?.dispose();
    this.renderer = null;
  }

  dispose() {
    this.clock.tweens.removeAll();
    disposeScene(this.scene);
    this.disableRenderer();
  }
}
