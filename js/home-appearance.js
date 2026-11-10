/* Homepage-only decoration and editor. Existing content keeps its layout and stacking order. */
body.home-appearance-host { isolation: isolate; }
#homeAppearanceBackground {
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  pointer-events: none;
  opacity: 0;
  transition: opacity 180ms ease;
}
#homeAppearanceBackground[data-playing="true"] { opacity: 1; }
#homeAppearanceBackground video,
#homeAppearanceBackground .home-appearance-shade {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
#homeAppearanceBackground video { object-fit: cover; }
#homeAppearanceBackground .home-appearance-shade {
  background: #000;
  opacity: var(--home-overlay-opacity, .7);
}

/* YouTube 滿版樣式：等比例放大至 130% 並置中，將 YouTube Logo 與控制項擠到可視範圍外 */
#homeAppearanceBackground iframe.home-appearance-youtube-frame {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 130vw;
  height: 73.125vw; /* 130 * 9 / 16 (16:9 比例) */
  min-height: 130vh;
  min-width: 231.11vh; /* 130 * 16 / 9 (16:9 比例) */
  transform: translate(-50%, -50%);
  pointer-events: none;
  border: none;
  opacity: 0;
  transition: opacity 0.6s ease-in-out;
  z-index: 0;
}
#homeAppearanceBackground[data-playing="true"] iframe.home-appearance-youtube-frame {
  opacity: 1;
}

/* Only colors change while a video is actually playing, including in light mode. */
body.home-appearance-playing > main > div > div:first-child > h1 { color: #fff; }
body.home-appearance-playing > main > div > div:first-child > p:first-child { color: #61dbe2; }
body.home-appearance-playing > main > div > div:first-child > p:last-child,
body.home-appearance-playing > main > div > div:last-child,
body.home-appearance-playing > footer { color: #d3d8e2; }
body.home-appearance-playing > footer { border-color: rgb(255 255 255 / .15); }
#homeAppearanceEditButton,
#homeAppearancePanel {
  position: fixed;
  right: max(12px, env(safe-area-inset-right));
  font-family: inherit;
  font-size: 13px;
  line-height: 1.5;
  color: #e8edf5;
  box-sizing: border-box;
}
#homeAppearanceEditButton[hidden],
#homeAppearancePanel[hidden] { display: none !important; }
#homeAppearanceEditButton {
  bottom: max(14px, env(safe-area-inset-bottom));
  z-index: 39;
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  padding: 0;
  border: 1px solid rgb(255 255 255 / .25);
  border-radius: 50%;
  background: #111822;
  box-shadow: 0 3px 14px rgb(0 0 0 / .25);
  cursor: pointer;
}
#homeAppearanceEditButton svg { width: 18px; height: 18px; }
#homeAppearanceEditButton:hover { background: #16444b; }
#homeAppearancePanel {
  bottom: calc(max(14px, env(safe-area-inset-bottom)) + 48px);
  z-index: 60;
  width: min(320px, calc(100vw - 24px));
  max-height: min(560px, calc(100dvh - 115px));
  overflow: auto;
  overscroll-behavior: contain;
  padding: 16px;
  border: 1px solid rgb(255 255 255 / .2);
  border-radius: 14px;
  background: rgb(15 20 29 / .98);
  box-shadow: 0 12px 40px rgb(0 0 0 / .4);
  text-align: left;
}
#homeAppearancePanel * { box-sizing: border-box; }
#homeAppearancePanel .home-appearance-panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
#homeAppearancePanel h2 { margin: 0; color: #fff; font-size: 15px; font-weight: 800; }
#homeAppearancePanel p { margin: 8px 0 12px; }
#homeAppearancePanel .home-appearance-hint { color: #aeb9ca; font-size: 12px; }
#homeAppearancePanel .home-appearance-field { display: block; margin: 14px 0; }
#homeAppearancePanel .home-appearance-check { display: flex; align-items: center; gap: 8px; }
#homeAppearancePanel input[type="checkbox"] { width: 16px; height: 16px; accent-color: #00a3b4; }
#homeAppearancePanel input[type="range"] { display: block; width: 100%; margin: 10px 0 0; accent-color: #00a3b4; }
#homeAppearancePanel input[type="file"] { display: block; width: 100%; margin-top: 8px; font-size: 12px; color: #d3d8e2; }
#homeAppearancePanel input[type="file"]::file-selector-button {
  border: 1px solid #465366;
  border-radius: 7px;
  padding: 5px 8px;
  margin-right: 8px;
  background: #263345;
  color: #fff;
  cursor: pointer;
}

/* 支援網路串流網址 (URL) 輸入框樣式 */
#homeAppearancePanel input[type="url"] {
  width: 100%;
  padding: 7px 10px;
  background-color: #090a0f;
  border: 1px solid #465366;
  border-radius: 6px;
  color: #fff;
  font-size: 0.8rem;
  box-sizing: border-box;
}
#homeAppearancePanel input[type="url"]:focus {
  outline: 2px solid #007e8a;
  border-color: #007e8a;
}

#homeAppearancePanel .home-appearance-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 14px; }
#homeAppearancePanel button {
  padding: 7px 10px;
  border: 1px solid #465366;
  border-radius: 8px;
  background: transparent;
  color: #e8edf5;
  font: inherit;
  cursor: pointer;
}
#homeAppearancePanel button[data-home-action="save"] { background: #007e8a; border-color: #007e8a; color: #fff; font-weight: 700; }

/* 修正「×」關閉鈕垂直水平置中 */
#homeAppearancePanel button[data-home-action="close"] {
  display: grid;
  place-items: center;
  width: 28px;
  height: 32px;
  padding: 0;
  font-family: Arial, sans-serif;
  font-size: 20px;
  line-height: 1;
}

#homeAppearancePanel button:disabled,
#homeAppearancePanel input:disabled { opacity: .5; cursor: wait; }
#homeAppearancePanel [data-home-status] { min-height: 20px; margin-bottom: 0; color: #a7e1e4; overflow-wrap: anywhere; }
#homeAppearancePanel [data-home-status][data-error="true"] { color: #fecaca; }
#homeAppearancePanel [data-home-filename] { display: block; overflow-wrap: anywhere; margin-top: 6px; }
#homeAppearancePanel progress { width: 100%; height: 8px; accent-color: #00a3b4; }
#homeAppearanceEditButton:focus-visible,
#homeAppearancePanel :focus-visible { outline: 2px solid #67e8f9; outline-offset: 3px; }
@media (prefers-reduced-motion: reduce) {
  #homeAppearanceBackground { transition: none; }
}
