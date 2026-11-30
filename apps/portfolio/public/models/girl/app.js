/* __V3D_TEMPLATE__ - template-based file; delete this line to prevent this file from being updated */
'use strict';

function getParentTargetOrigin() {
    const origin = window.location && window.location.origin;
    return origin && origin !== 'null' ? origin : '*';
}

function postToParent(payload) {
    if (window.parent && window.parent !== window) {
        window.parent.postMessage(payload, getParentTargetOrigin());
    }
}

let sceneReady = false;
let pendingRenderMode = 'rendered';
let applyRenderModeFn = null;

window.addEventListener('message', (event) => {
    const expectedOrigin = window.location && window.location.origin;
    if (expectedOrigin && expectedOrigin !== 'null' && event.origin !== expectedOrigin) {
        return;
    }
    const data = event.data;
    if (!data || typeof data.type !== 'string') return;
    if (data.type === 'v3d:ping' && sceneReady) {
        postToParent({ type: 'v3d:ready' });
    } else if (
        data.type === 'v3d:setMode' &&
        (data.mode === 'rendered' || data.mode === 'mesh' || data.mode === 'wireframe')
    ) {
        pendingRenderMode = data.mode;
        if (applyRenderModeFn) {
            applyRenderModeFn(pendingRenderMode);
        }
    }
});

window.addEventListener('load', async e => {
    const params = v3d.AppUtils.getPageParams();
    createApp({
        containerId: 'v3d-container',
        fsButtonId: 'fullscreen-button',
        sceneURL: params.load || '/models/girl/girl.gltf',
        logicURL: params.logic,
    });
});

function setupLookAtCursor(app) {
    const camera = app.camera;
    const scene = app.scene;
    const eyeL = scene.getObjectByName('Armature_Eye.L');
    const eyeR = scene.getObjectByName('Armature_Eye.R');
    const neck = scene.getObjectByName('Armature_midNeck');

    function screenToDegrees(value, screenPos, screenLength, minDegrees, maxDegrees) {
        const xNorm = (value - screenPos) / screenLength;
        const angleDeg = minDegrees + xNorm * (maxDegrees - minDegrees);
        const angleRad = angleDeg * (Math.PI / 180);
        return angleRad;
    }

    function lookAtCursor(eye, x, y, rect) {
        if (!eye || !rect.width || !rect.height) return;
        const nx = ((x - rect.left) / rect.width) * 2 - 1;
        const ny = -(((y + rect.width / 2) - rect.top) / rect.height) * 2 + 1;

        const target = new v3d.Vector3(-nx, -ny, 0.9);
        target.unproject(camera);

        target.z *= -1;

        eye.lookAt(target);
    }

    window.addEventListener("message", (event) => {
        const expectedOrigin = window.location && window.location.origin;
        if (expectedOrigin && expectedOrigin !== 'null' && event.origin !== expectedOrigin) {
            return;
        }

        const data = event.data;
        if (!data || data.type !== 'pointermove') return;

        const rect = app.renderer.domElement.getBoundingClientRect();
        if (!rect.width || !rect.height) return;

        const rawX = Number(data.x);
        const rawY = Number(data.y);
        if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return;

        const x = Math.max(rect.left, Math.min(rect.left + rect.width, rawX));
        const y = Math.max(rect.top, Math.min(rect.top + rect.height, rawY));

        if (neck) {
            neck.rotation.z = -screenToDegrees(x, rect.left, rect.width, -45, 30);
            neck.rotation.x = screenToDegrees(y, rect.top, rect.height, -30, 5);
        }
        lookAtCursor(eyeL, x, y, rect);
        lookAtCursor(eyeR, x, y, rect);
        app.scene.updateMatrixWorld(true);
    });
}

