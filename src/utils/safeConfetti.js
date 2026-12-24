/**
 * Android WebView-safe confetti manager.
 *
 * Avoids canvas-confetti's default worker/OffscreenCanvas path (`useWorker: true`),
 * which frequently freezes on Android WebView pause/resume leaving a stuck
 * fullscreen canvas overlay and ongoing compositor lag until app restart.
 */

let confettiModulePromise = null;
let activeCanvas = null;
let activeInstance = null;
let cleanupTimer = null;
let generation = 0;

const HARD_CLEANUP_MS = 3500;

const clearSafetyTimer = () => {
  if (cleanupTimer !== null) {
    clearTimeout(cleanupTimer);
    cleanupTimer = null;
  }
};

const removeOrphanedConfettiCanvases = () => {
  if (typeof document === 'undefined' || !document.body) return;
  try {
    document.querySelectorAll('canvas[data-app-confetti="true"]').forEach((el) => {
      try {
        el.width = 0;
        el.height = 0;
      } catch {
        // ignore
      }
      el.remove();
    });

    // Defensively catch any leftover fullscreen fixed non-interactive overlay canvases
    document.querySelectorAll('body > canvas').forEach((el) => {
      try {
        const s = el.style;
        const z = Number.parseInt(s.zIndex || '0', 10);
        if (s.position === 'fixed' && s.pointerEvents === 'none' && z >= 9999) {
          el.width = 0;
          el.height = 0;
          el.remove();
        }
      } catch {
        // ignore
      }
    });
  } catch {
    // ignore
  }
};

const destroyCanvas = () => {
  clearSafetyTimer();

  if (activeInstance && typeof activeInstance.reset === 'function') {
    try {
      activeInstance.reset();
    } catch {
      // ignore
    }
  }
  activeInstance = null;

  if (activeCanvas) {
    try {
      const ctx = activeCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, activeCanvas.width, activeCanvas.height);
      }
    } catch {
      // ignore
    }
    try {
      activeCanvas.width = 0;
      activeCanvas.height = 0;
    } catch {
      // ignore
    }
    try {
      activeCanvas.remove();
    } catch {
      // ignore
    }
    activeCanvas = null;
  }

  removeOrphanedConfettiCanvases();
};

const ensureCanvasAndInstance = (confettiLib) => {
  if (activeCanvas && activeInstance && document.body.contains(activeCanvas)) {
    return activeInstance;
  }

  destroyCanvas();

  const canvas = document.createElement('canvas');
  canvas.setAttribute('data-app-confetti', 'true');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.position = 'fixed';
  canvas.style.inset = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.pointerEvents = 'none';
  canvas.style.zIndex = '9999';
  document.body.appendChild(canvas);

  const instance = confettiLib.create(canvas, {
    resize: true,
    useWorker: false,
  });

  activeCanvas = canvas;
  activeInstance = instance;
  return instance;
};

export const resetSafeConfetti = () => {
  generation += 1;
  destroyCanvas();
};

export const fireSafeConfetti = (options = {}) => {
  if (typeof document === 'undefined' || !document.body || document.hidden) {
    return;
  }
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }

  const currentGen = generation;

  if (!confettiModulePromise) {
    confettiModulePromise = import('canvas-confetti');
  }

  confettiModulePromise
    .then((mod) => {
      if (currentGen !== generation || typeof document === 'undefined' || !document.body || document.hidden) {
        return;
      }

      const lib = mod?.default;
      if (typeof lib?.create !== 'function') {
        return;
      }

      const instance = ensureCanvasAndInstance(lib);

      clearSafetyTimer();
      cleanupTimer = setTimeout(() => {
        if (currentGen === generation) {
          destroyCanvas();
        }
      }, HARD_CLEANUP_MS);

      const burstPromise = instance({
        particleCount: 70,
        spread: 60,
        origin: { y: 0.8 },
        disableForReducedMotion: true,
        ...options,
      });

      if (burstPromise && typeof burstPromise.then === 'function') {
        burstPromise
          .then(() => {
            if (currentGen === generation) {
              destroyCanvas();
            }
          })
          .catch(() => {
            if (currentGen === generation) {
              destroyCanvas();
            }
          });
      }
    })
    .catch(() => {
      confettiModulePromise = null;
      if (currentGen === generation) {
        destroyCanvas();
      }
    });
};
