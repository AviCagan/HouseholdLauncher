/* The vault door's screen, filled in by scene.ts. Sample entries only: nothing here is real. */
export const VAULT_MARKUP = `
<div id="vlt-stage">
  <canvas id="vlt-gl" tabindex="0" role="application" aria-label="Vault door. Press and hold the fingerprint reader on the wheel, then turn the wheel clockwise one full turn. Keyboard: hold Space to scan, then press the right arrow to turn."></canvas>
</div>
<div id="vlt-boot"><span>Loading the door</span></div>
<div id="vlt-hud" class="hide">
  <div class="plate"><b>KNOX</b><span>VAULT 01</span></div>
  <div id="vlt-lockState"><i class="led" id="vlt-stateLed"></i><span id="vlt-stateTxt">SEALED</span></div>
  <div class="grow"></div>
  <button class="hb" id="vlt-btnSound" aria-pressed="true" aria-label="Sound" title="Sound">
    <svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path class="on" d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12"/><path class="off" d="M17 9l5 6M22 9l-5 6"/></svg>
  </button>
  <button class="hb" id="vlt-btnMotion" aria-pressed="false" aria-label="Simple motion" title="Simple motion">
    <svg viewBox="0 0 24 24"><path d="M3 12h7M14 12h7M3 6h12M3 18h12"/></svg>
  </button>
  <button class="hb" id="vlt-btnExit" aria-label="Close the vault door" title="Close">
    <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>
  </button>
</div>
<div id="vlt-prompt" class="hide" aria-live="polite">
  <div id="vlt-pLine">Press and hold the reader</div>
  <div id="vlt-pSub">Keep your finger down. When it turns green, crank the wheel.</div>
  <div id="vlt-pBar" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
  <button id="vlt-btnPin">Fingerprint didn't work? Use PIN</button>
</div>
<div id="vlt-flash"></div>
<div id="vlt-pin" hidden role="dialog" aria-modal="true" aria-labelledby="vlt-pinH">
  <div class="pad">
    <h2 id="vlt-pinH">ENTER PIN</h2>
    <p>Demo: any 6 digits work. You still turn the wheel after.</p>
    <div id="vlt-pinDots" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <div class="keys" id="vlt-pinKeys"></div>
  </div>
</div>
<div id="vlt-home" hidden>
  <header>
    <div class="plate"><b>VAULT 01</b><span>OPEN</span></div>
    <span class="tag">6 DRAWERS</span>
    <button id="vlt-btnLock"><i class="led"></i>SEAL</button>
  </header>
  <div class="slot">Search the vault</div>
  <div class="health"><i class="led"></i>1 breached<span class="sep"></span><i class="led amb"></i>2 weak<span class="sep"></span><i class="led ok"></i>3 strong</div>
  <ul id="vlt-drawers"></ul>
  <div class="demo">Sample entries. Nothing here is real.</div>
</div>
`