function setupRenderModes(app) {
    const originalMaterials = new Map();
    app.scene.traverse((obj) => {
        if (obj.isMesh && obj.material) {
            originalMaterials.set(
                obj,
                Array.isArray(obj.material) ? obj.material.slice() : obj.material
            );
        }
    });

    function getEnvMap() {
        return (
            (app.scene.worldEnvMapProbe &&
                app.scene.worldEnvMapProbe.renderTarget &&
                app.scene.worldEnvMapProbe.renderTarget.texture) ||
            app.scene.environment ||
            null
        );
    }

    const meshClayMat = new v3d.MeshStandardMaterial({
        color: 0xc9c9d0,
        roughness: 0.78,
        metalness: 0.06,
        flatShading: true,
        side: v3d.DoubleSide,
        envMapIntensity: 0.65,
    });
    const meshPupilMat = new v3d.MeshStandardMaterial({
        color: 0x383844,
        roughness: 0.55,
        metalness: 0.05,
        flatShading: true,
        side: v3d.DoubleSide,
        envMapIntensity: 0.5,
    });
    const meshLensMat = new v3d.MeshStandardMaterial({
        color: 0xd4d4dc,
        roughness: 0.18,
        metalness: 0.08,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        side: v3d.DoubleSide,
        envMapIntensity: 0.5,
    });

    const wireMainMat = new v3d.MeshBasicMaterial({
        color: 0xe4e4ea,
        wireframe: true,
        transparent: true,
        opacity: 0.78,
    });
    const wirePupilMat = new v3d.MeshBasicMaterial({
        color: 0xffffff,
        wireframe: true,
        transparent: true,
        opacity: 0.95,
    });
    const wireLensMat = new v3d.MeshBasicMaterial({
        color: 0x8e8e96,
        wireframe: true,
        transparent: true,
        opacity: 0.28,
    });

    function mapMaterialForMode(origMat, mode) {
        if (mode === 'rendered') return origMat;
        const name = (origMat && origMat.name ? origMat.name : '').toLowerCase();
        const isLens = name === 'lenses' || Boolean(origMat && origMat.transparent);
        const isPupil = name === 'pupil';

        if (mode === 'mesh') {
            if (isLens) return meshLensMat;
            if (isPupil) return meshPupilMat;
            return meshClayMat;
        }

        if (isLens) return wireLensMat;
        if (isPupil) return wirePupilMat;
        return wireMainMat;
    }

    function applyRenderMode(mode) {
        if (mode === 'mesh') {
            const envMap = getEnvMap();
            if (meshClayMat.envMap !== envMap) {
                meshClayMat.envMap = envMap;
                meshClayMat.needsUpdate = true;
                meshPupilMat.envMap = envMap;
                meshPupilMat.needsUpdate = true;
                meshLensMat.envMap = envMap;
                meshLensMat.needsUpdate = true;
            }
        }

        originalMaterials.forEach((orig, obj) => {
            if (mode === 'rendered') {
                obj.material = Array.isArray(orig) ? orig.slice() : orig;
            } else if (Array.isArray(orig)) {
                obj.material = orig.map((mat) => mapMaterialForMode(mat, mode));
            } else {
                obj.material = mapMaterialForMode(orig, mode);
            }
        });

        app.scene.updateMatrixWorld(true);
    }

    applyRenderModeFn = applyRenderMode;
    if (pendingRenderMode !== 'rendered') {
        applyRenderMode(pendingRenderMode);
    }
}

async function createApp({ containerId, fsButtonId = null, sceneURL, logicURL = '' }) {
    if (!sceneURL) {
        console.log('No scene URL specified');
        return;
    }

    let PL = null, PE = null;
    if (v3d.AppUtils.isXML(logicURL)) {
        const PUZZLES_DIR = '/puzzles/';
        const logicURLJS = logicURL.match(/(.*)\.xml$/)[1] + '.js';
        PL = await new v3d.PuzzlesLoader().loadEditorWithLogic(PUZZLES_DIR, logicURLJS);
        PE = v3d.PE;
    } else if (v3d.AppUtils.isJS(logicURL)) {
        PL = await new v3d.PuzzlesLoader().loadLogic(logicURL);
    }

    let initOptions = {
        useFullscreen: false,
        useBkgTransp: true,
        useCustomPreloader: true,
        preloaderProgressCb: (percentage) => {
            postToParent({ type: 'v3d:progress', percentage: Math.round(percentage) });
        },
        preloaderEndCb: () => {
            postToParent({ type: 'v3d:progress', percentage: 100 });
        },
    };
    if (PL) {
        initOptions = Object.assign(initOptions, PL.execInitPuzzles({ container: containerId }).initOptions);
    }
    sceneURL = initOptions.useCompAssets ? `${sceneURL}.xz` : sceneURL;

    const disposeFullscreen = prepareFullscreen(containerId, fsButtonId,
        initOptions.useFullscreen);
    const preloader = createPreloader(containerId, initOptions, PE);

    const app = createAppInstance(containerId, initOptions, preloader, PE);
    app.addEventListener('dispose', () => disposeFullscreen && disposeFullscreen());

    if (initOptions.preloaderStartCb) initOptions.preloaderStartCb();
    app.loadScene(sceneURL, () => {
        app.run();

        app.renderer.setClearColor(0x000000, 0);
        app.scene.background = null;

        if (PE) PE.updateAppInstance(app);
        if (PL) PL.init(app, initOptions);

        runCode(app, PL);
        setupLookAtCursor(app);
        setupRenderModes(app);
        sceneReady = true;
        postToParent({ type: 'v3d:ready' });
    }, null, () => {
        const message = `Can't load the scene ${sceneURL}`;
        console.log(message);
        postToParent({ type: 'v3d:error', message });
    });

    return { app, PL };
}


function createPreloader(containerId, initOptions, PE) {
    const preloader = initOptions.useCustomPreloader
        ? createCustomPreloader(initOptions.preloaderProgressCb,
            initOptions.preloaderEndCb)
        : new v3d.SimplePreloader({ container: containerId });

    if (PE) puzzlesEditorPreparePreloader(preloader, PE);

    return preloader;
}

function createCustomPreloader(updateCb, finishCb) {
    class CustomPreloader extends v3d.Preloader {
        constructor() {
            super();
        }

        onUpdate(percentage) {
            super.onUpdate(percentage);
            if (updateCb) updateCb(percentage);
        }

        onFinish() {
            super.onFinish();
            if (finishCb) finishCb();
        }
    }

    return new CustomPreloader();
}

/**
 * Modify the app's preloader to track the loading process in the Puzzles Editor.
 */
function puzzlesEditorPreparePreloader(preloader, PE) {
    const _onUpdate = preloader.onUpdate.bind(preloader);
    preloader.onUpdate = function (percentage) {
        _onUpdate(percentage);
        PE.loadingUpdateCb(percentage);
    }

    const _onFinish = preloader.onFinish.bind(preloader);
    preloader.onFinish = function () {
        _onFinish();
        PE.loadingFinishCb();
    }
}


function createAppInstance(containerId, initOptions, preloader, PE) {
    const ctxSettings = {};
    if (initOptions.useBkgTransp) ctxSettings.alpha = true;
    if (initOptions.preserveDrawBuf) ctxSettings.preserveDrawingBuffer = true;

    const app = new v3d.App(containerId, ctxSettings, preloader);
    if (initOptions.useBkgTransp) {
        app.clearBkgOnLoad = true;
        if (app.renderer) {
            app.renderer.setClearColor(0x000000, 0);
        }
    }

    // namespace for communicating with code generated by Puzzles
    app.ExternalInterface = {};
    prepareExternalInterface(app);
    if (PE) PE.viewportUseAppInstance(app);

    return app;
}


function prepareFullscreen(containerId, fsButtonId, useFullscreen) {
    const container = document.getElementById(containerId);
    const fsButton = document.getElementById(fsButtonId);

    if (!fsButton) {
        return null;
    }
    if (!useFullscreen) {
        if (fsButton) fsButton.style.display = 'none';
        return null;
    }

    const fsEnabled = () => document.fullscreenEnabled
        || document.webkitFullscreenEnabled
        || document.mozFullScreenEnabled
        || document.msFullscreenEnabled;
    const fsElement = () => document.fullscreenElement
        || document.webkitFullscreenElement
        || document.mozFullScreenElement
        || document.msFullscreenElement;
    const requestFs = elem => (elem.requestFullscreen
        || elem.mozRequestFullScreen
        || elem.webkitRequestFullscreen
        || elem.msRequestFullscreen).call(elem);
    const exitFs = () => (document.exitFullscreen
        || document.mozCancelFullScreen
        || document.webkitExitFullscreen
        || document.msExitFullscreen).call(document);
    const changeFs = () => {
        const elem = fsElement();
        fsButton.classList.add(elem ? 'fullscreen-close' : 'fullscreen-open');
        fsButton.classList.remove(elem ? 'fullscreen-open' : 'fullscreen-close');
    };

    function fsButtonClick(event) {
        event.stopPropagation();
        if (fsElement()) {
            exitFs();
        } else {
            requestFs(container);
        }
    }

    if (fsEnabled()) fsButton.style.display = 'inline';

    fsButton.addEventListener('click', fsButtonClick);
    document.addEventListener('webkitfullscreenchange', changeFs);
    document.addEventListener('mozfullscreenchange', changeFs);
    document.addEventListener('msfullscreenchange', changeFs);
    document.addEventListener('fullscreenchange', changeFs);

    const disposeFullscreen = () => {
        fsButton.removeEventListener('click', fsButtonClick);
        document.removeEventListener('webkitfullscreenchange', changeFs);
        document.removeEventListener('mozfullscreenchange', changeFs);
        document.removeEventListener('msfullscreenchange', changeFs);
        document.removeEventListener('fullscreenchange', changeFs);
    }

    return disposeFullscreen;
}


function prepareExternalInterface(app) {
    /**
     * Register functions in the app.ExternalInterface to call them from
     * Puzzles, e.g:
     * app.ExternalInterface.myJSFunction = function() {
     *     console.log('Hello, World!');
     * }
     */

}

function runCode(app, puzzles) {
    // add your code here, e.g. console.log('Hello, World!');

}