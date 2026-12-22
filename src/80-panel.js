// Shadow-DOM panel, same design language as NITRO WRAITH: one token block, six
// themes that only move accents and background, a rail of views, cards with an
// accent spine, and motion that only explains state. Closed shadow root, so the
// page cannot style it and cannot find it by id.

const PANEL_CSS = `
:host{all:initial}
*,*::before,*::after{box-sizing:border-box}
@property --nt-hue{syntax:'<number>';inherits:true;initial-value:0}
@media (prefers-reduced-motion: reduce){
  .panel *,.panel *::before,.panel *::after{
    animation-duration:.001ms !important;animation-iteration-count:1 !important;
    transition-duration:.001ms !important;scroll-behavior:auto !important;
  }
  .panel[data-theme="rgb"],.panel[data-theme="rgb"]::after{animation:none !important}
}
.panel{
  --acc:#35ea86;--acc-2:#9bf7c5;
  --acc-dim:color-mix(in srgb,var(--acc) 14%,transparent);
  --line:color-mix(in srgb,var(--acc) 12%,transparent);
  --line-strong:color-mix(in srgb,var(--acc) 26%,transparent);
  --ink:#e9f7ef;--ink-2:#cfe9db;--dim:#7d9188;--dim-2:#7f9389;
  --warn:#ffb340;--bad:#ff6f6f;--info:#63c8ff;
  --ink-warn:color-mix(in srgb,var(--warn) 30%,var(--ink));
  --ink-bad:color-mix(in srgb,var(--bad) 25%,var(--ink));
  --ink-on-acc:#06110b;
  --card:rgba(255,255,255,.028);
  --bg-hi:rgba(12,17,14,.985);--bg-lo:rgba(5,8,6,.995);
  --verdict-white:#e9f7ef;--verdict-black:#050806;
  --font-ui:ui-sans-serif,-apple-system,'Segoe UI',system-ui,sans-serif;
  --font-mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  position:fixed;top:16px;right:16px;z-index:2147483000;
  display:flex;flex-direction:column;width:400px;max-width:calc(100vw - 32px);
  max-height:calc(100vh - 32px);overflow:hidden;
  color:var(--ink);
  background:var(--bg-lo);
  border:1px solid var(--line-strong);border-radius:13px;
  box-shadow:none;
  font:13px/1.45 var(--font-mono);-webkit-font-smoothing:antialiased;user-select:none;
  animation:nt-boot .42s cubic-bezier(.2,.9,.25,1) both;
}
@keyframes nt-boot{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}
.panel,.panel[data-theme="carbon"]{color-scheme:dark}
.panel[data-theme="aurora"]{--acc:#3fe0c5;--acc-2:#a78bfa;--ink:#e8fbf7;--ink-2:#c3ece5;--dim:#7c9a98;--dim-2:#789693;--bg-hi:rgba(7,19,20,.985);--bg-lo:rgba(4,10,13,.995)}
.panel[data-theme="sunset"]{--acc:#ff9a5c;--acc-2:#ff77b0;--ink:#fff3ea;--ink-2:#f6d8c7;--dim:#a08a80;--dim-2:#9c877d;--bg-hi:rgba(24,12,11,.985);--bg-lo:rgba(12,6,8,.995)}
.panel[data-theme="ice"]{--acc:#66e3ff;--acc-2:#d7f7ff;--ink:#eefaff;--ink-2:#c9e9f6;--dim:#7e97a4;--dim-2:#7a93a0;--bg-hi:rgba(8,16,24,.985);--bg-lo:rgba(4,8,14,.995)}
.panel[data-theme="violet"]{--acc:#c08bff;--acc-2:#f0a9ff;--ink:#f7f0ff;--ink-2:#ddcbf2;--dim:#93849f;--dim-2:#8f809b;--bg-hi:rgba(18,11,27,.985);--bg-lo:rgba(8,5,14,.995)}
.panel[data-theme="rgb"]{
  --nt-hue:0;--nt-hue-period:6s;
  --acc:hsl(var(--nt-hue) 88% 64%);--acc-2:hsl(calc(var(--nt-hue) + 46) 92% 72%);
  --ink:#f6f7ff;--ink-2:#d9dcf0;--dim:#8d90a6;--dim-2:#8a8da3;
  --bg-hi:rgba(11,11,19,.985);--bg-lo:rgba(5,5,10,.995);
  animation:nt-boot .42s cubic-bezier(.2,.9,.25,1) both,nt-rgb-hue var(--nt-hue-period) linear infinite;
}
.panel[data-theme="rgb"][data-rgb-speed="fast"]{--nt-hue-period:3s}
.panel[data-theme="rgb"][data-rgb-speed="slow"]{--nt-hue-period:12s}
.panel[data-theme="rgb"]::after{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;border:1px solid hsl(var(--nt-hue) 92% 68%);z-index:6}
.panel[data-theme="rgb"] .title{color:hsl(var(--nt-hue) 92% 72%)}
@keyframes nt-rgb-hue{from{--nt-hue:0}to{--nt-hue:360}}

.head{position:relative;display:flex;align-items:center;gap:8px;padding:10px 11px 8px;cursor:grab;touch-action:none}
.head:active{cursor:grabbing}
.head::after{content:'';position:absolute;left:11px;right:11px;bottom:0;height:1px;background:var(--line)}
.mark{position:relative;flex:none;display:grid;place-items:center;width:26px;height:26px;border-radius:8px;color:var(--acc);
  background:color-mix(in srgb,var(--acc) 12%,var(--bg-hi));
  border:1px solid var(--line-strong)}
.mark svg{width:17px;height:17px;display:block}
.dot{width:6px;height:6px;border-radius:50%;background:var(--dim-2);flex:none}
.panel[data-state="running"] .dot{background:var(--acc);animation:nt-pulse 1.7s ease-in-out infinite}
.panel[data-state="paused"] .dot{background:var(--warn)}
.panel[data-state="warn"] .dot{background:var(--bad)}
@keyframes nt-pulse{0%,100%{opacity:1}50%{opacity:.35}}
.mark .dot{position:absolute;right:-2px;top:-2px;width:5px;height:5px;outline:2px solid var(--bg-hi)}
.brand{flex:1 1 auto;min-width:0}
.title{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:800 12px/1.15 var(--font-ui);letter-spacing:.07em;text-transform:lowercase;color:var(--ink)}
.sub{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px;font:600 8.5px/1 var(--font-ui);letter-spacing:.13em;text-transform:lowercase;color:var(--dim-2)}
.sub b{color:var(--acc);font-weight:700}
.txtbtn{all:unset;flex:none;display:grid;place-items:center;min-width:26px;height:24px;padding:0 4px;border-radius:6px;cursor:pointer;color:var(--dim);background:rgba(255,255,255,.04);border:1px solid var(--line);font:700 8px/1 var(--font-ui);letter-spacing:.05em;text-transform:lowercase;transition:color .15s,background .15s,border-color .15s,transform .12s}
.txtbtn:hover{color:var(--acc-2);background:var(--acc-dim);border-color:var(--line-strong)}
.txtbtn:active{transform:scale(.95)}
.txtbtn.stop{color:var(--ink-bad)}
.txtbtn.stop:hover{color:var(--bad);background:color-mix(in srgb,var(--bad) 14%,transparent);border-color:color-mix(in srgb,var(--bad) 40%,transparent)}
button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,[role="switch"]:focus-visible{outline:2px solid var(--acc);outline-offset:2px}

.chips{display:flex;align-items:center;gap:6px;padding:0 11px 9px}
.chip{all:unset;flex:none;padding:4px 9px;border-radius:999px;cursor:pointer;
  font:700 8.5px/1 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;
  color:var(--dim-2);background:rgba(255,255,255,.04);border:1px solid var(--line);transition:color .15s,background .15s,border-color .15s,transform .12s}
.chip:hover{color:var(--ink);border-color:var(--line-strong)}
.chip:active{transform:scale(.96)}
.chip.on{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 32%,transparent)}
.chip.afk.on{color:var(--ink-on-acc);background:var(--acc);border-color:var(--acc)}
.chip.warn{color:var(--ink-warn);background:color-mix(in srgb,var(--warn) 10%,transparent);border-color:color-mix(in srgb,var(--warn) 28%,transparent)}
.chip .k{color:color-mix(in srgb,currentColor 55%,transparent);margin-right:4px}
.chip.mode{color:var(--acc-2);border-color:var(--line-strong)}
.chip.mode[aria-pressed="true"]{color:var(--ink-on-acc);background:var(--acc);border-color:var(--acc)}
/* Simple is the default view: the eval, the best move, the lines and the
   on/off chips. Advanced opens the other tabs and every card. */
.panel[data-mode="simple"] .tab[data-tab-btn="tune"],
.panel[data-mode="simple"] .tab[data-tab-btn="info"],
.panel[data-mode="simple"] .tab[data-tab-btn="stats"]{display:none}
.panel[data-mode="simple"] .adv-card{display:none}
.panel.mode-swap .views{animation:cw-mode-in .18s cubic-bezier(.2,.9,.25,1) both}
@keyframes cw-mode-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.pace{margin-left:auto;font:600 8px/1 var(--font-mono);letter-spacing:.06em;color:var(--dim-2);text-transform:lowercase}

.race-line{height:2px;margin:0 11px;border-radius:99px;background:rgba(255,255,255,.05);overflow:hidden;opacity:0;transition:opacity .2s}
.panel[data-state="running"] .race-line{opacity:1}
.race-line i{display:block;height:100%;transform:scaleX(var(--fill,0));transform-origin:left center;
  background:var(--acc)}

.main{display:flex;flex:1 1 auto;min-height:0}
.tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-top:1px solid var(--line);border-bottom:1px solid var(--line);background:transparent}
.tab{all:unset;position:relative;padding:9px 3px 8px;text-align:center;cursor:pointer;color:var(--dim-2);font:700 10px/1.2 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;border-bottom:2px solid transparent;transition:color .15s,border-color .15s}
.tab:hover{color:var(--ink-2);background:var(--acc-dim)}
.tab[aria-selected="true"]{color:var(--acc);border-bottom-color:var(--acc)}
.tab:focus-visible{outline:2px solid var(--acc);outline-offset:-3px}
.tab:active{transform:translateY(1px)}

.views{flex:1 1 auto;min-width:0;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:14px 15px 15px;scrollbar-gutter:stable}
.views::-webkit-scrollbar{width:6px}
.views::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--acc) 22%,transparent);border-radius:99px}
.view{display:none}
.panel[data-tab="live"] .v-live,.panel[data-tab="tune"] .v-tune,.panel[data-tab="info"] .v-info,.panel[data-tab="stats"] .v-stats{display:block;animation:nt-view .28s cubic-bezier(.2,.9,.25,1) both}
@keyframes nt-view{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
.view-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 1px 8px;padding-bottom:6px;border-bottom:1px solid var(--line)}
.view-head span{display:inline-flex;align-items:center;gap:6px;font:800 7.5px/1 var(--font-ui);letter-spacing:.18em;text-transform:lowercase;color:var(--acc)}
.view-head span::before{content:'';width:10px;height:1px;border-radius:99px;background:var(--acc)}
.chart{display:flex;align-items:flex-end;gap:3px;height:56px;padding:8px 1px 0;margin-bottom:2px}
.bar{flex:1 1 0;min-width:3px;border-radius:3px 3px 0 0;background:var(--dim-2);opacity:.9}
.bar.win{background:var(--acc)}
.bar.loss{background:var(--bad)}
.bar.draw{background:var(--warn)}
.bar.empty{height:2px;background:var(--line-strong);opacity:1}
.view-head b{font:600 8px/1.2 var(--font-ui);letter-spacing:.04em;color:var(--dim-2);text-align:right}

.hero{display:grid;grid-template-columns:1fr 1px 1fr;align-items:center;padding:8px 2px 9px}
.stat{text-align:center;min-width:0}
.stat b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:700 30px/1 var(--font-mono);letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:var(--ink);transition:color .25s}
.stat b.good{color:var(--acc)}
.stat b.bad{color:var(--ink-bad)}
.stat b.mid{font-size:20px}
.stat b.bump{animation:nt-bump .32s cubic-bezier(.34,1.4,.5,1)}
@keyframes nt-bump{0%{transform:scale(1)}35%{transform:scale(1.11)}100%{transform:scale(1)}}
.stat span{display:block;margin-top:5px;font:700 8px/1 var(--font-ui);letter-spacing:.17em;text-transform:lowercase;color:var(--dim)}
.sep{display:block;width:1px;height:34px;background:var(--line-strong)}

.verdict{display:grid;gap:7px;margin:0 0 11px;padding:11px 12px;border:1px solid var(--line);border-radius:9px;background:var(--card)}
.verdict-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.verdict-h span{font:700 8px/1 var(--font-ui);letter-spacing:.12em;text-transform:lowercase;color:var(--dim-2)}
.verdict-h b{font:800 18px/1.1 var(--font-ui);letter-spacing:.02em;color:var(--ink)}
.verdict-bar{position:relative;height:8px;border-radius:2px;background:var(--verdict-black);border:1px solid var(--line-strong);overflow:hidden}
.verdict-bar i{display:block;height:100%;width:50%;background:var(--verdict-white);transition:width .25s}
.verdict-mid{position:absolute;left:50%;top:-1px;bottom:-1px;width:1px;background:var(--acc);opacity:.9}
.verdict-f{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font:500 10px/1.35 var(--font-ui);color:var(--dim)}
.verdict-f b{flex:none;font:600 10px/1.35 var(--font-mono);color:var(--ink-2)}
.verdict-x{font:500 11px/1.4 var(--font-ui);color:var(--ink-2);padding-top:7px;border-top:1px solid var(--line)}
.verdict-x:empty{display:none}
.mlacc{display:grid;gap:2px;padding:0 0 8px;margin:0 0 8px;border-bottom:1px solid var(--line)}
.mlacc-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font:500 10px/1.4 var(--font-ui);color:var(--dim)}
.mlacc-row b{font:600 10px/1.4 var(--font-mono);color:var(--ink-2)}
.mlsum{margin:0 0 8px;padding:0 0 7px;border-bottom:1px solid var(--line);font:600 9.5px/1.45 var(--font-ui);color:var(--dim-2);overflow-wrap:anywhere}
.mlsum[data-state="rated"]{color:var(--ink-2)}
.verdict[data-state="idle"] .verdict-bar i{background:var(--line-strong)}
.verdict[data-state="loading"] .verdict-h b{color:var(--info)}
.verdict[data-state="error"] .verdict-h b{color:var(--ink-bad)}

/* Winning chances: the same read as the bar, drawn over the game. The dot
   moves with a short transform transition; the area fades in on the first
   score. No gradient, no glow. */
.evalgraph{margin:0 0 11px;padding:9px 10px 6px;border:1px solid var(--line);border-radius:8px;background:var(--card)}
.eg-h{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:3px}
.eg-h span{font:700 9px/1 var(--font-ui);letter-spacing:.12em;text-transform:lowercase;color:var(--dim-2)}
.eg-h b{font:700 11px/1 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink-2)}
.eg-svg{display:block;width:100%;height:48px;overflow:visible}
.eg-mid{stroke:var(--line-strong);stroke-width:.6;stroke-dasharray:2 3}
.eg-area{fill:var(--acc);opacity:.14;transition:opacity .18s ease}
.eg-line{fill:none;stroke:var(--acc);stroke-width:1.4;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}
.eg-dot{fill:var(--acc);transition:transform .18s cubic-bezier(.2,.9,.25,1)}
.evalgraph[data-state="idle"] .eg-line,.evalgraph[data-state="idle"] .eg-dot{opacity:.35}
@media (prefers-reduced-motion: reduce){.eg-dot,.eg-area{transition:none}}

.card{position:relative;margin-bottom:11px;padding:12px 13px 12px;border-radius:11px;
  background:var(--card);border:1px solid var(--line);
  transition:border-color .2s,transform .18s}
.card:last-child{margin-bottom:2px}
.card:hover{border-color:var(--line-strong);box-shadow:none}
.card::before{content:'';position:absolute;left:0;top:9px;bottom:9px;width:2px;border-radius:99px;
  background:var(--acc);opacity:.85}
.card-h{display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 8px;margin-bottom:9px}
.card-t{font:800 10px/1 var(--font-ui);letter-spacing:.16em;text-transform:lowercase;color:var(--ink-2)}
.card-s{font:600 9.5px/1.2 var(--font-ui);letter-spacing:.04em;color:var(--dim-2)}
.card-age{margin-left:auto;font:600 8px/1.2 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--dim-2)}
.panel[data-state="running"] .card-s.live{color:var(--acc)}

.move-status{display:flex;align-items:center;gap:7px;margin:0 1px 9px;padding:7px 9px;border-radius:8px;background:rgba(255,255,255,.025);border:1px solid var(--line);font:600 10px/1.2 var(--font-ui);color:var(--dim);transition:border-color .2s,background .2s}
.move-status b{flex:none;font-weight:700;color:var(--ink-2)}
.move-status .move-detail{margin-left:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:600 8.5px/1.2 var(--font-mono);color:var(--dim-2)}
.move-dot{width:5px;height:5px;border-radius:50%;background:var(--dim-2);flex:none}
.move-status[data-tone="you"] .move-dot{background:var(--acc)}
.move-status[data-tone="warn"] .move-dot{background:var(--warn)}
.lines{display:flex;flex-direction:column;gap:3px}
.line{display:flex;gap:8px;font:12px/1.5 var(--font-mono);white-space:nowrap;overflow:hidden}
.line b{flex:none;min-width:44px;font-weight:700;color:var(--dim-2);font-variant-numeric:tabular-nums}
.line:first-child b{color:var(--acc)}
.line span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;color:var(--ink-2)}
.line:first-child span{color:var(--ink)}
.empty{padding:6px 1px;font:500 10px/1.4 var(--font-ui);color:var(--dim)}
.movelog{display:flex;flex-direction:column;gap:1px;max-height:98px;overflow:auto;overscroll-behavior:contain}
.review-strip{display:flex;align-items:flex-end;gap:4px;min-height:25px;margin-top:9px;padding-top:8px;border-top:1px solid var(--line)}
.review-bar{flex:1 1 0;min-width:5px;border-radius:3px 3px 1px 1px;background:var(--acc);opacity:.82}
.review-bar.clean{opacity:.3}
.review-bar.bad{background:var(--bad);opacity:.85}
.review-empty{padding:2px 0;font:500 10px/1.4 var(--font-ui);color:var(--dim)}
.eval-chart{position:relative;height:86px;margin-top:9px;border:1px solid var(--line);border-radius:6px;overflow:hidden;background:var(--bg-2,transparent)}
.eval-chart svg{display:block;width:100%;height:100%}
.eval-chart .ec-mid{stroke:var(--line);stroke-width:1;vector-effect:non-scaling-stroke}
.eval-chart .ec-line{fill:none;stroke:var(--ink-2);stroke-width:1.5;vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round}
.eval-chart .ec-white{fill:var(--acc);opacity:.26}
.eval-chart .ec-black{fill:var(--bad);opacity:.24}
.eval-chart .ec-mark{fill:var(--bad);stroke:var(--bg,#111);stroke-width:.6;vector-effect:non-scaling-stroke}
.eval-chart .ec-mark.warn{fill:var(--warn)}
.eval-chart .ec-live{fill:var(--acc);stroke:var(--bg,#111);stroke-width:1;vector-effect:non-scaling-stroke;transition:transform 180ms ease}
.eval-chart .ec-cap{font:600 9px/1 var(--font-ui);fill:var(--dim);letter-spacing:.04em}
@media (prefers-reduced-motion:reduce){.eval-chart .ec-live{transition:none}}
.mlrow{display:flex;align-items:baseline;gap:7px;padding:3px 0;border-bottom:1px solid rgba(255,255,255,.04);font:600 11px/1.35 var(--font-ui)}
.mlrow:first-child{animation:ml-in .16s ease both}
.mlrow:last-child{border-bottom:0}
.mlrow b{flex:0 0 30px;font:600 9px/1.35 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--dim-2)}
.mlrow .msan{flex:none;font:700 11px/1.35 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink);white-space:nowrap}
.mlrow .mop{flex:1 1 auto;min-width:0;font:600 9.5px/1.35 var(--font-ui);letter-spacing:.01em;color:var(--dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mlrow .mop:empty{visibility:hidden}
.mlrow .mq{flex:none;padding:1px 5px;border-radius:99px;border:1px solid var(--line);font:700 8.5px/1.3 var(--font-ui);letter-spacing:.05em;text-transform:lowercase;color:var(--dim)}
.mlrow .mq.good{color:var(--acc);border-color:color-mix(in srgb,var(--acc) 35%,transparent)}
.mlrow .mq.warn{color:var(--ink-warn);border-color:color-mix(in srgb,var(--warn) 32%,transparent)}
.mlrow .mq.bad{color:var(--ink-bad);border-color:color-mix(in srgb,var(--bad) 32%,transparent)}
.mlrow .mcp{flex:0 0 auto;font:600 9px/1.35 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--dim)}
@keyframes ml-in{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}

.rows{display:grid;gap:1px;margin-top:2px}
.row{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:4px 0;font:500 11.5px/1.45 var(--font-ui);color:var(--dim);border-bottom:1px solid rgba(255,255,255,.03)}
.row:last-child{border-bottom:0}
.row b{font:600 12px/1.45 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink-2)}
.row b.good{color:var(--acc)}
.row b.warn{color:var(--ink-warn)}
.row b.bad{color:var(--ink-bad)}
.row b .score{color:var(--dim);font-weight:500}

.seg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-bottom:8px}
.seg button{all:unset;display:grid;place-items:center;padding:6px 2px;border-radius:8px;cursor:pointer;text-align:center;
  font:700 9px/1.2 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--dim);
  background:rgba(255,255,255,.035);border:1px solid var(--line);transition:color .15s,background .15s,border-color .15s}
.seg button:hover{color:var(--ink-2);border-color:var(--line-strong)}
.seg button[aria-pressed="true"]{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 38%,transparent)}
.set{display:flex;align-items:center;justify-content:space-between;gap:9px;padding:4px 0;border-bottom:1px solid rgba(255,255,255,.03)}
.set:last-child{border-bottom:0}
.set-lbl{font:500 10.5px/1.35 var(--font-ui);color:var(--ink-2);min-width:0}
.set-lbl i{display:block;font-style:normal;color:var(--dim-2);font-size:8.5px;letter-spacing:.04em}
.set-val{display:flex;align-items:center;gap:6px;flex:none}
.set-on{font:700 8px/1 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;color:var(--acc-2)}
.num{width:58px;padding:3px 6px;border-radius:6px;border:1px solid var(--line);background:rgba(0,0,0,.28);
  color:var(--ink-2);font:600 10px/1.4 var(--font-mono);font-variant-numeric:tabular-nums;text-align:right;color-scheme:dark}
.num:focus-visible{outline:2px solid var(--acc);outline-offset:1px;border-color:var(--acc)}
.sw{all:unset;position:relative;width:34px;height:18px;border-radius:999px;cursor:pointer;background:rgba(255,255,255,.08);border:1px solid var(--line);transition:background .2s,border-color .2s}
.sw::after{content:'';position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:var(--dim);transition:transform .22s cubic-bezier(.34,1.4,.5,1),background .2s}
.sw[aria-checked="true"]{background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 45%,transparent)}
.sw[aria-checked="true"]::after{transform:translateX(16px);background:var(--acc)}
.themes{display:flex;gap:6px;margin:2px 0 9px}
.theme{all:unset;flex:1;height:22px;border-radius:7px;cursor:pointer;border:1px solid var(--line);position:relative;overflow:hidden}
.theme i{position:absolute;inset:0;display:block}
.theme[aria-pressed="true"]{border-color:var(--acc)}
.th-carbon i{background:#35ea86}
.th-aurora i{background:#3fe0c5}
.th-sunset i{background:#ff9a5c}
.th-ice i{background:#66e3ff}
.th-violet i{background:#c08bff}
.th-rgb i{background:hsl(var(--nt-hue,0) 88% 62%)}

.kbd{display:inline-block;padding:1px 5px;border-radius:4px;border:1px solid var(--line-strong);background:rgba(0,0,0,.3);
  font:600 8.5px/1.5 var(--font-mono);color:var(--ink-2)}
.info-row{display:flex;align-items:baseline;justify-content:space-between;gap:10px;padding:3px 0;font:500 10px/1.5 var(--font-ui);color:var(--dim);border-bottom:1px solid rgba(255,255,255,.03)}
.info-row:last-child{border-bottom:0}
.info-row b{font:600 10px/1.5 var(--font-mono);color:var(--ink-2)}
.info-row a{color:var(--acc-2);text-decoration:none;border-bottom:1px dotted color-mix(in srgb,var(--acc) 45%,transparent)}
.foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 11px;border-top:1px solid var(--line);
  font:600 8.5px/1 var(--font-mono);letter-spacing:.05em;text-transform:lowercase;color:var(--dim-2)}
.warnline{color:var(--ink-warn);font-size:8.5px;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.resize{position:absolute;right:2px;bottom:2px;z-index:5;width:16px;height:16px;cursor:nwse-resize;touch-action:none;
  opacity:.55;border-right:2px solid var(--line-strong);border-bottom:2px solid var(--line-strong);border-radius:0 0 10px 0;
  transition:opacity .15s,border-color .15s}
.resize:hover,.resize:focus-visible{opacity:1;border-color:var(--acc);outline:none}
.resize::after{content:'';position:absolute;right:4px;bottom:4px;width:6px;height:6px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;color:var(--dim);opacity:.8}
.size-hint{position:absolute;right:22px;bottom:7px;z-index:6;padding:2px 6px;border-radius:6px;border:1px solid var(--line-strong);background:rgba(4,8,6,.92);color:var(--ink-2);font:700 9.5px/1.5 var(--font-mono);letter-spacing:.04em;pointer-events:none;opacity:0;transform:translateY(3px);transition:opacity .12s ease,transform .12s ease}
.size-hint[data-open="true"]{opacity:1;transform:none}
.history{padding:6px 11px 0;font-size:8.5px;line-height:1.45;color:var(--ink-dim);display:flex;flex-direction:column;gap:2px}
.history[hidden]{display:none}
.history span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.history b{color:var(--ink);font-weight:600;margin-right:6px}
.panel[data-collapsed="true"]{width:auto}
.panel[data-collapsed="true"] .body{display:none}
.panel[data-collapsed="true"] .head{border-bottom:0}
.panel[data-collapsed="true"] .head::after{display:none}
.upd{display:inline-flex;align-items:center;gap:4px;flex:none;margin-right:2px;padding:3px 7px;border-radius:99px;border:1px solid color-mix(in srgb,var(--acc) 42%,transparent);background:color-mix(in srgb,var(--acc) 15%,transparent);color:var(--acc);font:800 0px/1 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;text-decoration:none;white-space:nowrap;cursor:pointer;transition:background .16s ease,border-color .16s ease,transform .12s ease}
.upd:hover{background:color-mix(in srgb,var(--acc) 24%,transparent);border-color:color-mix(in srgb,var(--acc) 70%,transparent)}
.upd:active{transform:scale(.96)}
.upd svg{width:11px;height:11px;flex:none}
/* The label is always visible so the update control can be found at a glance;
   it uses its own smaller size so the header title keeps its full room. */
.upd span{display:inline;font-size:8px;letter-spacing:.08em;text-transform:lowercase;line-height:1}
/* The title's intrinsic width with the UI font is about 113 px at 12 px/800;
   the brand never drops below that, so the pill label can never squeeze it. */
@media (min-width: 900px){
  .head .brand{min-width:118px;flex:1 1 auto}
  .upd span{font-size:8.5px}
}
.upd[data-newer="true"]{animation:nt-pulse 1.9s ease-in-out infinite}
.themes .theme-toggle{flex:0 0 auto;height:22px;padding:0 8px}
.theme-toggle{flex:none;padding:5px 10px;border-radius:999px;border:1px solid var(--line-strong);background:rgba(255,255,255,.04);color:var(--ink-2);font:700 8.5px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;cursor:pointer;transition:color .15s,background .15s,transform .12s}
.theme-toggle:hover{color:var(--ink);border-color:var(--acc)}
.theme-toggle:active{transform:scale(.97)}
.panel[data-theme="paper"] .theme-toggle{background:#fbf8f1;border-color:var(--line-strong);color:var(--ink)}
.upd-note{margin:6px 0 0;color:var(--dim);font:10px/1.4 var(--font-ui);border-left:2px solid var(--acc);padding-left:7px}.upd[hidden]{display:none}
@keyframes nt-pulse{0%,100%{opacity:1}55%{opacity:.45}}
.card-actions{display:flex;gap:6px;padding:7px 0 0}
.card-actions .act{flex:1;padding:5px 8px;border-radius:7px;border:1px solid var(--line-strong);background:rgba(255,255,255,.03);color:var(--ink-2);font:700 8px/1 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;text-align:center;cursor:pointer;text-decoration:none}
.card-actions .act:hover{border-color:var(--acc);color:var(--acc)}
.band{display:grid;gap:5px;margin:2px 0 9px;padding:7px 9px;border-radius:9px;background:rgba(255,255,255,.022);border:1px solid var(--line)}
.band-h{display:flex;align-items:baseline;justify-content:space-between;font:700 7.5px/1 var(--font-ui);letter-spacing:.14em;text-transform:lowercase;color:var(--dim-2)}
.band-h b{font:700 11px/1 var(--font-mono);letter-spacing:0;color:var(--acc)}
.band-bar{height:5px;border-radius:99px;background:rgba(255,255,255,.05);overflow:hidden}
.band-bar i{display:block;height:100%;transform:scaleX(var(--band,0));transform-origin:left center;background:var(--acc);transition:transform .3s}
.band-f{display:flex;justify-content:space-between;font:600 8px/1 var(--font-mono);color:var(--dim)}
.band-f b{color:var(--ink-2);font-weight:600}

/* Flat refresh: one accent, solid surfaces, no shadow. The panel is a tool,
   not a card on a marketing page. Text is larger and the spacing is even. */
.body{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}
.panel{
  --acc:#4cc98a;--acc-2:#4cc98a;
  --line:#293a31;--line-strong:#3b5447;
  --ink:#f2f7f4;--ink-2:#d5e5db;--dim:#9aada1;--dim-2:#9aada1;
  --card:#151d18;--bg-hi:#151d18;--bg-lo:#0d1411;
  width:400px;max-width:calc(100vw - 32px);border-radius:12px;
  background:var(--bg-lo);border:1px solid var(--line-strong);
  box-shadow:none;font:13px/1.5 var(--font-ui);
}
.panel[data-theme="carbon"]{--acc:#4cc98a;--acc-2:#4cc98a;--bg-hi:#151d18;--bg-lo:#0d1411}
.panel[data-theme="aurora"]{--acc:#2dd4bf;--acc-2:#2dd4bf;--bg-hi:#0f1d1c;--bg-lo:#0a1514}
.panel[data-theme="sunset"]{--acc:#f59e6b;--acc-2:#f59e6b;--bg-hi:#221512;--bg-lo:#160d0b}
.panel[data-theme="ice"]{--acc:#67c9e8;--acc-2:#67c9e8;--bg-hi:#0f1b23;--bg-lo:#0a1319}
.panel[data-theme="violet"]{--acc:#b79bf0;--acc-2:#b79bf0;--bg-hi:#1a1424;--bg-lo:#120d1a}
.panel[data-theme="rgb"]{--acc:hsl(var(--nt-hue) 88% 64%);--acc-2:hsl(calc(var(--nt-hue) + 46) 92% 72%);--line:color-mix(in srgb,var(--acc) 22%,transparent);--line-strong:color-mix(in srgb,var(--acc) 40%,transparent);--bg-hi:#16111c;--bg-lo:#0c0910;animation:nt-boot .42s cubic-bezier(.2,.9,.25,1) both,nt-rgb-hue 8s linear infinite}
.head{padding:14px 14px 11px;gap:10px}
.head::after{left:14px;right:14px}
.mark{width:30px;height:30px;border-radius:8px}
.title{font-size:14px;letter-spacing:.08em}
.sub{font-size:10px;letter-spacing:.05em;margin-top:3px}
.txtbtn{min-width:30px;height:26px;padding:0 6px;font-size:9.5px}
.chips{padding:0 14px 12px;gap:7px}
.chip{padding:6px 10px;border-radius:6px;font-size:10px;letter-spacing:.05em}
.pace{font-size:9px}
.tab{padding:11px 3px 10px;font-size:11px;letter-spacing:.06em}
.views{padding:14px 14px 16px}
.view-head{margin:0 0 12px;padding-bottom:8px}
.view-head span{font-size:10px;letter-spacing:.08em}
.view-head b{font-size:9px}
.hero{padding:10px 2px 14px}
.stat b{font-size:32px}
.stat b.mid{font-size:24px}
.stat span{font-size:9px;letter-spacing:.1em;margin-top:7px}
.card{padding:12px 12px 13px;margin-bottom:11px;border-radius:10px;box-shadow:none}
.card:hover{box-shadow:none}
.made{margin-left:auto;font:600 8.5px/1.2 var(--font-ui);letter-spacing:.04em;color:var(--dim-2)}
.card-h{gap:4px 8px;margin-bottom:10px}
.card-t{font-size:10px;letter-spacing:.1em}
.card-s{font-size:9.5px}
.card-age{font-size:9px}
.line{font-size:12px;gap:8px}
.line b{min-width:46px}
.empty{font-size:11.5px}
.row{font-size:12px;padding:5px 0;gap:12px}
.row b{font-size:12px}
.set{padding:6px 0}
.set-lbl{font-size:11.5px}
.set-lbl i{font-size:9.5px}
.num{width:66px;padding:5px 7px;border-radius:6px;font-size:12px}
.sw{width:38px;height:20px}
.sw::after{width:14px;height:14px;top:2px;left:2px}
.sw[aria-checked="true"]::after{transform:translateX(18px)}
.themes{gap:8px;margin:4px 0 12px}
.theme{height:26px;border-radius:6px}
.seg{gap:6px;margin-bottom:10px}
.seg button{padding:8px 4px;border-radius:6px;font-size:10px;letter-spacing:.04em}
.card-actions .act{padding:8px 10px;border-radius:6px;font-size:10px;letter-spacing:.05em}
.band{padding:10px 11px;border-radius:8px;background:var(--card)}
.band-h{font-size:9px;letter-spacing:.08em}
.band-h b{font-size:13px}
.band-f{font-size:9px}
.band-bar{height:6px;border-radius:0;background:#23332a}
.foot{padding:9px 14px;font-size:9px;letter-spacing:.04em}
.history{padding:8px 14px 0;font-size:10px}
.upd{padding:3px 6px}
.upd span{font-size:9px;letter-spacing:.05em}
.upd[data-newer="true"]{animation:none}
.kbd{font-size:9px;padding:2px 5px;border-radius:4px}
.info-row{font-size:11.5px;padding:5px 0;gap:12px}
.foot .warnline{font-size:9px}
.size-hint{font-size:10px}

/* Stats chart: a fixed 0-100 cp scale, so a taller bar always means a worse
   game and two panels can be compared without guessing the scale. */
.opening-list{display:grid;gap:2px;margin-top:7px;padding-top:5px;border-top:1px solid var(--line)}
.opening-cap{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:7px;font:700 8px/1.4 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.opening-sort{all:unset;cursor:pointer;padding:2px 6px;border-radius:5px;border:1px solid var(--line);color:var(--dim-2);font:700 8px/1.3 var(--font-ui);letter-spacing:.06em;text-transform:lowercase}
.opening-sort:hover,.opening-sort:focus-visible{color:var(--acc-2);border-color:var(--line-strong)}
.opening-row{all:unset;display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:8px;align-items:baseline;padding:4px 2px;cursor:pointer;border-radius:4px;font:500 10px/1.45 var(--font-ui);color:var(--dim)}
.opening-row:hover{background:var(--acc-dim);color:var(--ink-2)}
.opening-row:focus-visible{outline:2px solid var(--acc);outline-offset:0}
.opening-row[aria-current="true"]{color:var(--ink);background:var(--acc-dim)}
.opening-row b{font:600 10px/1.45 var(--font-mono);color:var(--ink-2)}
.opening-row i{font:600 8px/1.4 var(--font-ui);font-style:normal;color:var(--dim-2)}
.time-cap{margin-top:7px}
.worst-list{display:grid;gap:2px;margin-top:2px}
.worst-row{all:unset;box-sizing:border-box;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 8px;align-items:baseline;width:100%;padding:6px 2px;border-bottom:1px solid var(--line);border-radius:4px;cursor:pointer;font:500 11px/1.45 var(--font-ui);color:var(--dim)}
.worst-row:last-child{border-bottom:0}
.worst-row:hover{background:var(--acc-dim);color:var(--ink-2)}
.worst-row:focus-visible{outline:2px solid var(--acc);outline-offset:0}
.worst-row[aria-current="true"]{background:var(--acc-dim)}
.worst-row[data-unknown="true"]{cursor:default}
.worst-row[data-unknown="true"]:hover{background:none;color:var(--dim)}
.worst-row .wr-main{display:grid;gap:1px;min-width:0}
.worst-row .wr-head{display:flex;flex-wrap:wrap;gap:2px 6px;align-items:baseline;min-width:0}
.worst-row .wr-head b{font:600 11px/1.45 var(--font-ui);color:var(--ink-2)}
.worst-row .wr-head span{font:500 10.5px/1.45 var(--font-mono);color:var(--dim)}
.worst-row .wr-meta{font:600 10px/1.45 var(--font-mono);color:var(--ink-2);white-space:nowrap;text-align:right}
.worst-row i{display:block;font:500 10.5px/1.4 var(--font-ui);font-style:normal;color:var(--dim-2);overflow-wrap:anywhere}
.drill-list{display:grid;gap:2px;margin-top:2px}
.drill-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 8px;align-items:start;width:100%;padding:6px 2px;border-bottom:1px solid var(--line);font:500 11px/1.45 var(--font-ui);color:var(--dim)}
.drill-row:last-child{border-bottom:0}
.drill-main{display:grid;gap:2px;min-width:0}
.drill-title{all:unset;box-sizing:border-box;min-width:0;font:600 11px/1.45 var(--font-ui);color:var(--ink-2);overflow-wrap:anywhere}
button.drill-title{cursor:pointer}
button.drill-title:hover{color:var(--acc)}
button.drill-title:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
button.drill-title[aria-current="true"]{color:var(--acc)}
.drill-detail{font:500 10.5px/1.4 var(--font-ui);color:var(--dim-2);overflow-wrap:anywhere}
.drill-meta{font:600 9px/1.4 var(--font-mono);color:var(--dim);text-transform:lowercase}
.drill-row[data-status="due"] .drill-meta{color:var(--acc)}
.drill-acts{display:flex;gap:4px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
.drill-btn{all:unset;box-sizing:border-box;padding:4px 7px;border-radius:6px;border:1px solid var(--line-strong);background:rgba(255,255,255,.03);color:var(--ink-2);font:700 8.5px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;cursor:pointer;transition:border-color .15s,color .15s,background .15s}
.drill-btn:hover{border-color:var(--acc);color:var(--acc);background:var(--acc-dim)}
.drill-btn:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
@media (max-width:420px){.drill-row{grid-template-columns:minmax(0,1fr)}.drill-acts{justify-content:flex-start}}
.drill-forecast{display:grid;gap:4px;margin:0 0 7px}
.drill-forecast-bars{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:4px;align-items:end;height:30px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.drill-forecast-col{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:2px;height:100%;min-width:0}
.drill-forecast-col b{font:600 8px/1 var(--font-mono);color:var(--ink-2);font-variant-numeric:tabular-nums}
.drill-forecast-col i{display:block;width:100%;max-width:16px;min-height:2px;background:var(--acc);border-radius:2px 2px 0 0;transform-origin:50% 100%;transition:transform .16s ease-out}
.drill-forecast-col[data-today="1"] i{background:var(--ink-2)}
.drill-forecast-col.zero b{color:var(--dim-2);font-weight:500}
.drill-forecast-col.zero i{background:var(--line-strong)}
.drill-forecast-caption{display:flex;align-items:baseline;justify-content:space-between;gap:6px;font:600 8px/1.3 var(--font-mono);color:var(--dim-2);text-transform:lowercase}
.drill-forecast-caption b{color:var(--acc)}
@media (prefers-reduced-motion: reduce){.drill-forecast-col i{transition:none}}
.review-tip{margin:7px 0 0;padding-left:7px;border-left:2px solid var(--acc);font:500 11.5px/1.4 var(--font-ui);color:var(--ink-2);overflow-wrap:anywhere}
.review-tip[hidden]{display:none}
.review-flags{display:flex;flex-direction:column;gap:3px;margin-top:9px}
.review-flags:empty{display:none}
.rfrow{display:flex;align-items:baseline;gap:6px;padding:4px 0;border-top:1px solid var(--line);font:500 11px/1.3 var(--font-ui);color:var(--ink-2);min-width:0}
.rfrow:first-child{border-top:0}
.rfrow .rfn{flex:none;min-width:24px;color:var(--dim);font-variant-numeric:tabular-nums}
.rfrow .rfs{flex:none;color:var(--ink);font-weight:700}
.rfrow .mq{flex:none;padding:1px 5px;border-radius:99px;border:1px solid var(--line);font:700 8.5px/1.3 var(--font-ui);letter-spacing:.05em;text-transform:lowercase}
.rfrow .mq.warn{color:var(--ink-warn);border-color:color-mix(in srgb,var(--warn) 32%,transparent)}
.rfrow .mq.bad{color:var(--ink-bad);border-color:color-mix(in srgb,var(--bad) 32%,transparent)}
.rfrow .rfc{flex:none;color:var(--ink-bad);font-variant-numeric:tabular-nums}
.rfrow .rfb{margin-left:auto;min-width:0;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.opening-leak{all:unset;display:block;box-sizing:border-box;width:100%;padding:6px 2px;border-bottom:1px solid var(--line);cursor:pointer;border-radius:4px}
.opening-leak:last-child{border-bottom:0}
.opening-leak:hover{background:var(--acc-dim)}
.opening-leak:focus-visible{outline:2px solid var(--acc);outline-offset:0}
.opening-leak[aria-current="true"]{background:var(--acc-dim)}
.opening-leak .ol-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font:500 10px/1.45 var(--font-ui);color:var(--dim)}
.opening-leak .ol-top b{font:600 10px/1.45 var(--font-mono);color:var(--ink-2);white-space:nowrap}
.opening-leak i{display:block;margin-top:2px;font:500 11px/1.4 var(--font-ui);font-style:normal;color:var(--dim);overflow-wrap:anywhere}
.hour-cap{margin-left:0}
.hour-strip{display:grid;grid-template-columns:repeat(6,1fr);gap:5px;align-items:end;height:42px;margin:0 0 8px;padding:0 2px;border-bottom:1px solid var(--line)}
.hour-cell{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;gap:2px;min-width:0}
.hour-cell i{display:block;width:100%;max-width:32px;background:var(--acc);border-radius:1px 1px 0 0;min-height:1px}
.hour-cell.empty i{background:var(--line-strong)}
.hour-cell span{font:600 8px/1 var(--font-mono);color:var(--dim-2);white-space:nowrap;letter-spacing:-.02em}
.rating-card{margin:0;padding:0}
.rating-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.rating-head span{font:700 8px/1.4 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;color:var(--dim-2)}
.rating-head b{font:600 11px/1.4 var(--font-mono);color:var(--acc)}
.rating-path{height:58px;margin:1px 0 0}
.rating-svg{display:block;width:100%;height:58px}
.rating-svg .grid{stroke:var(--line-strong);stroke-width:.5;opacity:.65}
.rating-svg .line{fill:none;stroke:var(--acc);stroke-width:1.5;vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round}
.rating-svg .dot{fill:var(--acc)}
.rating-svg .peak{fill:var(--warn)}
.rating-meta{display:flex;justify-content:space-between;gap:5px;font:500 8px/1.4 var(--font-mono);color:var(--dim-2);letter-spacing:.01em}
.rating-meta b{color:var(--ink-2);font-weight:600}
.rating-path .empty{font:500 9px/58px var(--font-ui);color:var(--dim-2);text-align:center}
.rating-svg .point{fill:var(--dim-2);opacity:.7}
.rating-pace{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 7px;margin-top:7px;padding-top:7px;border-top:1px solid var(--line);font:500 9px/1.4 var(--font-ui);color:var(--dim-2)}
.rating-pace .rp-k{font:700 8px/1.4 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;color:var(--dim-2)}
.rating-pace b{font:600 10px/1.4 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--acc)}
.rating-pace b.down{color:var(--ink-bad)}
.rating-pace b.flat{color:var(--ink-warn)}
.rating-pace .rp-note{flex:1 1 100%;min-width:0}
.side-list{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:7px 0 2px}
.opening-colors{display:grid;gap:2px;margin:4px 0 8px}
.side-row{display:grid;gap:1px;padding:5px 7px;border:1px solid var(--line);background:var(--card);font:500 10px/1.4 var(--font-ui);color:var(--dim)}
.side-row span{font:700 8px/1.4 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.side-row b{font:600 11px/1.4 var(--font-mono);color:var(--ink-2)}
.side-row i{font:600 8px/1.4 var(--font-ui);font-style:normal;color:var(--dim-2)}
.stats-filter{display:flex;gap:6px;padding:0 0 7px}
.stats-filter label{display:flex;align-items:center;gap:4px;flex:1;min-width:0;font:700 8px/1 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.stats-filter select{min-width:0;flex:1;padding:3px 4px;border-radius:5px;border:1px solid var(--line);background:var(--bg-hi);color:var(--ink-2);font:11px/1.2 var(--font-mono)}
.chart-cap{display:flex;justify-content:space-between;gap:8px;margin:0 0 6px 42px;
  font:600 9px/1.2 var(--font-ui);letter-spacing:.05em;color:var(--dim-2);text-transform:lowercase}
.chart-wrap{display:grid;grid-template-columns:34px minmax(0,1fr);gap:7px;align-items:stretch}
.chart-y{display:flex;flex-direction:column;justify-content:space-between;padding:1px 0;
  font:600 9px/1 var(--font-mono);color:var(--dim-2);text-align:right;font-variant-numeric:tabular-nums}
.chart{display:flex;align-items:flex-end;gap:4px;height:88px;padding:8px 0 0;margin:0;
  border-bottom:1px solid var(--line-strong)}
.bar{flex:1 1 0;min-width:3px;border-radius:2px 2px 0 0;background:var(--dim-2);opacity:1}
.bar.win{background:var(--acc)}
.bar.loss{background:var(--bad)}
.bar.draw{background:var(--warn)}
.bar.empty{height:2px;background:var(--line-strong)}
.chart-x{display:flex;justify-content:space-between;margin:5px 0 7px 41px;
  font:600 9px/1 var(--font-ui);letter-spacing:.05em;color:var(--dim-2);text-transform:lowercase}

/* Stats summary: three numbers on one flat strip. They answer the common
   question before the charts, and leave the detail rows for context. */
.stats-sum{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:0 0 9px;
  border:1px solid var(--line);border-radius:10px;background:var(--card)}
.stats-sum div{min-width:0;padding:9px 10px 8px;border-right:1px solid var(--line)}
.stats-sum div:last-child{border-right:0}
.stats-sum b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  font:700 21px/1.15 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink)}
.stats-sum span{display:block;margin-top:5px;font:700 8px/1 var(--font-ui);
  letter-spacing:.12em;text-transform:lowercase;color:var(--dim)}
.stats-record{display:flex;align-items:baseline;justify-content:space-between;gap:8px;
  margin:0 1px 9px;font:500 10px/1.4 var(--font-mono);color:var(--dim-2)}
.stats-record b{font-weight:600;color:var(--ink-2)}

/* Spread: six fixed loss bands. A taller bar is more games, so consistency
   reads as one tall centre and tilt reads as a long tail to the right. */
.spread-cap{display:flex;align-items:baseline;justify-content:space-between;gap:8px;
  margin:0 0 6px;font:700 8.5px/1.3 var(--font-ui);letter-spacing:.06em;
  text-transform:lowercase;color:var(--dim-2)}
.spread-cap b{font:600 9.5px/1.3 var(--font-mono);letter-spacing:0;text-transform:none;color:var(--acc)}
.spread-chart{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;align-items:end;
  height:58px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.spread-cell{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;
  gap:3px;height:100%;min-width:0}
.spread-cell b{font:600 8.5px/1 var(--font-mono);color:var(--ink-2);font-variant-numeric:tabular-nums}
.spread-cell i{display:block;width:100%;max-width:34px;min-height:2px;background:var(--acc);border-radius:2px 2px 0 0}
.spread-cell.zero b{color:var(--dim-2);font-weight:500}
.spread-cell.zero i{background:var(--line-strong)}
.spread-axis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px;margin:5px 0 0;
  font:600 8px/1 var(--font-mono);color:var(--dim-2);text-align:center;font-variant-numeric:tabular-nums}

/* Length: three bands, score up the bar. A short game that scores well says
   the opening is fine; a long game that scores well says the endgame is. */
.length-chart{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;align-items:end;
  height:58px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.length-cell{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;
  gap:3px;height:100%;min-width:0}
.length-cell b{font:600 8.5px/1 var(--font-mono);color:var(--ink-2);font-variant-numeric:tabular-nums}
.length-cell i{display:block;width:100%;max-width:34px;min-height:2px;background:var(--acc);border-radius:2px 2px 0 0}
.length-cell.zero b{color:var(--dim-2);font-weight:500}
.length-cell.zero i{background:var(--line-strong)}
.length-axis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:5px 0 0;
  font:600 8px/1 var(--font-mono);color:var(--dim-2);text-align:center;font-variant-numeric:tabular-nums}

/* Blocks: four five-game slices. A tall bar is a strong block, so a top-heavy
   left side and a short right side show a night that faded. Fixed slots keep
   the shape stable; a short block says how many games it holds. */
.block-chart{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;align-items:end;
  height:60px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.block-cell{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;
  gap:3px;height:100%;min-width:0}
.block-cell b{font:600 9.5px/1 var(--font-mono);color:var(--ink-2);font-variant-numeric:tabular-nums}
.block-cell i{display:block;width:100%;max-width:38px;min-height:2px;background:var(--acc);border-radius:2px 2px 0 0}
.block-cell.partial b{color:var(--dim)}
.block-cell.partial i{background:var(--dim-2)}
.block-cell.zero b{color:var(--dim-2);font-weight:500}
/* Level check: five fixed bands of play above or below the account rating. */
.level-chart{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px;align-items:end;
  height:60px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.level-chart .block-cell b{font-size:10px}
/* Rivals: score by opponent strength against the account rating. */
.rival-chart{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;align-items:end;
  height:60px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.rival-chart .block-cell b{font-size:10px}
.block-cell.zero i{background:var(--line-strong)}
.block-axis{display:flex;justify-content:space-between;margin:5px 0 0;
  font:600 8px/1 var(--font-ui);letter-spacing:.05em;color:var(--dim-2);text-transform:lowercase}
.session-chart{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px;align-items:end;
  height:60px;padding:0 1px;border-bottom:1px solid var(--line-strong)}
.session-chart .block-cell i{max-width:30px}

/* Next study: one action, not another table. The accent edge makes it the
   first thing the eye lands on after the summary. Flat surface, no shadow. */
.next{display:flex;align-items:center;gap:12px;margin:0 0 10px;padding:11px 12px 11px 14px;
  border:1px solid var(--line-strong);border-left:3px solid var(--acc);border-radius:8px;
  background:var(--card)}
.next-main{flex:1 1 auto;min-width:0}
.next-kicker{display:block;font:800 9px/1.2 var(--font-ui);letter-spacing:.12em;text-transform:lowercase;color:var(--acc)}
.next-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:4px;
  font:700 18px/1.15 var(--font-mono);letter-spacing:-.01em;color:var(--ink)}
.next-meta{display:block;margin-top:3px;font:500 10.5px/1.35 var(--font-ui);color:var(--dim)}
.next-act{all:unset;flex:none;padding:8px 11px;border-radius:6px;cursor:pointer;text-align:center;
  border:1px solid var(--acc);background:var(--acc);color:var(--ink-on-acc);
  font:800 9px/1 var(--font-ui);letter-spacing:.07em;text-transform:lowercase}
.next-act:hover{background:var(--acc-2);border-color:var(--acc-2)}
.next-act:disabled{background:transparent;border-color:var(--line-strong);color:var(--dim-2);cursor:default}
.next[data-state="empty"]{border-left-color:var(--line-strong)}
.next[data-state="empty"] .next-kicker{color:var(--dim-2)}
.filter-line{display:flex;align-items:center;justify-content:space-between;gap:8px;
  margin:-2px 0 10px;padding:5px 2px 6px;border-bottom:1px solid var(--line);
  font:600 9.5px/1.3 var(--font-ui);color:var(--dim)}
.filter-line[hidden]{display:none}
.filter-line b{color:var(--acc-2);font-family:var(--font-mono);font-weight:600}
.filter-clear{all:unset;flex:none;padding:3px 6px;border-radius:4px;cursor:pointer;
  color:var(--acc-2);font:700 8.5px/1.3 var(--font-ui);letter-spacing:.06em;text-transform:lowercase}
.filter-clear:hover,.filter-clear:focus-visible{background:var(--acc-dim)}
.doctor-line{display:flex;align-items:baseline;justify-content:space-between;gap:8px;
  margin:7px 0 3px;padding:5px 7px;border-radius:5px;background:rgba(255,255,255,.025);
  font:600 9.5px/1.35 var(--font-ui);color:var(--dim)}
.doctor-line[hidden]{display:none}
.doctor-line[data-state="ok"]{color:var(--acc)}
.doctor-line[data-state="warn"]{color:var(--ink-warn)}
.doctor-line[data-state="bad"]{color:var(--ink-bad)}
.card-s[data-state="checking"]{display:inline-flex;align-items:center;gap:5px;color:var(--info)}
.card-s[data-state="checking"]::before{content:'';width:8px;height:8px;border-radius:50%;
  border:1.5px solid color-mix(in srgb,var(--info) 35%,transparent);border-top-color:var(--info);
  animation:nt-spin .8s linear infinite}
.card-s[data-state="ok"]{color:var(--acc)}
.card-s[data-state="warn"]{color:var(--ink-warn)}
.card-s[data-state="bad"]{color:var(--ink-bad)}
.card.clock-card[data-state="watch"] .card-s{color:var(--ink-warn)}
.card.clock-card[data-state="low"] .card-s{color:var(--ink-bad)}
.card.clock-card[data-state="low"]::before{background:var(--bad)}
@keyframes nt-spin{to{transform:rotate(360deg)}}

/* A 360 px screen is a real target, not a squeezed desktop. The panel keeps a
   16 px gutter and the action moves under the label instead of overflowing. */
@media (max-width:380px){
  .panel{max-width:calc(100vw - 16px);border-radius:10px}
  .head{padding:12px 10px 10px;gap:7px}
  .chips{padding:0 10px 10px;gap:5px}
  .chip{padding:5px 8px;font-size:9.5px}
  .views{padding:12px 10px 14px}
  .stats-sum div{padding:9px 7px 8px}
  .stats-sum b{font-size:20px}
  .stats-sum span{font-size:7.5px;letter-spacing:.08em}
  .verdict-h b{font-size:17px}
  .verdict-f b{font-size:12px}
  .block-cell b{font-size:9px}
  .next{padding:10px;gap:8px;flex-wrap:wrap}
  .next-name{font-size:16px}
  .next-act{width:100%;padding:9px 10px}
  .card{padding:11px 10px 12px}
  .foot{padding:8px 10px}
  .foot > span:first-child{white-space:nowrap}
  .foot .made{font-size:9px;letter-spacing:.02em;white-space:nowrap}
  .opening-row{grid-template-columns:minmax(0,1fr) auto;gap:3px 8px}
  .opening-row i{grid-column:1 / -1}
}

/* Paper is the default study surface: warm stock, dark ink, one deep green.
   The six dark skins stay available in Tune. No gradient and no shadow. */
.panel[data-theme="paper"]{
  --acc:#246b46;--acc-2:#1b5537;
  --line:#ddd5c5;--line-strong:#b9ad97;
  --ink:#1c241f;--ink-2:#3b463f;--dim:#58645c;--dim-2:#626e66;
  --warn:#7a4f00;--bad:#a32626;--info:#0b5a80;
  --ink-warn:color-mix(in srgb,var(--warn) 70%,var(--ink));
  --ink-bad:color-mix(in srgb,var(--bad) 78%,var(--ink));
  --ink-on-acc:#fbf8f1;
  --card:#fbf8f1;--bg-hi:#f7f2e8;--bg-lo:#f2ede2;
  --surface-2:#f5f0e4;--surface-3:#ece5d7;--track:#e2dacb;
  --verdict-white:#fbf8f1;--verdict-black:#1b211d;
  --font-ui:Georgia,'Times New Roman',serif;
  --font-display:Georgia,'Times New Roman',serif;
  color-scheme:light;
  background:var(--bg-lo);
}
.panel[data-theme="paper"] .title{letter-spacing:.04em}
.panel[data-theme="paper"] .sub{letter-spacing:.04em}
.panel[data-theme="paper"] .head::after{background:var(--line)}
.panel[data-theme="paper"] .tab{padding:11px 3px 10px;font-size:11px;letter-spacing:.06em}
.panel[data-theme="paper"] .tabs{background:#f7f2e8;border-color:var(--line)}
.panel[data-theme="paper"] .tab:hover{background:var(--acc-dim);color:var(--acc-2)}
.panel[data-theme="paper"] .tab[aria-selected="true"]{color:var(--acc);border-bottom-color:var(--acc)}
.panel[data-theme="paper"] .txtbtn{background:#fbf8f1;border-color:var(--line)}
.panel[data-theme="paper"] .chip{background:#fbf8f1;border-color:var(--line)}
.panel[data-theme="paper"] .chip.on{background:var(--acc-dim);color:var(--acc);border-color:var(--line-strong)}
.panel[data-theme="paper"] .chip.afk.on{color:var(--ink-on-acc);background:var(--acc)}
.panel[data-theme="paper"] .race-line{background:#e2dacb}
.panel[data-theme="paper"] .band{background:#f7f2e8}
.panel[data-theme="paper"] .band-bar{background:#e2dacb}
.panel[data-theme="paper"] .seg button{background:#fbf8f1;border-color:var(--line)}
.panel[data-theme="paper"] .num{background:#fffdf8;color:var(--ink);border-color:var(--line-strong)}
.panel[data-theme="paper"] .sw{background:#ece5d7;border-color:var(--line-strong)}
.panel[data-theme="paper"] .sw::after{background:#8f998f}
.panel[data-theme="paper"] .sw[aria-checked="true"]{background:var(--acc-dim);border-color:var(--acc)}
.panel[data-theme="paper"] .sw[aria-checked="true"]::after{background:var(--acc)}
.panel[data-theme="paper"] .theme{border-color:var(--line-strong)}
.panel[data-theme="paper"] .th-paper i{background:#f2ede2;border-right:1px solid #ddd5c5}
.panel[data-theme="paper"] .card,
.panel[data-theme="paper"] .verdict,
.panel[data-theme="paper"] .stats-sum,
.panel[data-theme="paper"] .next{background:var(--card)}
.panel[data-theme="paper"] .row,
.panel[data-theme="paper"] .set,
.panel[data-theme="paper"] .info-row{border-bottom-color:var(--line)}
.panel[data-theme="paper"] .opening-row:hover,
.panel[data-theme="paper"] .opening-row[aria-current="true"]{background:var(--acc-dim)}
.panel[data-theme="paper"] .filter-line{border-bottom-color:var(--line)}
.panel[data-theme="paper"] .doctor-line{background:#f5f0e4}
.panel[data-theme="paper"] .card-actions .act{background:#fbf8f1;border-color:var(--line-strong)}
.panel[data-theme="paper"] .stats-sum div{border-color:var(--line)}
.panel[data-theme="paper"] .stats-record{color:var(--dim)}
.panel[data-theme="paper"] .size-hint{background:#1c241f;color:#fbf8f1;border-color:#3b463f}
.panel[data-theme="paper"] .verdict-h b{color:var(--ink)}
.panel[data-theme="paper"] .verdict-f{color:var(--dim)}

@media (max-width:380px){
  .verdict-f{flex-wrap:wrap}
  .verdict-f b{margin-left:0}
}

/* 1.136 UI pass: a scoresheet HUD. Bigger type, one accent, a real eval bar,
   a sliding tab thumb and calm motion. Flat surfaces, no shadow. */
.panel,.panel[data-theme="carbon"]{
  --acc:#7fd48a;--acc-2:#a9e6b0;
  --acc-dim:color-mix(in srgb,var(--acc) 14%,transparent);
  --line:#25342c;--line-strong:#3a5044;
  --ink:#f1f7f2;--ink-2:#cfe0d5;--dim:#9db0a4;--dim-2:#93a69a;
  --warn:#f2b84b;--bad:#ff7b72;--info:#6cc4f5;
  --ink-warn:color-mix(in srgb,var(--warn) 45%,var(--ink));
  --ink-bad:color-mix(in srgb,var(--bad) 45%,var(--ink));
  --ink-on-acc:#07130c;
  --card:#141c17;--bg-hi:#151d18;--bg-lo:#0d1411;
  --surface-2:#1b251f;--surface-3:#0a100d;--track:#223029;
  --verdict-white:#f2efe4;--verdict-black:#0a0f0c;
  --font-ui:"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,sans-serif;
  --font-display:"Bahnschrift","DIN Alternate","Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;
  --font-mono:"Cascadia Mono","Cascadia Code",ui-monospace,SFMono-Regular,Consolas,monospace;
  width:400px;max-width:calc(100vw - 32px);border-radius:14px;
  background:var(--bg-lo);border:1px solid var(--line-strong);
  box-shadow:none;font:13.5px/1.45 var(--font-ui);color:var(--ink);
}
.panel[data-theme="aurora"]{--acc:#3fe0c5;--acc-2:#8ff0dd;--bg-hi:#0f1d1c;--bg-lo:#0a1514;--card:#101f1e;--surface-2:#162a28;--surface-3:#071110;--track:#1d3836;--line:#1f3a38;--line-strong:#2f5753;--ink:#eefaf7;--ink-2:#c9ece5;--dim:#93b3ae;--dim-2:#8aaba6}
.panel[data-theme="sunset"]{--acc:#f59e6b;--acc-2:#ffc09a;--bg-hi:#221512;--bg-lo:#160d0b;--card:#211512;--surface-2:#2c1c17;--surface-3:#100908;--track:#3a2620;--line:#3a2620;--line-strong:#573a30;--ink:#fff3ea;--ink-2:#f6d8c7;--dim:#b59c90;--dim-2:#ab9388}
.panel[data-theme="ice"]{--acc:#67c9e8;--acc-2:#a5e4f7;--bg-hi:#0f1b23;--bg-lo:#0a1319;--card:#0f1c24;--surface-2:#152630;--surface-3:#070f14;--track:#1b3340;--line:#1c3441;--line-strong:#2b4f62;--ink:#eefaff;--ink-2:#c9e9f6;--dim:#93aebb;--dim-2:#8aa5b2}
.panel[data-theme="violet"]{--acc:#b79bf0;--acc-2:#d6c2ff;--bg-hi:#1a1424;--bg-lo:#120d1a;--card:#191323;--surface-2:#221a30;--surface-3:#0c0812;--track:#2d2340;--line:#2d2340;--line-strong:#463665;--ink:#f7f0ff;--ink-2:#ddcbf2;--dim:#a99bb8;--dim-2:#a092b0}
.panel[data-theme="rgb"]{--card:#141019;--surface-2:#1c1624;--surface-3:#0a070e;--track:#2a2136;--line:color-mix(in srgb,var(--acc) 22%,transparent);--line-strong:color-mix(in srgb,var(--acc) 40%,transparent);--ink:#f6f7ff;--ink-2:#d9dcf0;--dim:#a3a6bd;--dim-2:#9a9db4}

.head{padding:12px 12px 10px;gap:8px;align-items:center}
.head::after{left:12px;right:12px;background:var(--line)}
.mark{width:32px;height:32px;border-radius:10px;background:var(--acc-dim);border:1px solid color-mix(in srgb,var(--acc) 34%,transparent);color:var(--acc)}
.mark svg{width:19px;height:19px}
.mark .dot{width:8px;height:8px;right:-3px;top:-3px;outline:2px solid var(--bg-lo);background:var(--dim-2)}
.panel[data-state="running"] .mark .dot{background:var(--acc);animation:nt-pulse 1.7s ease-in-out infinite}
.panel[data-state="paused"] .mark .dot{background:var(--warn)}
.panel[data-state="warn"] .mark .dot{background:var(--bad)}
.brand{min-width:0}
.title{font:700 14px/1.1 var(--font-display);letter-spacing:.06em;text-transform:lowercase;color:var(--ink)}
.sub{margin-top:3px;font:600 10px/1 var(--font-ui);letter-spacing:.04em;text-transform:lowercase;color:var(--dim-2)}
.sub b{color:var(--acc-2)}
.state-pill{flex:none;display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 8px;border-radius:999px;border:1px solid var(--line);background:var(--surface-2);color:var(--dim);font:700 10px/1 var(--font-ui);letter-spacing:.03em;text-transform:lowercase;white-space:nowrap}
.state-pill::before{content:'';width:6px;height:6px;border-radius:50%;background:var(--dim-2)}
.state-pill[data-state="running"]{color:var(--acc-2);border-color:color-mix(in srgb,var(--acc) 34%,transparent);background:var(--acc-dim)}
.state-pill[data-state="running"]::before{background:var(--acc)}
.state-pill[data-state="paused"]{color:var(--ink-warn);border-color:color-mix(in srgb,var(--warn) 34%,transparent)}
.state-pill[data-state="paused"]::before{background:var(--warn)}
.state-pill[data-state="warn"]{color:var(--ink-bad);border-color:color-mix(in srgb,var(--bad) 34%,transparent)}
.state-pill[data-state="warn"]::before{background:var(--bad)}
.head:has(.upd:not([hidden])) .state-pill{display:none}
.txtbtn{min-width:0;height:28px;padding:0 9px;border-radius:8px;background:var(--surface-2);border:1px solid var(--line);color:var(--dim);font:700 10.5px/1 var(--font-ui);letter-spacing:.03em;text-transform:lowercase;transition:color .15s,background .15s,border-color .15s,transform .12s}
.txtbtn:hover{color:var(--ink);background:var(--surface-3);border-color:var(--line-strong)}
.txtbtn:active{transform:scale(.95)}
.txtbtn.stop{color:var(--ink-bad);border-color:color-mix(in srgb,var(--bad) 30%,var(--line));background:color-mix(in srgb,var(--bad) 10%,transparent)}
.txtbtn.stop:hover{color:var(--bad);background:color-mix(in srgb,var(--bad) 18%,transparent);border-color:color-mix(in srgb,var(--bad) 50%,transparent)}
.upd{height:24px;padding:0 8px;font-size:10px;border-radius:999px}
.upd span{font-size:9.5px;letter-spacing:.03em}

.chips{display:flex;align-items:center;gap:6px;padding:0 12px 10px;flex-wrap:nowrap}
.chip{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 10px;border-radius:999px;background:var(--surface-2);border:1px solid var(--line);color:var(--dim);font:700 10.5px/1 var(--font-ui);letter-spacing:.03em;text-transform:lowercase;transition:color .15s,background .15s,border-color .15s,transform .12s}
.chip:hover{color:var(--ink);border-color:var(--line-strong)}
.chip:active{transform:scale(.96)}
.chip .k{color:color-mix(in srgb,currentColor 60%,transparent);margin-right:0}
.chip.on{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 36%,transparent)}
.chip.afk.on{color:var(--ink-on-acc);background:var(--acc);border-color:var(--acc)}
.chip.legit{cursor:default;color:var(--dim-2);border-style:dashed}
.chip.legit:hover{color:var(--dim-2);border-color:var(--line)}
.chip.mode{color:var(--dim);border-color:var(--line)}
.chip.mode[aria-pressed="true"]{color:var(--acc-2);background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 36%,transparent)}
.chip.auto:not(.on){color:var(--ink-warn);border-color:color-mix(in srgb,var(--warn) 34%,transparent)}
.chip-dot{width:6px;height:6px;border-radius:50%;background:var(--dim-2);flex:none}
.chip.on .chip-dot{background:var(--acc)}
.chip.afk.on .chip-dot{background:var(--ink-on-acc)}
.pace{margin-left:auto;font:600 10.5px/1 var(--font-mono);letter-spacing:.02em;color:var(--dim-2);font-variant-numeric:tabular-nums}

.tabs{position:relative;flex:none;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;margin:0 12px 12px;padding:3px;border:1px solid var(--line);border-radius:10px;background:var(--surface-3);overflow:hidden}
.tabs::after{content:'';position:absolute;top:3px;bottom:3px;left:3px;width:calc((100% - 6px) / 4);border-radius:7px;background:var(--acc-dim);border:1px solid color-mix(in srgb,var(--acc) 34%,transparent);transform:translateX(calc(var(--rail-index,0) * 100%));transition:transform .22s cubic-bezier(.2,.9,.25,1);pointer-events:none}
.tabs[data-index="0"]{--rail-index:0}
.tabs[data-index="1"]{--rail-index:1}
.tabs[data-index="2"]{--rail-index:2}
.tabs[data-index="3"]{--rail-index:3}
.tab{position:relative;z-index:1;padding:8px 4px;border:0;border-radius:7px;text-align:center;color:var(--dim);font:700 11px/1.2 var(--font-ui);letter-spacing:.04em;text-transform:lowercase;background:transparent;transition:color .15s}
.tab:hover{color:var(--ink);background:transparent}
.tab[aria-selected="true"]{color:var(--acc-2);border-bottom-color:transparent}
.tab:focus-visible{outline:2px solid var(--acc);outline-offset:-2px}
.tab:active{transform:none}
.panel[data-mode="simple"] .tabs{grid-template-columns:1fr}
.panel[data-mode="simple"] .tabs::after{display:none}
.panel[data-mode="simple"] .tab[data-tab-btn="live"]{color:var(--acc-2);background:var(--acc-dim);border-radius:7px}

.views{padding:0 12px 14px;scrollbar-gutter:stable}
.views::-webkit-scrollbar{width:8px}
.views::-webkit-scrollbar-thumb{background:var(--line-strong);border-radius:99px;border:2px solid var(--bg-lo)}
.views::-webkit-scrollbar-track{background:transparent}
.view-head{margin:0 2px 10px;padding-bottom:8px;border-bottom:1px solid var(--line)}
.view-head span{font:700 11px/1 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--acc-2)}
.view-head span::before{width:6px;height:6px;border-radius:2px;background:var(--acc)}
.view-head b{font:600 10px/1.2 var(--font-ui);letter-spacing:.02em;color:var(--dim-2)}

.card{position:relative;margin-bottom:10px;padding:12px 12px 13px;border-radius:12px;background:var(--card);border:1px solid var(--line);transition:border-color .18s}
.card:hover{border-color:var(--line-strong);box-shadow:none}
.card::before{display:none}
.card-h{gap:4px 8px;margin-bottom:10px;align-items:baseline}
.card-t{font:700 11px/1.2 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--ink-2)}
.card-s{font:600 10px/1.2 var(--font-ui);letter-spacing:.02em;color:var(--dim-2)}
.card-age{margin-left:auto;font:600 10px/1.2 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--dim-2)}

.move-status{margin:0 0 10px;padding:8px 10px;border-radius:10px;background:var(--surface-2);border:1px solid var(--line);font:600 11.5px/1.2 var(--font-ui);color:var(--dim);gap:8px}
.move-status b{font:700 12px/1.2 var(--font-ui);color:var(--ink)}
.move-status .move-detail{font:600 10.5px/1.2 var(--font-mono);color:var(--dim-2);font-variant-numeric:tabular-nums}
.move-dot{width:7px;height:7px}
.move-status[data-tone="you"]{border-color:color-mix(in srgb,var(--acc) 34%,transparent);background:var(--acc-dim)}
.move-status[data-tone="you"] b{color:var(--acc-2)}
.move-status[data-tone="you"] .move-dot{background:var(--acc);animation:nt-pulse 1.7s ease-in-out infinite}
.move-status[data-tone="warn"]{border-color:color-mix(in srgb,var(--warn) 34%,transparent)}
.move-status[data-tone="warn"] .move-dot{background:var(--warn)}

.verdict{gap:8px;margin:0 0 10px;padding:12px;border-radius:12px;background:var(--card);border:1px solid var(--line)}
.verdict-h{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:baseline;gap:8px}
.verdict-h span{font:700 10px/1 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.verdict-h b{font:700 20px/1.05 var(--font-display);letter-spacing:.01em;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.verdict-h b.verdict-cp{font:700 14px/1 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--acc-2)}
.verdict-bar{height:12px;border-radius:4px;background:var(--verdict-black);border:1px solid var(--line-strong);overflow:hidden}
.verdict-bar i{background:var(--verdict-white);transition:width .35s cubic-bezier(.2,.9,.25,1)}
.verdict-mid{width:2px;background:var(--acc);opacity:1;left:calc(50% - 1px)}
.verdict-ends{display:flex;justify-content:space-between;margin-top:-3px;font:700 9px/1 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.verdict-f{font:600 12px/1.35 var(--font-ui);color:var(--ink-2)}
.verdict-x{padding-top:8px;border-top:1px solid var(--line);font:500 11.5px/1.4 var(--font-ui);color:var(--dim)}
.verdict-x[data-dup="true"]{display:none}
.verdict[data-state="loading"] .verdict-h b{color:var(--info)}
.verdict[data-state="loading"] .verdict-bar i{animation:nt-pulse 1.4s ease-in-out infinite}
.verdict[data-state="error"] .verdict-h b{color:var(--ink-bad)}
.verdict[data-state="idle"] .verdict-bar i{background:var(--line-strong)}

.evalgraph{margin:0 0 10px;padding:10px 12px 8px;border-radius:12px;background:var(--card);border:1px solid var(--line)}
.eg-h span{font:700 10px/1 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.eg-h b{font:700 12px/1 var(--font-mono);color:var(--acc-2)}
.eg-svg{height:52px}

.hero{display:grid;grid-template-columns:1fr 1px 1fr;align-items:center;margin:0 0 10px;padding:12px 8px;border-radius:12px;background:var(--card);border:1px solid var(--line)}
.stat b{font:700 34px/1 var(--font-display);letter-spacing:-.01em;font-variant-numeric:tabular-nums;color:var(--ink)}
.stat b.good{color:var(--acc)}
.stat b.bad{color:var(--ink-bad)}
.stat b.mid{font-size:24px;font-family:var(--font-mono);letter-spacing:-.02em}
.stat span{margin-top:6px;font:700 10px/1 var(--font-ui);letter-spacing:.1em;text-transform:lowercase;color:var(--dim-2)}
.sep{height:40px;background:var(--line)}

.band{margin:0 0 10px;padding:10px 12px;border-radius:12px;background:var(--card);border:1px solid var(--line);gap:6px}
.band-h{font:700 10px/1 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.band-h b{font:700 12px/1 var(--font-mono);color:var(--acc-2)}
.band-bar{height:6px;border-radius:99px;background:var(--track)}
.band-bar i{background:var(--acc);transition:transform .3s cubic-bezier(.2,.9,.25,1)}
.band-f{font:600 10px/1 var(--font-mono);color:var(--dim-2)}
.band-f b{color:var(--ink-2)}

.lines{gap:4px}
.line{gap:10px;font:12.5px/1.5 var(--font-mono);padding:5px 8px;border-radius:8px;background:var(--surface-3);border:1px solid transparent}
.line b{min-width:52px;font-weight:700;color:var(--dim-2);font-variant-numeric:tabular-nums}
.line:first-child{background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 26%,transparent)}
.line:first-child b{color:var(--acc-2)}
.line span{color:var(--ink-2)}
.line:first-child span{color:var(--ink)}
.empty{font:500 11.5px/1.45 var(--font-ui);color:var(--dim)}

.card-actions{gap:8px;padding:10px 0 0}
.card-actions .act{flex:1;min-height:30px;padding:7px 10px;border-radius:8px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink-2);font:700 10.5px/1.2 var(--font-ui);letter-spacing:.03em;text-transform:lowercase;text-align:center;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;transition:color .15s,background .15s,border-color .15s,transform .12s}
.card-actions .act:hover{border-color:var(--acc);color:var(--acc-2);background:var(--acc-dim)}
.card-actions .act:active{transform:scale(.98)}

.rows{gap:0;margin-top:0}
.row{padding:6px 0;font:500 12px/1.4 var(--font-ui);color:var(--dim);gap:12px;border-bottom:1px solid color-mix(in srgb,var(--ink) 6%,transparent)}
.row b{font:600 12px/1.4 var(--font-mono);font-variant-numeric:tabular-nums;color:var(--ink-2)}
.row b.good{color:var(--acc-2)}
.row b.warn{color:var(--ink-warn)}
.row b.bad{color:var(--ink-bad)}
.info-row{padding:6px 0;font:500 12px/1.45 var(--font-ui);color:var(--dim);border-bottom:1px solid color-mix(in srgb,var(--ink) 6%,transparent)}
.info-row b{font:600 11.5px/1.45 var(--font-mono);color:var(--ink-2)}
.info-row a{color:var(--acc-2);text-decoration:none;border-bottom:1px dotted color-mix(in srgb,var(--acc) 55%,transparent)}
.info-row a:hover{color:var(--acc)}

.set{padding:7px 0;gap:10px;border-bottom:1px solid color-mix(in srgb,var(--ink) 6%,transparent)}
.set-lbl{font:500 12px/1.35 var(--font-ui);color:var(--ink-2)}
.set-lbl i{font-size:10px;color:var(--dim-2);letter-spacing:.01em;margin-top:1px}
.set-val{gap:8px}
.set-on{font:700 10px/1 var(--font-ui);letter-spacing:.06em;text-transform:lowercase;color:var(--acc-2)}
.num{width:72px;height:30px;padding:0 8px;border-radius:8px;border:1px solid var(--line);background:var(--surface-3);color:var(--ink);font:600 12px/1.4 var(--font-mono);font-variant-numeric:tabular-nums;text-align:right;color-scheme:dark;transition:border-color .15s}
.num:hover{border-color:var(--line-strong)}
.num:focus-visible{outline:2px solid var(--acc);outline-offset:1px;border-color:var(--acc)}
.sw{box-sizing:border-box;width:40px;height:22px;border-radius:999px;background:var(--track);border:1px solid var(--line);transition:background .2s,border-color .2s}
.sw::after{top:2px;left:2px;width:16px;height:16px;background:var(--dim-2);transition:transform .22s cubic-bezier(.34,1.4,.5,1),background .2s}
.sw[aria-checked="true"]{background:var(--acc-dim);border-color:color-mix(in srgb,var(--acc) 50%,transparent)}
.sw[aria-checked="true"]::after{transform:translateX(18px);background:var(--acc)}

.themes{display:grid;gap:8px;margin:2px 0 0}
.theme-tools{display:flex;gap:8px}
.theme-tools .theme-toggle{flex:1;height:30px;padding:0 10px;border-radius:8px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--ink-2);font:700 10.5px/1 var(--font-ui);letter-spacing:.03em;text-transform:lowercase;cursor:pointer;transition:color .15s,background .15s,border-color .15s,transform .12s}
.theme-tools .theme-toggle:hover{color:var(--ink);border-color:var(--acc);background:var(--acc-dim)}
.theme-tools .theme-toggle:active{transform:scale(.98)}
.theme-row{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
.theme{box-sizing:border-box;position:relative;height:28px;border-radius:8px;border:1px solid var(--line-strong);overflow:hidden;cursor:pointer;transition:transform .12s,border-color .15s}
.theme:hover{transform:translateY(-1px);border-color:var(--ink-2)}
.theme:active{transform:scale(.96)}
.theme[aria-pressed="true"]{outline:2px solid var(--acc);outline-offset:2px;border-color:var(--acc)}
.th-paper i{background:#f2ede2}

.stats-sum{margin:0 0 10px;border-radius:12px;border:1px solid var(--line);background:var(--card)}
.stats-sum div{padding:10px 12px}
.stats-sum b{font:700 22px/1.1 var(--font-display);font-variant-numeric:tabular-nums;color:var(--ink)}
.stats-sum span{margin-top:6px;font:700 10px/1 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--dim-2)}
.stats-record{margin:0 2px 10px;font:500 10.5px/1.4 var(--font-mono);color:var(--dim-2)}
.next{margin:0 0 10px;padding:12px 12px 12px 14px;border-radius:12px;border:1px solid var(--line-strong);border-left:3px solid var(--acc);background:var(--card);gap:12px}
.next-kicker{font:700 10px/1.2 var(--font-ui);letter-spacing:.08em;text-transform:lowercase;color:var(--acc-2)}
.next-name{margin-top:4px;font:700 18px/1.15 var(--font-display);color:var(--ink)}
.next-meta{margin-top:4px;font:500 11px/1.35 var(--font-ui);color:var(--dim)}
.next-act{box-sizing:border-box;min-height:34px;padding:8px 12px;border-radius:8px;border:1px solid var(--acc);background:var(--acc);color:var(--ink-on-acc);font:700 10.5px/1 var(--font-ui);letter-spacing:.04em;text-transform:lowercase;transition:background .15s,border-color .15s,transform .12s}
.next-act:hover{background:var(--acc-2);border-color:var(--acc-2)}
.next-act:active{transform:scale(.98)}
.next-act:disabled{background:transparent;border-color:var(--line-strong);color:var(--dim-2);cursor:default}

.chart-cap,.chart-x,.block-axis,.spread-axis,.length-axis{font-size:10px;color:var(--dim-2)}
.chart-y{font-size:10px}
.chart{height:88px;border-bottom:1px solid var(--line-strong)}
.bar{border-radius:3px 3px 0 0}
.spread-cap{font-size:10.5px;color:var(--dim-2)}
.spread-cap b{font-size:11px}
.spread-cell b,.length-cell b,.block-cell b{font-size:10px}
.hour-cell span{font-size:9px}
.opening-row{font-size:11px}
.opening-row b{font-size:11px}
.opening-row i{font-size:9.5px}
.worst-row{font-size:11.5px}
.worst-row .wr-head b{font-size:11.5px}
.worst-row .wr-meta{font-size:10.5px}
.drill-row{font-size:11.5px}
.drill-title{font-size:11.5px}
.drill-detail{font-size:11px}
.side-row{font-size:11px}
.side-row b{font-size:12px}
.rating-head span{font-size:10px}
.rating-head b{font-size:12px}
.rating-meta{font-size:9.5px}
.rating-pace{font-size:10px}
.rating-pace b{font-size:11px}
.review-tip{font-size:12px}
.rfrow{font-size:11.5px}
.opening-leak .ol-top{font-size:11px}
.opening-leak .ol-top b{font-size:11px}
.opening-leak i{font-size:11.5px}
.mlrow{padding:4px 0}
.mlrow b{font-size:10px}
.mlrow .msan{font-size:12px}
.mlrow .mop{font-size:10px}
.mlrow .mq{font-size:9px;padding:2px 6px}
.mlrow .mcp{font-size:10px}
.mlacc-row{font-size:11px}
.mlacc-row b{font-size:11px}
.mlsum{font-size:10.5px}
.upd-note{font-size:11px;line-height:1.45}
.doctor-line{font-size:10.5px}
.kbd{font-size:10px;padding:2px 6px}

.foot{padding:9px 12px;border-top:1px solid var(--line);background:var(--surface-3);font:600 10px/1.2 var(--font-mono);letter-spacing:.01em;text-transform:lowercase;color:var(--dim-2);gap:8px}
.foot > span:first-child{flex:none;white-space:nowrap}
.foot .made{flex:none;white-space:nowrap;font:600 10px/1.2 var(--font-ui);letter-spacing:.01em;color:var(--dim-2)}
.foot .warnline{flex:1 1 auto;min-width:0;text-align:right;font-size:10px;color:var(--ink-warn)}
.history{padding:8px 12px 0;font-size:10.5px;color:var(--dim)}
.history b{color:var(--ink-2)}
.resize{width:18px;height:18px;right:2px;bottom:2px;opacity:.7}
.resize:hover,.resize:focus-visible{opacity:1;border-color:var(--acc)}

.panel[data-theme="paper"] .state-pill{background:var(--surface-2);border-color:var(--line)}
.panel[data-theme="paper"] .state-pill[data-state="running"]{color:var(--acc);background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .state-pill[data-state="paused"]{color:var(--ink-warn)}
.panel[data-theme="paper"] .state-pill[data-state="warn"]{color:var(--ink-bad)}
.panel[data-theme="paper"] .chip{background:var(--surface-2);border-color:var(--line)}
.panel[data-theme="paper"] .chip.on{background:var(--acc-dim);color:var(--acc);border-color:var(--line-strong)}
.panel[data-theme="paper"] .chip.afk.on{color:var(--ink-on-acc);background:var(--acc)}
.panel[data-theme="paper"] .chip.mode[aria-pressed="true"]{color:var(--acc);background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .tabs{background:var(--surface-3);border-color:var(--line)}
.panel[data-theme="paper"] .tabs::after{background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .tab[aria-selected="true"]{color:var(--acc)}
.panel[data-theme="paper"] .txtbtn{background:var(--surface-2);border-color:var(--line)}
.panel[data-theme="paper"] .txtbtn.stop{color:var(--ink-bad);background:color-mix(in srgb,var(--bad) 8%,transparent);border-color:color-mix(in srgb,var(--bad) 30%,var(--line))}
.panel[data-theme="paper"] .num{background:#fffdf8;color:var(--ink);border-color:var(--line-strong)}
.panel[data-theme="paper"] .sw{background:var(--track);border-color:var(--line-strong)}
.panel[data-theme="paper"] .sw::after{background:#8f998f}
.panel[data-theme="paper"] .sw[aria-checked="true"]{background:var(--acc-dim);border-color:var(--acc)}
.panel[data-theme="paper"] .sw[aria-checked="true"]::after{background:var(--acc)}
.panel[data-theme="paper"] .theme-tools .theme-toggle{background:var(--surface-2);border-color:var(--line-strong);color:var(--ink-2)}
.panel[data-theme="paper"] .theme-tools .theme-toggle:hover{background:var(--acc-dim);color:var(--acc);border-color:var(--acc)}
.panel[data-theme="paper"] .card-actions .act{background:var(--surface-2);border-color:var(--line-strong)}
.panel[data-theme="paper"] .card-actions .act:hover{background:var(--acc-dim);color:var(--acc);border-color:var(--acc)}
.panel[data-theme="paper"] .line{background:var(--surface-3)}
.panel[data-theme="paper"] .line:first-child{background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .move-status{background:var(--surface-2)}
.panel[data-theme="paper"] .move-status[data-tone="you"]{background:var(--acc-dim);border-color:var(--line-strong)}
.panel[data-theme="paper"] .foot{background:var(--surface-3)}
.panel[data-theme="paper"] .verdict-bar{border-color:var(--line-strong)}
.panel[data-theme="paper"] .verdict-h b{color:var(--ink)}
.panel[data-theme="paper"] .verdict-h b.verdict-cp{color:var(--acc)}
.panel[data-theme="paper"] .verdict-f{color:var(--ink-2)}
.panel[data-theme="paper"] .verdict-x{color:var(--dim)}

@media (max-width:380px){
  .panel{max-width:calc(100vw - 16px);border-radius:12px}
  .head{padding:10px 10px 8px;gap:6px}
  .state-pill{display:none}
  .mark{width:28px;height:28px}
  .title{font-size:13px}
  .txtbtn{height:26px;padding:0 7px;font-size:10px}
  .chips{padding:0 10px 8px;gap:5px}
  .chip{height:24px;padding:0 8px;font-size:10px}
  .tabs{margin:0 10px 10px}
  .views{padding:0 10px 12px}
  .card{padding:11px 10px 12px}
  .verdict{padding:11px 10px}
  .verdict-h b{font-size:18px}
  .stat b{font-size:30px}
  .stat b.mid{font-size:21px}
  .next{padding:10px;gap:8px;flex-wrap:wrap}
  .next-name{font-size:16px}
  .next-act{width:100%}
  .foot{padding:8px 10px}
  .theme-row{gap:5px}
  .theme{height:26px}
}
`;

const ICON = {
  mark: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 3c-1.4 0-2.4.9-2.4 2 0 .8.4 1.3 1 1.7-1.3 1-2 2.6-2 4.4 0 1.7.6 2.8 1.5 3.6-1.2.8-2 2-2 3.4 0 1.5.9 2.7 2.2 3.3L9 24h6l-1.3-2.6c1.3-.6 2.2-1.8 2.2-3.3 0-1.4-.8-2.6-2-3.4.9-.8 1.5-1.9 1.5-3.6 0-1.8-.7-3.4-2-4.4.6-.4 1-.9 1-1.7 0-1.1-1-2-2.4-2Z" fill="currentColor"/></svg>',
  live: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 12h3l3-7 3 14 3-9 3 4h3"/></svg>',
  tune: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.6M12 18.4V21M3 12h2.6M18.4 12H21M5.6 5.6l1.9 1.9M16.5 16.5l1.9 1.9M18.4 5.6l-1.9 1.9M7.5 16.5l-1.9 1.9"/></svg>',
  stats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.4v.2"/></svg>',
  min: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 12h14"/></svg>',
  hide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 12h16M12 4v16"/></svg>',
  stop: '<svg viewBox="0 0 24 24" fill="none"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>'
};

const PANEL_HTML = `
<div class="head" data-el="head">
  <span class="mark" aria-hidden="true">${ICON.mark}<i class="dot" data-el="dot"></i></span>
  <div class="brand">
    <span class="title">CHESS WRAITH</span>
    <span class="sub"><span data-el="engine">starting</span> · <b>v${VERSION}</b></span>
  </div>
  <span class="state-pill" data-el="statePill" data-state="idle" title="Panel state"><span data-el="stateText">waiting</span></span>
  <button class="upd" data-el="update" type="button" hidden title="check for updates" aria-label="check for updates"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M8 11l4 4 4-4M5 20h14"/></svg><span>updates</span></button>
  <button class="txtbtn stop" type="button" data-el="stop" title="Stop AUTO (Alt+Shift+S)" aria-label="Stop AUTO">Stop</button>
  <button class="txtbtn" type="button" data-el="min" title="Collapse (double-click the title)" aria-label="Collapse panel">Min</button>
  <button class="txtbtn" type="button" data-el="hide" title="Hide (Alt+Shift+H)" aria-label="Hide panel">Hide</button>
</div>
<div class="body">
  <div class="chips">
    <button class="chip auto" type="button" data-el="auto" aria-pressed="true" title="AUTO is always on; click to resume if stopped"><i class="chip-dot" aria-hidden="true"></i><span class="k">AUTO</span><span data-el="autoTxt">ON</span></button>
    <button class="chip afk" type="button" data-el="afk" aria-pressed="false"><span class="k">AFK</span><span data-el="afkTxt">OFF</span></button>
    <span class="chip legit" data-el="styleChip" style="cursor:default" title="One way to play: never the engine's raw best, always inside a human band">LEGIT</span>
    <button class="chip mode" type="button" data-el="mode" aria-pressed="false" title="Simple shows the eval, best move, lines and on/off. Advanced shows every control and stat."><span class="k">VIEW</span><span data-el="modeTxt">SIMPLE</span></button>
    <span class="pace" data-el="clock">—</span>
  </div>
  <div class="race-line" aria-hidden="true"><i data-el="fill"></i></div>
  <div class="tabs" data-el="rail" data-index="0">
    <button class="tab" type="button" data-tab-btn="live" aria-label="Live">Live</button>
    <button class="tab" type="button" data-tab-btn="tune" aria-label="Tune">Tune</button>
    <button class="tab" type="button" data-tab-btn="info" aria-label="Info">Info</button>
    <button class="tab" type="button" data-tab-btn="stats" aria-label="Stats">Stats</button>
  </div>
  <div class="main">
    <div class="views">
      <div class="view v-live">
        <div class="move-status" data-el="moveStatus" role="status" aria-live="polite">
          <span class="move-dot" aria-hidden="true"></span>
          <b data-el="moveState">no board</b>
          <span class="move-detail" data-el="moveDetail">open a game</span>
        </div>
        <div class="verdict" data-el="verdict" data-state="idle" role="img" aria-label="Position verdict: waiting for a board">
          <div class="verdict-h"><span>position</span><b data-el="verdictSide">Waiting</b><b class="verdict-cp" data-el="verdictCp">–</b></div>
          <div class="verdict-bar" aria-hidden="true"><i data-el="verdictFill"></i><span class="verdict-mid"></span></div>
          <div class="verdict-ends" aria-hidden="true"><span>white</span><span>black</span></div>
          <div class="verdict-f"><span data-el="verdictText">Open a game to read the position.</span></div>
          <div class="verdict-x" data-el="explain">open a game to read the move</div>
        </div>
        <div class="evalgraph adv-card" data-el="evalGraph" data-state="idle" role="img" aria-label="Winning chances over the game: waiting for a board">
          <div class="eg-h"><span>winning chances</span><b data-el="egNow">–</b></div>
          <svg class="eg-svg" viewBox="0 0 200 46" preserveAspectRatio="none" aria-hidden="true">
            <line class="eg-mid" x1="0" y1="23" x2="200" y2="23"></line>
            <path class="eg-area" data-el="egArea" d=""></path>
            <polyline class="eg-line" data-el="egLine" points=""></polyline>
            <circle class="eg-dot" data-el="egDot" r="2.4" cx="0" cy="0"></circle>
          </svg>
        </div>
        <div class="hero">
          <div class="stat"><b data-el="eval">–</b><span>Eval</span></div>
          <span class="sep" aria-hidden="true"></span>
          <div class="stat"><b class="mid" data-el="best">–</b><span>Best</span></div>
        </div>
        <div class="band adv-card">
          <div class="band-h"><span>Target</span><b data-el="target2">–</b></div>
          <div class="band-bar"><i data-el="bandFill"></i></div>
          <div class="band-f"><span>loss/move <b data-el="acpl2">–</b></span><span>band <b data-el="bandCap">–</b></span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Lines</span><span class="card-s live" data-el="engineTag">waiting</span><span class="card-age" data-el="depth">–</span></div>
          <div class="lines" data-el="lines"><div class="empty">waiting for a board…</div></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyFen" title="Copy the position as FEN; a move list adds castling and en passant">copy FEN</button>
            <button class="act" type="button" data-el="copyPgn" title="Copy the moves played as PGN; a mid-game board has no history to export">copy PGN</button>
          </div>
        </div>
        <div class="card adv-card" data-el="moveLogCard">
          <div class="card-h"><span class="card-t">Moves</span><span class="card-s" data-el="moveLogCount">graded live</span></div>
          <div class="mlacc" data-el="moveAcc">
            <div class="mlacc-row"><span>accuracy · you</span><b data-el="accYou">–</b></div>
            <div class="mlacc-row"><span>accuracy · rival</span><b data-el="accOpp">–</b></div>
          </div>
          <div class="mlsum" data-el="moveLogSummary" data-state="empty" role="status" aria-live="polite" title="clean 10 cp or less, good 11 to 25, inaccuracy 26 to 50, mistake 51 to 100, blunder over 100. The worst move is the one that lost the most.">no graded move yet</div>
          <div class="movelog" data-el="moveLog" role="list" aria-label="Your graded moves in this game"></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyAnnotated" title="Copy the game as PGN with the centipawns and mark of every graded move">copy annotated PGN</button>
            <button class="act" type="button" data-el="exportPgn" title="Save the game as a .pgn file with the marked errors">export PGN</button>
          </div>
          <div class="mlsum" data-el="pgnAuto" data-state="idle" role="status" aria-live="polite">PGN auto-save on · saved in browser</div>
        </div>
        <div class="card adv-card">
          <div class="card-h"><span class="card-t">Session</span><span class="card-s" data-el="turn">–</span></div>
          <div class="rows">
            <div class="row"><span>Opponent</span><b data-el="opp">–</b></div>
            <div class="row"><span>Playing at</span><b data-el="target">–</b></div>
            <div class="row"><span>Your pace</span><b data-el="pace">–</b></div>
            <div class="row"><span>Their tempo</span><b data-el="tempoRow">–</b></div>
            <div class="row"><span>Your last</span><b data-el="lastQuality" title="Centipawns lost on your last move">–</b></div>
            <div class="row"><span>Last move</span><b data-el="lastMove" title="The last move on the board, in coordinates">–</b></div>
            <div class="row"><span>Fair play</span><b data-el="fairPlayInfo">–</b></div>
            <div class="row"><span>Games</span><b data-el="games">–</b></div>
            <div class="row"><span>Rest</span><b data-el="rest">–</b></div>
            <div class="row"><span>Opening</span><b data-el="openingBook">–</b></div>
          </div>
        </div>
        <div class="card clock-card adv-card" data-el="clockCard">
          <div class="card-h"><span class="card-t">clock</span><span class="card-s" data-el="clockState">no clock</span></div>
          <div class="rows">
            <div class="row"><span>left</span><b data-el="clockLeftCard">–</b></div>
            <div class="row"><span>move budget</span><b data-el="clockBudget">–</b></div>
            <div class="row"><span>reserve</span><b data-el="clockReserve">–</b></div>
          </div>
        </div>
        <div class="card adv-card" data-el="threatCard">
          <div class="card-h"><span class="card-t">Threats</span><span class="card-s" data-el="threatState">no board</span></div>
          <div class="rows">
            <div class="row"><span>Hanging</span><b data-el="threatMine" title="Your pieces attacked and not defended, or attacked by something cheaper, by the best capture sequence">–</b></div>
            <div class="row"><span>Their loose</span><b data-el="threatTheirs" title="Their pieces attacked and not defended, or attacked by something cheaper, by the best capture sequence">–</b></div>
            <div class="row"><span>Pinned</span><b data-el="threatPins" title="Your pieces pinned to the king or a more valuable piece">–</b></div>
          </div>
        </div>
        <div class="card adv-card" data-el="scoutCard">
          <div class="card-h"><span class="card-t">Scout</span><span class="card-s" data-el="scoutState">no rival</span></div>
          <div class="rows">
            <div class="row"><span>Rival</span><b data-el="scoutRival">–</b></div>
            <div class="row"><span>Public games</span><b data-el="scoutRecord">–</b></div>
            <div class="row"><span>As white</span><b data-el="scoutWhite">–</b></div>
            <div class="row"><span>As black</span><b data-el="scoutBlack">–</b></div>
            <div class="row"><span>Weak spot</span><b data-el="scoutWeak">–</b></div>
            <div class="row"><span>Head to head</span><b data-el="scoutH2h">–</b></div>
          </div>
        </div>
        <div class="card adv-card">
          <div class="card-h"><span class="card-t">Account</span><span class="card-s">profile only</span></div>
          <div class="rows">
            <div class="row"><span>User</span><b data-el="account">anonymous</b></div>
            <div class="row"><span>Rating</span><b data-el="rating">–</b></div>
            <div class="row"><span>Session</span><b><span data-el="sessionLen">–</span> <span data-el="sessionScore" class="score"></span></b></div>
            <div class="row"><span>Guard</span><b data-el="guard">off</b></div>
          </div>
        </div>
      </div>
      <div class="view v-tune">
        <div class="view-head"><span>Tune</span><b>legit · engine · panel</b></div>
        <div class="card">
          <div class="card-h"><span class="card-t">Engine</span><span class="card-s">local, no server</span></div>
          <div class="set"><span class="set-lbl">Target Elo<i>0 = your own rating</i></span><span class="set-val"><input class="num" type="number" data-el="elo" min="0" max="3190" step="10"></span></div>
          <div class="set"><span class="set-lbl">Depth</span><span class="set-val"><input class="num" type="number" data-el="depthInput" min="4" max="20" step="1"></span></div>
          <div class="set"><span class="set-lbl">Search ms</span><span class="set-val"><input class="num" type="number" data-el="movetime" min="150" max="5000" step="50"></span></div>
          <div class="set"><span class="set-lbl">Slack cp<i>how far from best it may drift</i></span><span class="set-val"><input class="num" type="number" data-el="slack" min="0" max="300" step="5"></span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Pacing</span><span class="card-s">human window</span></div>
          <div class="set"><span class="set-lbl">Min delay</span><span class="set-val"><input class="num" type="number" data-el="mint" min="250" max="6000" step="50"></span></div>
          <div class="set"><span class="set-lbl">Max delay</span><span class="set-val"><input class="num" type="number" data-el="maxt" min="400" max="15000" step="100"></span></div>
          <div class="set"><span class="set-lbl">Lines shown</span><span class="set-val"><input class="num" type="number" data-el="showLines" min="1" max="4" step="1"></span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Board</span><span class="card-s">drawn on the page</span></div>
          <div class="set"><span class="set-lbl">Board arrows<i>best move and the reply, on the squares</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="arrows" aria-checked="true" aria-label="Board arrows"></button></span></div>
          <div class="set"><span class="set-lbl">Reply arrow<i>opponent's best answer, thinner in red</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="replyArrow" aria-checked="true" aria-label="Reply arrow"></button></span></div>
          <div class="set"><span class="set-lbl">Blunder shield<i>no loose move that throws the result</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="blunderShield" aria-checked="true" aria-label="Blunder shield"></button></span></div>
          <div class="set"><span class="set-lbl">Level play<i>below 1320, play at your own loss rate</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="levelPlay" aria-checked="true" aria-label="Level play"></button></span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">AFK</span><span class="card-s">unattended session</span></div>
          <div class="set"><span class="set-lbl">AUTO<i>always on; Stop pauses this tab only</i></span><span class="set-val"><span class="set-on">ON</span></span></div>
          <div class="set"><span class="set-lbl">Next game<i>automatic when a game ends</i></span><span class="set-val"><span class="set-on">ON</span></span></div>
          <div class="set"><span class="set-lbl">Keep-alive<i>near-silent audio, starts on the first click</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="afkKeepAlive" aria-checked="false" aria-label="Keep alive"></button></span></div>
          <div class="set"><span class="set-lbl">Play while hidden<i>on by default; Chrome may freeze tabs</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="playHidden" aria-checked="false" aria-label="Play while hidden"></button></span></div>
          <div class="set"><span class="set-lbl">Auto-save PGN<i>every finished game is saved in this browser</i></span><span class="set-val"><button class="sw" type="button" role="switch" data-toggle="autoSavePgn" aria-checked="true" aria-label="Auto-save PGN"></button></span></div>
          <div class="mlsum" data-el="fullAuto" data-state="playing" role="status" aria-live="polite">full auto · next game armed</div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Session</span><span class="card-s">next game, never rematch</span></div>
          <div class="set"><span class="set-lbl">Tilt guard<i>0 = off; losses in a row that stop AUTO</i></span><span class="set-val"><input class="num" type="number" data-el="stopLosses" min="0" max="50" step="1"></span></div>
          <div class="set"><span class="set-lbl">Game cap<i>0 = off; games in one run</i></span><span class="set-val"><input class="num" type="number" data-el="sessionGames" min="0" max="200" step="1"></span></div>
          <div class="mlsum" data-el="sessionToday" data-state="idle" role="status" aria-live="polite">today · no finished games yet</div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyDay" title="Copy today's finished games as one line of text">copy day</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Theme</span><span class="card-s" data-el="themeName">Carbon</span></div>
          <div class="themes" data-el="themes">
            <div class="theme-tools">
              <button class="act theme-toggle" type="button" data-el="themeToggle" aria-pressed="false">light theme</button>
              <button class="act theme-toggle" type="button" data-el="rgbSpeed" title="RGB skin cycle speed: normal 6 s, fast 3 s, slow 12 s">rgb: normal</button>
            </div>
            <div class="theme-row">
              <button class="theme th-paper" type="button" data-theme-btn="paper" aria-label="Paper" title="Paper"><i></i></button>
              <button class="theme th-carbon" type="button" data-theme-btn="carbon" aria-label="Carbon" title="Carbon"><i></i></button>
              <button class="theme th-aurora" type="button" data-theme-btn="aurora" aria-label="Aurora" title="Aurora"><i></i></button>
              <button class="theme th-sunset" type="button" data-theme-btn="sunset" aria-label="Sunset" title="Sunset"><i></i></button>
              <button class="theme th-ice" type="button" data-theme-btn="ice" aria-label="Ice" title="Ice"><i></i></button>
              <button class="theme th-violet" type="button" data-theme-btn="violet" aria-label="Violet" title="Violet"><i></i></button>
              <button class="theme th-rgb" type="button" data-theme-btn="rgb" aria-label="RGB" title="RGB"><i></i></button>
            </div>
          </div>
        </div>
      </div>
      <div class="view v-info">
        <div class="view-head"><span>Info</span><b>one tab, no server</b></div>
        <div class="card">
          <div class="card-h"><span class="card-t">Setup check</span><span class="card-s">read only</span></div>
          <div class="doctor-line" data-el="doctorLine" role="status" aria-live="polite" hidden><span data-el="doctorSummary">Setup not checked</span></div>
          <div class="rows" id="cw-doctor-rows" data-el="doctorRows" role="status" aria-live="polite" hidden></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="doctorBtn" aria-expanded="false" aria-controls="cw-doctor-rows">Check my setup</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Build</span><span class="card-s" data-el="build">–</span></div>
          <div class="info-row"><span>Engine</span><b data-el="engineInfo">–</b></div>
          <div class="info-row"><span>Keep-alive</span><b data-el="kaInfo">off</b></div>
          <div class="info-row"><span>First moves</span><b data-el="openingInfo">–</b></div>
          <div class="info-row"><span>Source</span><a href="https://github.com/ezurinho/chess-wraith" target="_blank" rel="noopener noreferrer">github.com/ezurinho/chess-wraith</a></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyReport">copy report</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Backup</span><span class="card-s" data-el="backupState" role="status" aria-live="polite">reading…</span></div>
          <p class="upd-note" data-el="backupHint" title="Every saved chess-wraith key as one JSON object. Restore adds the keys of a valid backup and never deletes what is already stored.">Copy or restore every saved key as JSON. Restore keeps what is already stored; reload the tab to apply.</p>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyBackup" title="Copy all saved chess-wraith data as JSON">copy backup</button>
            <button class="act" type="button" data-el="restoreBackup" title="Restore a chess-wraith backup from the clipboard without deleting existing keys">restore backup</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">PGN archive</span><span class="card-s" data-el="pgnArchiveState" role="status" aria-live="polite">no games saved yet</span></div>
          <p class="upd-note" data-el="pgnArchiveHint" title="Every finished game is archived in this browser with no click. export PGN also writes a copy to a folder you pick once.">Every finished game is archived here with no click. Copy them all or add a folder copy with export PGN.</p>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyArchive" title="Copy every archived PGN on the clipboard">copy archive</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Last game</span><span class="card-s" data-el="reportAt">none yet</span></div>
          <div class="rows">
            <div class="row"><span>Result</span><b data-el="reportResult">–</b></div>
            <div class="row"><span>You</span><b data-el="reportYou">–</b></div>
            <div class="row"><span>Rival</span><b data-el="reportRival">–</b></div>
            <div class="row"><span>Account</span><b data-el="reportAccount">–</b></div>
          </div>
        </div>
        <div class="card" data-el="reviewCard">
          <div class="card-h"><span class="card-t">Game review</span><span class="card-s" data-el="reviewGame">none yet</span></div>
          <div class="rows">
            <div class="row"><span>Errors</span><b data-el="reviewErrors">–</b></div>
            <div class="row"><span>Accuracy</span><b data-el="reviewAccuracy">–</b></div>
            <div class="row"><span>Accuracy · rival</span><b data-el="reviewAccuracyOpp">–</b></div>
            <div class="row"><span>Opening</span><b data-el="reviewOpening">–</b></div>
            <div class="row"><span>Costliest pattern</span><b data-el="reviewPattern">–</b></div>
            <div class="row"><span>Worst move</span><b data-el="reviewWorst">–</b></div>
            <div class="row"><span>Peak lead</span><b data-el="reviewPeak">–</b></div>
            <div class="row"><span>Time trouble</span><b data-el="reviewTimeTrouble">–</b></div>
          </div>
          <p class="review-tip" data-el="reviewTip" hidden></p>
          <div class="review-flags" data-el="reviewFlags" role="list" aria-label="No flagged moves yet"></div>
          <div class="eval-chart" data-el="evalChart" role="img" aria-label="Evaluation graph: no graded moves yet"></div>
          <div class="review-strip" data-el="reviewHistory" role="img" aria-label="No reviewed games yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">updates</span><span class="card-s" data-el="updateState" role="status" aria-live="polite">checking…</span></div>
          <div class="rows">
            <div class="row"><span>installed</span><b data-el="installed">–</b></div>
            <div class="row"><span>latest</span><b data-el="latest">–</b></div>
            <div class="row"><span>manifest</span><b data-el="updateVerified">unverified</b></div>
            <div class="row"><span>checked</span><b data-el="checked">never</b></div>
          </div>
          <p class="upd-note" data-el="updateNote" hidden></p>
          <div class="card-actions">
            <button class="act" type="button" data-el="checkNow">check now</button>
            <a class="act" data-el="updateNotes" href="${UPDATE_PAGE_URL}" target="_blank" rel="noopener noreferrer">release notes</a>
            <a class="act" data-el="updateInstall" href="${UPDATE_DOWNLOAD_URL}" target="_blank" rel="noopener noreferrer" hidden>install</a>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Keys</span><span class="card-s">while the tab is focused</span></div>
          <div class="info-row"><span>Resume AUTO</span><span><span class="kbd">Alt</span> <span class="kbd">Shift</span> <span class="kbd">A</span></span></div>
          <div class="info-row"><span>AFK</span><span><span class="kbd">Alt</span> <span class="kbd">Shift</span> <span class="kbd">F</span></span></div>
          <div class="info-row"><span>Play one move</span><span><span class="kbd">Alt</span> <span class="kbd">Shift</span> <span class="kbd">M</span></span></div>
          <div class="info-row"><span>Hide panel</span><span><span class="kbd">Alt</span> <span class="kbd">Shift</span> <span class="kbd">H</span></span></div>
          <div class="info-row"><span>Stop AUTO</span><span><span class="kbd">Alt</span> <span class="kbd">Shift</span> <span class="kbd">S</span></span></div>
        </div>
      </div>
      <div class="view v-stats">
        <div class="view-head"><span>Stats</span><b>last 20 games</b></div>
        <div class="stats-sum" role="group" aria-label="Stats summary">
          <div><b data-el="statsScore">–</b><span>score</span></div>
          <div><b data-el="statsAcpl">–</b><span>loss / move</span></div>
          <div><b data-el="statsGames">–</b><span>games</span></div>
        </div>
        <div class="stats-record"><span data-el="statsRecord">–</span><span>draw = half</span></div>
        <div class="next" data-el="nextBand" data-state="empty" role="group" aria-label="Next study">
          <div class="next-main">
            <span class="next-kicker">Next study</span>
            <b class="next-name" data-el="nextName">No study target yet</b>
            <span class="next-meta" data-el="nextMeta">Play 2 games on one opening.</span>
          </div>
          <button class="next-act" type="button" data-el="nextBtn" aria-label="No study target yet" disabled>Study this</button>
        </div>
        <div class="filter-line" data-el="filterLine" hidden>
          <span>Filtered to <b data-el="filterName">all</b></span>
          <button class="filter-clear" type="button" data-el="filterClear">clear filter</button>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Form</span><span class="card-s" data-el="statsForm">no games yet</span></div>
          <div class="stats-filter">
            <label>Side<select data-el="statsColor"><option value="all">all</option><option value="white">white</option><option value="black">black</option></select></label>
            <label>Opening<select data-el="statsOpening"><option value="all">all</option></select></label>
          </div>
          <div class="chart-cap"><span>centipawns, lower is better</span><span>last 20</span></div>
          <div class="chart-wrap">
            <div class="chart-y" aria-hidden="true"><span>100</span><span>50</span><span>0</span></div>
            <div class="chart" data-el="chart" role="img" aria-label="No games yet"></div>
          </div>
          <div class="chart-x" aria-hidden="true"><span>oldest</span><span>newest</span></div>
          <div class="chart-cap hour-cap"><span>score by time window</span><span>local</span></div>
          <div class="hour-strip" data-el="hourStrip" role="img" aria-label="No games yet"></div>
          <div class="rows">
            <div class="row"><span>Rival loss</span><b data-el="statsOpp">–</b></div>
            <div class="row"><span>Looks like</span><b data-el="statsPerf">–</b></div>
            <div class="row"><span>Best game</span><b data-el="statsBest">–</b></div>
            <div class="row"><span>Blunders</span><b data-el="statsBlunders">–</b></div>
            <div class="row"><span>Costly pattern</span><b data-el="statsPattern">–</b></div>
            <div class="row"><span>Game length</span><b data-el="statsLength">–</b></div>
            <div class="row"><span>Recent form</span><b data-el="statsTrend">–</b></div>
            <div class="row"><span>Win streak</span><b data-el="statsStreak">–</b></div>
            <div class="row"><span>Best streak</span><b data-el="statsBestStreak">–</b></div>
            <div class="row"><span>Last games</span><b data-el="statsFormLine">–</b></div>
            <div class="row"><span>Best weekday</span><b data-el="statsWeekday">–</b></div>
            <div class="row"><span>Worst weekday</span><b data-el="statsWorstWeekday">–</b></div>
            <div class="row"><span>Best hour</span><b data-el="statsHour">–</b></div>
            <div class="row"><span>Worst hour</span><b data-el="statsWorstHour">–</b></div>
            <div class="row"><span>After a loss</span><b data-el="statsAfterLoss">–</b></div>
            <div class="row"><span>Saves from lost</span><b data-el="statsBehind">–</b></div>
            <div class="row"><span>Vs higher rated</span><b data-el="statsStronger">–</b></div>
            <div class="row"><span>Rated gap</span><b data-el="statsGap">–</b></div>
            <div class="row"><span>Move avg</span><b data-el="statsMove">–</b></div>
            <div class="row"><span>Clock left</span><b data-el="statsClock">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Spread</span><span class="card-s" data-el="spreadSamples">consistency</span></div>
          <div class="spread-cap"><span>games by loss / move</span><b data-el="spreadSummary">–</b></div>
          <div class="spread-chart" data-el="spread" role="img" aria-label="No games yet"></div>
          <div class="spread-axis" aria-hidden="true"><span>0–19</span><span>20–39</span><span>40–59</span><span>60–79</span><span>80–99</span><span>100+</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Length</span><span class="card-s" data-el="lengthSamples">endgame</span></div>
          <div class="spread-cap"><span>score by full moves</span><b data-el="lengthSummary">–</b></div>
          <div class="length-chart" data-el="lengthChart" role="img" aria-label="No games yet"></div>
          <div class="length-axis" aria-hidden="true"><span>under 20</span><span>20–39</span><span>40+</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Blocks</span><span class="card-s" data-el="blockSamples">five games each</span></div>
          <div class="spread-cap"><span>score by five games</span><b data-el="blockSummary">–</b></div>
          <div class="block-chart" data-el="blockChart" role="img" aria-label="No saved games yet"></div>
          <div class="block-axis" aria-hidden="true"><span>older</span><span>newer</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Sessions</span><span class="card-s" data-el="sessionSamples">30 min gaps</span></div>
          <div class="spread-cap"><span>score by session</span><b data-el="sessionSummary">–</b></div>
          <div class="session-chart" data-el="sessionChart" role="img" aria-label="No sessions yet"></div>
          <div class="block-axis" aria-hidden="true"><span>older</span><span>newer</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Level check</span><span class="card-s" data-el="levelSamples">performance - rating</span></div>
          <div class="spread-cap"><span>play vs account</span><b data-el="levelMedian">-</b></div>
          <div class="level-chart" data-el="levelChart" role="img" aria-label="No rated games yet"></div>
          <div class="block-axis" aria-hidden="true"><span>below</span><span>level</span><span>above</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Rivals</span><span class="card-s" data-el="rivalSamples">opponent - account</span></div>
          <div class="spread-cap"><span>score by rival strength</span><b data-el="rivalSummary">–</b></div>
          <div class="rival-chart" data-el="rivalChart" role="img" aria-label="No rated rivals yet"></div>
          <div class="block-axis" aria-hidden="true"><span>stronger</span><span>even</span><span>weaker</span></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Conversion</span><span class="card-s" data-el="convSamples">led by 3+ pawns</span></div>
          <div class="spread-cap"><span>won after leading</span><b data-el="convSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Winning leads</span><b data-el="convLeads">–</b></div>
            <div class="row"><span>Converted</span><b data-el="convWon">–</b></div>
            <div class="row"><span>Blown</span><b data-el="convBlown">–</b></div>
            <div class="row"><span>Worst slip</span><b data-el="convWorst">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Phases</span><span class="card-s" data-el="phaseSamples">opening · middle · endgame</span></div>
          <div class="spread-cap"><span>loss by phase</span><b data-el="phaseSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Opening</span><b data-el="phaseOpening">–</b></div>
            <div class="row"><span>Middle game</span><b data-el="phaseMiddle">–</b></div>
            <div class="row"><span>Endgame</span><b data-el="phaseEndgame">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Pieces</span><span class="card-s" data-el="pieceSamples">loss by piece moved</span></div>
          <div class="spread-cap"><span>loss by piece moved</span><b data-el="pieceSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Pawn</span><b data-el="piecePawn">–</b></div>
            <div class="row"><span>Knight</span><b data-el="pieceKnight">–</b></div>
            <div class="row"><span>Bishop</span><b data-el="pieceBishop">–</b></div>
            <div class="row"><span>Rook</span><b data-el="pieceRook">–</b></div>
            <div class="row"><span>Queen</span><b data-el="pieceQueen">–</b></div>
            <div class="row"><span>King</span><b data-el="pieceKing">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Accuracy</span><span class="card-s" data-el="statAccSamples">reviewed games</span></div>
          <div class="spread-cap"><span>mean accuracy</span><b data-el="statAccSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Mean</span><b data-el="statAccMean">–</b></div>
            <div class="row"><span>Last 5</span><b data-el="statAccRecent">–</b></div>
            <div class="row"><span>Best game</span><b data-el="statAccBest">–</b></div>
            <div class="row"><span>Worst game</span><b data-el="statAccWorst">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Time trouble</span><span class="card-s" data-el="timePressureSamples">timed moves</span></div>
          <div class="spread-cap time-cap"><span>under 30 seconds</span><b data-el="timePressureSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Under 30 s</span><b data-el="timePressureLow">–</b></div>
            <div class="row"><span>Under 15 s</span><b data-el="timePressureTight">–</b></div>
          </div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyReviews" title="Copy every reviewed game as CSV">copy reviews</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Worst games</span><span class="card-s">by errors</span></div>
          <div class="worst-list" data-el="worstGames" aria-label="No reviewed games yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Mistakes to review</span><span class="card-s">your moves</span></div>
          <div class="worst-list" data-el="mistakeFeed" aria-label="No marked mistakes yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Study plan</span><span class="card-s" data-el="planSamples">from your games</span></div>
          <div class="spread-cap"><span>next actions</span><b data-el="planSummary">–</b></div>
          <div class="plan-list" data-el="studyPlan" aria-label="No study plan yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Drill queue</span><span class="card-s" data-el="drillSamples">from your games</span></div>
          <div class="spread-cap"><span>spaced review</span><b data-el="drillSummary">–</b></div>
          <div class="drill-forecast" data-el="drillForecast" role="img" aria-label="No drills due in the next seven days">
            <div class="drill-forecast-bars" data-el="drillForecastBars"></div>
            <div class="drill-forecast-caption"><span data-el="drillForecastLine">–</span><span data-el="drillForecastWeek">–</span></div>
          </div>
          <div class="drill-list" data-el="drillList" aria-label="No drills yet"></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyDrills" title="Copy the drill queue as a plain-text checklist">copy plan</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Clean games</span><span class="card-s" data-el="cleanSamples">reviewed games</span></div>
          <div class="spread-cap"><span>blunder-free streak</span><b data-el="cleanSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Current</span><b data-el="cleanCurrent">–</b></div>
            <div class="row"><span>Best</span><b data-el="cleanBest">–</b></div>
            <div class="row"><span>Last clean</span><b data-el="cleanLast">–</b></div>
          </div>
          <div class="worst-list" data-el="bestGames" aria-label="No reviewed games yet"></div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Time controls</span><span class="card-s" data-el="tcSamples">saved clock class</span></div>
          <div class="spread-cap"><span>score by time class</span><b data-el="tcSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Bullet</span><b data-el="tcBullet">–</b></div>
            <div class="row"><span>Blitz</span><b data-el="tcBlitz">–</b></div>
            <div class="row"><span>Rapid</span><b data-el="tcRapid">–</b></div>
            <div class="row"><span>Daily</span><b data-el="tcDaily">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Records</span><span class="card-s">saved games</span></div>
          <div class="spread-cap"><span>personal bests</span><b data-el="recSummary">–</b></div>
          <div class="rows">
            <div class="row"><span>Win streak</span><b data-el="recStreak">–</b></div>
            <div class="row"><span>Unbeaten</span><b data-el="recUnbeaten">–</b></div>
            <div class="row"><span>Best game</span><b data-el="recBestAcpl">–</b></div>
            <div class="row"><span>Best accuracy</span><b data-el="recBestAcc">–</b></div>
            <div class="row"><span>Best day</span><b data-el="recBestDay">–</b></div>
            <div class="row"><span>Biggest upset</span><b data-el="recUpset">–</b></div>
            <div class="row"><span>Win rate by side</span><b data-el="recColor">–</b></div>
            <div class="row"><span>Vs rated</span><b data-el="recSide">–</b></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Rating</span><span class="card-s">saved games</span></div>
          <div class="rating-card">
            <div class="rating-head"><span>Rating path</span><b data-el="ratingChange">–</b></div>
            <div class="rating-path" data-el="ratingPath" role="img" aria-label="No rating samples"></div>
            <div class="rating-meta"><span>start <b data-el="ratingStart">–</b></span><span>peak <b data-el="ratingPeak">–</b></span><span>now <b data-el="ratingNow">–</b></span></div>
            <div class="rating-pace"><span class="rp-k">Pace</span><b data-el="ratingPaceValue">–</b><span class="rp-note" data-el="ratingPaceNote">three rated games fill this line</span></div>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Openings</span><span class="card-s">click one to filter</span></div>
          <div class="side-list" data-el="statsSides" aria-label="Record by side"></div>
          <div class="opening-colors" data-el="statsOpeningColors" aria-label="Best opening by side"></div>
          <div class="opening-cap"><span data-el="openingCap">Biggest leaks · loss per move</span><button class="opening-sort" type="button" data-el="openingSort" data-mode="leaks" aria-pressed="false" title="Switch between loss per move and score, where a draw is half a point">by score</button></div>
          <div class="opening-list" data-el="statsOpenings" aria-label="Openings by loss per move, worst first"></div>
          <div class="card-actions">
            <button class="act" type="button" data-el="copyStats" title="Copy the last 20 games as CSV">copy stats</button>
            <button class="act" type="button" data-el="copyStatsJson" title="Copy the stats view for this filter as JSON">copy json</button>
          </div>
        </div>
        <div class="card">
          <div class="card-h"><span class="card-t">Opening leaks</span><span class="card-s">2+ games · by losses</span></div>
          <div class="opening-leaks" data-el="openingLeaks" aria-label="No opening pattern with two games yet"></div>
        </div>
      </div>
    </div>
  </div>
  <div class="history" data-el="history" hidden></div>
  <div class="foot"><span data-el="foot">waiting</span><span class="warnline" data-el="warn"></span><span class="made">made by ezur</span></div>
  <span class="size-hint" data-el="sizeHint" role="status" aria-live="polite" aria-label="Panel size while resizing" hidden></span>
  <div class="resize" data-el="resize" role="separator" aria-orientation="horizontal" tabindex="0" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown" aria-label="Resize the panel. Drag the corner, use the arrow keys, or double-click to fit it again." title="Drag or use the arrow keys to resize. Home or double-click resets the size."></div>
</div>
`;

function clockText(ms) {
  const total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}:${String(total % 60).padStart(2, '0')}`;
}

const THEME_NAMES = { paper: 'Paper', carbon: 'Carbon', aurora: 'Aurora', sunset: 'Sunset', ice: 'Ice', violet: 'Violet', rgb: 'RGB' };

// @property inside a shadow root is ignored by Chrome: --nt-hue would jump
// from 0 to 360 instead of easing, and the RGB skin would flash red to red.
// CSS.registerProperty registers it on the document, where the shadow tree
// inherits it, and does not depend on injected styles or the page CSP.
function registerThemeProperties() {
  try {
    if (window.__cwThemeProps || !window.CSS || typeof window.CSS.registerProperty !== 'function') return;
    window.CSS.registerProperty({ name: '--nt-hue', syntax: '<number>', inherits: true, initialValue: '0' });
    window.__cwThemeProps = true;
  } catch { /* already registered or browser unsupported */ }
}

class WraithPanel {
  constructor(cfg, handlers) {
    registerThemeProperties();
    this.cfg = cfg;
    this.handlers = handlers;
    this.host = document.createElement('div');
    this.host.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483000;';
    this.shadow = this.host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = PANEL_CSS;
    this.shadow.appendChild(style);

    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'Chess Wraith control panel');
    panel.style.pointerEvents = 'auto';
    panel.innerHTML = PANEL_HTML;
    panel.dataset.mode = 'auto';
    this.shadow.appendChild(panel);
    this.panel = panel;
    this.el = {};
    for (const node of panel.querySelectorAll('[data-el]')) this.el[node.dataset.el] = node;

    this.hidden = false;
    this.#wire();
    this.setTab(cfg.panelTab, false);
    this.setMode(cfg.panelMode, false);
    this.setTheme(cfg.theme || 'carbon');
    this.setRgbSpeed(cfg.rgbSpeed);
    this.panel.dataset.collapsed = String(Boolean(cfg.panelCollapsed));
    this.#restorePosition();
    this.#restoreSize();
    // An alt-tab, a zoom change or a rotated screen can shrink the viewport
    // under a saved corner; reclamp without rewriting the stored value.
    window.addEventListener('resize', () => {
      if (Number.isFinite(this.cfg.panelW)) this.#previewSize(this.cfg.panelW, this.cfg.panelH);
      // The clamp is visual only: a temporary shrink must not rewrite the
      // corner the user chose, or growing the window back loses it.
      if (Number.isFinite(this.cfg.panelX)) this.#placePanel(this.cfg.panelX, this.cfg.panelY, false);
    });
    this.render();
  }

  mount() {
    if (!this.host.isConnected) (document.body || document.documentElement).appendChild(this.host);
  }

  unmount() {
    if (this.host.isConnected) this.host.remove();
  }

  paintRatingPath(path) {
    const box = this.el.ratingPath;
    if (!box) return;
    const change = this.el.ratingChange;
    const start = this.el.ratingStart;
    const peak = this.el.ratingPeak;
    const now = this.el.ratingNow;
    if (!path || !path.games) {
      change.textContent = '–';
      start.textContent = '–';
      peak.textContent = '–';
      now.textContent = '–';
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no rating samples yet';
      box.replaceChildren(empty);
      box.setAttribute('aria-label', 'No rating samples');
      this.ratingKey = '';
      return;
    }
    const delta = path.change > 0 ? `+${path.change}` : String(path.change);
    change.textContent = `${delta} pts`;
    change.title = 'Change from the first to the last saved game in this filter.';
    start.textContent = String(path.start);
    peak.textContent = String(path.peak);
    now.textContent = String(path.end);
    box.setAttribute('aria-label', `Rating path over ${path.games} game${path.games === 1 ? '' : 's'}. Start ${path.start}. Peak ${path.peak}. Now ${path.end}. ${delta} points.`);
    const key = path.points.map((point) => point.rating).join(',');
    if (this.ratingKey === key) return;
    this.ratingKey = key;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'rating-svg');
    svg.setAttribute('viewBox', '0 0 100 40');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    for (const y of [4, 20, 36]) {
      const grid = document.createElementNS(ns, 'line');
      grid.setAttribute('class', 'grid');
      grid.setAttribute('x1', '0');
      grid.setAttribute('x2', '100');
      grid.setAttribute('y1', String(y));
      grid.setAttribute('y2', String(y));
      svg.appendChild(grid);
    }
    const low = Math.min(...path.points.map((point) => point.rating));
    const high = Math.max(...path.points.map((point) => point.rating));
    const flat = high === low;
    const span = high - low || 1;
    const x = (index) => path.games === 1 ? 50 : (index / (path.games - 1)) * 100;
    const y = (rating) => flat ? 20 : 36 - ((rating - low) / span) * 32;
    if (path.games > 1) {
      const line = document.createElementNS(ns, 'polyline');
      line.setAttribute('class', 'line');
      line.setAttribute('points', path.points.map((point, index) => `${x(index).toFixed(2)},${y(point.rating).toFixed(2)}`).join(' '));
      svg.appendChild(line);
    }
    // A point per rated game: the line shows the shape, the points let a
    // reader see each game without a second table. The chart stays aria-hidden;
    // the full sentence above it is the screen-reader copy.
    path.points.forEach((point, index) => {
      const dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('class', 'point');
      dot.setAttribute('cx', String(x(index)));
      dot.setAttribute('cy', String(y(point.rating)));
      dot.setAttribute('r', '.8');
      const title = document.createElementNS(ns, 'title');
      title.textContent = `Game ${index + 1} of ${path.games}: ${point.rating} (${point.result})`;
      dot.appendChild(title);
      svg.appendChild(dot);
    });
    const last = document.createElementNS(ns, 'circle');
    last.setAttribute('class', 'dot');
    last.setAttribute('cx', String(x(path.games - 1)));
    last.setAttribute('cy', String(y(path.end)));
    last.setAttribute('r', '1.8');
    svg.appendChild(last);
    if (path.peakIndex !== path.games - 1) {
      const top = document.createElementNS(ns, 'circle');
      top.setAttribute('class', 'peak');
      top.setAttribute('cx', String(x(path.peakIndex)));
      top.setAttribute('cy', String(y(path.peak)));
      top.setAttribute('r', '1.6');
      svg.appendChild(top);
    }
    box.replaceChildren(svg);
  }

  paintRatingPace(pace) {
    const value = this.el.ratingPaceValue;
    const note = this.el.ratingPaceNote;
    if (!value || !note) return;
    value.classList.remove('down', 'flat');
    if (!pace || !pace.games) {
      value.textContent = '–';
      note.textContent = 'No rated games yet.';
      return;
    }
    if (pace.samples < 3) {
      value.textContent = '–';
      note.textContent = `${pace.samples} rated game${pace.samples === 1 ? '' : 's'} · three are needed.`;
      return;
    }
    const sign = pace.slope > 0 ? '+' : '';
    value.textContent = `${sign}${pace.slope.toFixed(1)} / game`;
    value.title = 'Change per rated game over the newest samples in this filter.';
    if (pace.direction === 'up') {
      note.textContent = `last ${pace.samples} rated · ${pace.toTarget} pts to ${pace.target} · about ${pace.gamesToTarget > 99 ? '100+' : pace.gamesToTarget} games`;
    } else if (pace.direction === 'down') {
      value.classList.add('down');
      note.textContent = `last ${pace.samples} rated · next 25 at ${pace.target}`;
    } else {
      value.classList.add('flat');
      note.textContent = `last ${pace.samples} rated · flat · next 25 at ${pace.target}`;
    }
    note.title = `From ${pace.from} to ${pace.to} over ${pace.samples} rated games.`;
  }

  // Six bands over the filtered games. The label carries the same facts as the
  // bars, and an unchanged archive does not rebuild the chart on every tick.
  paintSpread(spread) {
    const box = this.el.spread;
    if (!box) return;
    const data = spread || reportAcplSpread([]);
    const summary = this.el.spreadSummary;
    const samples = this.el.spreadSamples;
    const key = `${data.games}|${data.median}|${data.p25}|${data.p75}|${data.bins.map((bin) => bin.count).join(',')}`;
    box.setAttribute('aria-label', data.games < 3
      ? `Loss per move spread needs three games. ${data.games} saved.`
      : `Loss per move spread over ${data.games} games. Median ${data.median} centipawns. Half the games sit between ${data.p25} and ${data.p75}. Most games: ${data.peak ? data.peak.label : 'none'} centipawns.`);
    if (this.spreadKey === key) return;
    this.spreadKey = key;
    if (summary) {
      summary.textContent = data.games < 3
        ? (data.games ? `${data.games} of 3 games` : '3 games fill this')
        : `median ${data.median} · half ${data.p25}–${data.p75}`;
    }
    if (samples) samples.textContent = data.games ? `${data.games} game${data.games === 1 ? '' : 's'}` : 'consistency';
    const nodes = data.bins.map((bin) => {
      const cell = document.createElement('div');
      cell.className = `spread-cell${bin.count ? '' : ' zero'}`;
      cell.title = `${bin.label} cp · ${bin.count} game${bin.count === 1 ? '' : 's'}`;
      cell.setAttribute('aria-hidden', 'true');
      const count = document.createElement('b');
      count.textContent = String(bin.count);
      const bar = document.createElement('i');
      bar.style.height = `${bin.count && data.max ? Math.max(6, Math.round((bin.count / data.max) * 76)) : 0}%`;
      cell.append(count, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Three length bands. The bar is the score, so a taller bar is a better
  // result in that band; the count and the games go in the label and title.
  paintLength(length) {
    const box = this.el.lengthChart;
    if (!box) return;
    const data = length || reportLengthBuckets([]);
    const summary = this.el.lengthSummary;
    const samples = this.el.lengthSamples;
    const key = `${data.games}|${data.rows.map((row) => `${row.games}:${row.score}`).join(',')}`;
    const parts = data.rows.map((row) => `${row.label} moves: ${row.score}% in ${row.games} game${row.games === 1 ? '' : 's'}`);
    box.setAttribute('aria-label', data.games
      ? `Score by game length over ${data.games} games. ${parts.join('. ')}.`
      : 'No games with a move count yet');
    if (this.lengthKey === key) return;
    this.lengthKey = key;
    if (summary) summary.textContent = data.best
      ? `best ${data.best.label} · ${data.best.score}%`
      : '3 games fill this';
    if (samples) samples.textContent = data.games ? `${data.games} game${data.games === 1 ? '' : 's'}` : 'endgame';
    const nodes = data.rows.map((row) => {
      const cell = document.createElement('div');
      cell.className = `length-cell${row.games ? '' : ' zero'}`;
      cell.title = `${row.label} moves · ${row.games ? `${row.score}% in ${row.games} game${row.games === 1 ? '' : 's'}` : 'no games'}`;
      cell.setAttribute('aria-hidden', 'true');
      const score = document.createElement('b');
      score.textContent = row.games ? `${row.score}%` : '–';
      const bar = document.createElement('i');
      bar.style.height = `${row.games ? Math.max(3, Math.round(row.score * 0.5)) : 1}px`;
      cell.append(score, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Four blocks of five games. The key stops a two-second repaint from
  // rebuilding the bars when the archive did not change.
  paintBlocks(blocks) {
    const box = this.el.blockChart;
    if (!box) return;
    const data = blocks || reportBlocks([]);
    const summary = this.el.blockSummary;
    const samples = this.el.blockSamples;
    const key = `${data.games}|${data.blocks.map((block) => `${block.games}:${block.score}`).join(',')}`;
    const parts = data.blocks.map((block, index) =>
      `block ${index + 1}: ${block.score}% in ${block.games} game${block.games === 1 ? '' : 's'}`);
    box.setAttribute('aria-label', data.games
      ? `Score by five games over ${data.games} games. ${parts.join('. ')}.`
      : 'No saved games yet');
    if (this.blockKey === key) return;
    this.blockKey = key;
    if (summary) {
      summary.textContent = data.best && data.last
        ? `best ${data.best.score}% · last ${data.last.score}%`
        : 'five games fill a block';
    }
    if (samples) samples.textContent = data.games ? `${data.games} game${data.games === 1 ? '' : 's'}` : 'five games each';
    const nodes = data.blocks.map((block, index) => {
      const cell = document.createElement('div');
      const full = block.games === data.size;
      cell.className = `block-cell${block.games ? (full ? '' : ' partial') : ' zero'}`;
      cell.title = block.games
        ? `Block ${index + 1} · ${block.score}% in ${block.games} game${block.games === 1 ? '' : 's'}`
        : `Block ${index + 1} · no games`;
      cell.setAttribute('aria-hidden', 'true');
      const score = document.createElement('b');
      score.textContent = block.games ? `${block.score}%` : '–';
      const bar = document.createElement('i');
      bar.style.height = block.games ? `${Math.max(3, Math.round(block.score * 0.5))}px` : '1px';
      cell.append(score, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Six session bars. The key stops a two-second repaint from rebuilding
  // them when the archive did not change.
  paintSessions(sessions) {
    const box = this.el.sessionChart;
    if (!box) return;
    const data = sessions || reportSessions([]);
    const parts = data.sessions.map((row, index) =>
      `session ${index + 1}: ${row.score}% in ${row.games} game${row.games === 1 ? '' : 's'}`);
    box.setAttribute('aria-label', data.sessions.length
      ? `Score by session over ${data.count} session${data.count === 1 ? '' : 's'}. ${parts.join('. ')}.`
      : 'No sessions yet');
    const key = `${data.count}|${data.sessions.map((row) => `${row.games}:${row.score}`).join(',')}`;
    if (this.sessionKey === key) return;
    this.sessionKey = key;
    if (this.el.sessionSummary) {
      this.el.sessionSummary.textContent = data.last
        ? `last ${data.last.score}% · ${data.last.games} game${data.last.games === 1 ? '' : 's'}`
        : '30-min gaps';
    }
    if (this.el.sessionSamples) {
      this.el.sessionSamples.textContent = data.count
        ? `${data.count} session${data.count === 1 ? '' : 's'}`
        : '30 min gaps';
    }
    const nodes = data.sessions.map((row, index) => {
      const cell = document.createElement('div');
      cell.className = `block-cell${row.games ? '' : ' zero'}`;
      cell.title = row.games
        ? `Session ${index + 1} · ${row.score}% in ${row.games} game${row.games === 1 ? '' : 's'}`
        : `Session ${index + 1} · no games`;
      cell.setAttribute('aria-hidden', 'true');
      const score = document.createElement('b');
      score.textContent = row.games ? `${row.score}%` : '–';
      const bar = document.createElement('i');
      bar.style.height = row.games ? `${Math.max(3, Math.round(row.score * 0.5))}px` : '1px';
      cell.append(score, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Five fixed bands of performance minus rating. The median is the headline;
  // a game without a rating or five assessed moves is not a band.
  paintLevel(level) {
    const box = this.el.levelChart;
    if (!box) return;
    const data = level || reportLevel([]);
    const max = data.rows.reduce((most, row) => Math.max(most, row.count), 0);
    if (this.el.levelMedian) {
      this.el.levelMedian.textContent = data.games
        ? `median ${data.median > 0 ? '+' : ''}${data.median} · ${data.games} game${data.games === 1 ? '' : 's'}`
        : 'no rated games';
    }
    if (this.el.levelSamples) {
      this.el.levelSamples.textContent = data.games ? `${data.above} above · ${data.below} below` : 'performance - rating';
    }
    box.setAttribute('aria-label', data.games
      ? `Play versus account rating over ${data.games} game${data.games === 1 ? '' : 's'}. Median ${data.median > 0 ? 'plus ' : ''}${data.median}. ` + data.rows.map((row) => `${row.label}: ${row.count}`).join('. ')
      : 'No rated games yet. A game needs an account rating and five assessed moves.');
    const key = `${data.games}|${data.median}|${data.rows.map((row) => row.count).join(',')}`;
    if (this.levelKey === key) return;
    this.levelKey = key;
    const nodes = data.rows.map((row) => {
      const cell = document.createElement('div');
      cell.className = `block-cell${row.count ? '' : ' zero'}`;
      cell.title = `${row.label}: ${row.count} game${row.count === 1 ? '' : 's'} (${row.share}%)`;
      cell.setAttribute('aria-hidden', 'true');
      const count = document.createElement('b');
      count.textContent = String(row.count);
      const bar = document.createElement('i');
      bar.style.height = row.count && max ? `${Math.max(4, Math.round((row.count / max) * 34))}px` : '2px';
      cell.append(count, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Three bands of rival strength against the account rating. The bar is the
  // score in that band; the count and the games go in the label and the title.
  // A game missing either rating is not a band, it is an unrated rival.
  paintRivals(rivals) {
    const box = this.el.rivalChart;
    if (!box) return;
    const data = rivals || reportRivals([]);
    if (this.el.rivalSummary) {
      this.el.rivalSummary.textContent = data.games ? data.label : 'stronger or weaker';
    }
    if (this.el.rivalSamples) {
      this.el.rivalSamples.textContent = data.games
        ? `${data.games} game${data.games === 1 ? '' : 's'}`
        : 'opponent - account';
    }
    box.setAttribute('aria-label', data.games
      ? `Score by opponent strength over ${data.games} game${data.games === 1 ? '' : 's'}. ${data.detail} Rivals average ${data.average > 0 ? '+' : ''}${data.average} rating points.`
      : 'No rated rivals yet. A game needs both ratings and a result.');
    const key = `${data.games}|${data.rows.map((row) => `${row.games}:${row.score}`).join(',')}`;
    if (this.rivalKey === key) return;
    this.rivalKey = key;
    const nodes = data.rows.map((row) => {
      const cell = document.createElement('div');
      cell.className = `block-cell${row.games ? '' : ' zero'}`;
      const record = `${row.wins}W ${row.draws}D ${row.losses}L`;
      cell.title = row.games
        ? `${row.label} · ${row.score}% in ${row.games} game${row.games === 1 ? '' : 's'} (${record})`
        : `${row.label} · no games`;
      cell.setAttribute('aria-hidden', 'true');
      const score = document.createElement('b');
      score.textContent = row.games ? `${row.score}%` : '–';
      const bar = document.createElement('i');
      bar.style.height = row.games ? `${Math.max(3, Math.round(row.score * 0.5))}px` : '1px';
      cell.append(score, bar);
      return cell;
    });
    box.replaceChildren(...nodes);
  }

  // Blown wins: only games with a recorded peak count. A lead of three pawns
  // or more that did not end in a win is the number the card is named for.
  paintConversion(data) {
    const d = data || reportConversion([]);
    if (this.el.convSamples) {
      this.el.convSamples.textContent = d.games
        ? `${d.games} game${d.games === 1 ? '' : 's'} read`
        : 'led by 3+ pawns';
    }
    if (this.el.convSummary) {
      this.el.convSummary.textContent = d.leads ? `${d.rate}%` : '–';
      this.el.convSummary.title = d.leads
        ? `Won ${d.won} of ${d.leads} games that reached a winning lead. ${d.detail}`
        : 'A game needs a recorded peak of +3.00 or more on your turn.';
    }
    if (this.el.convLeads) {
      this.el.convLeads.textContent = d.leads ? String(d.leads) : '–';
      this.el.convLeads.title = 'Games in this filter where your side led by three pawns or more on your own turn.';
    }
    if (this.el.convWon) {
      this.el.convWon.textContent = d.leads ? `${d.won} · ${d.rate}%` : '–';
      this.el.convWon.title = 'Winning leads converted into a win.';
    }
    if (this.el.convBlown) {
      this.el.convBlown.textContent = d.leads ? `${d.blown}${d.blown ? ` (${d.drew}D ${d.lost}L)` : ''}` : '–';
      this.el.convBlown.title = 'Games led by three pawns or more and drawn or lost.';
    }
    if (this.el.convWorst) {
      this.el.convWorst.textContent = d.worst ? `${leadText(d.worst.peakCp)} ${d.worst.result}` : '–';
      this.el.convWorst.title = d.worst
        ? `Biggest lead given away: ${leadText(d.worst.peakCp)}, finished ${d.worst.result}.`
        : 'No winning lead given away in this filter.';
    }
  }

  // Errors by phase: the reviewed games in the filter add up their phase rows.
  // A phase with no graded move reads as zero loss, not as a missing sample.
  paintPhases(data) {
    const d = data || reportPhases([]);
    if (this.el.phaseSamples) {
      this.el.phaseSamples.textContent = d.games
        ? `${d.games} reviewed`
        : 'opening · middle · endgame';
    }
    if (this.el.phaseSummary) {
      this.el.phaseSummary.textContent = d.games ? (d.worst ? d.label : 'no loss') : '–';
      this.el.phaseSummary.title = d.games ? d.detail : 'Finish a game with graded moves to see the phase breakdown.';
    }
    const cells = [
      [this.el.phaseOpening, d.rows[0]],
      [this.el.phaseMiddle, d.rows[1]],
      [this.el.phaseEndgame, d.rows[2]]
    ];
    for (const [el, row] of cells) {
      if (!el || !row) continue;
      const graded = d.games > 0 && row.moves > 0;
      el.textContent = graded
        ? `${row.lost} cp · ${row.errors} err · ${row.share ?? 0}%`
        : (d.games ? 'no loss' : '–');
      el.title = graded
        ? `${row.label}: ${row.lost} centipawns lost over ${row.moves} graded move${row.moves === 1 ? '' : 's'}, ${row.errors} error${row.errors === 1 ? '' : 's'}, ${row.share ?? 0}% of the total loss.`
        : `No graded move in the ${row.label} across the reviewed games.`;
    }
  }

  // Errors by the piece that moved, added up across the reviewed games in the
  // filter. A piece with no graded move reads as no moves, never as a clean one.
  paintPieces(data) {
    const d = data || reportPieces([]);
    if (this.el.pieceSamples) {
      this.el.pieceSamples.textContent = d.games ? `${d.games} reviewed` : 'loss by piece moved';
    }
    if (this.el.pieceSummary) {
      this.el.pieceSummary.textContent = d.games ? d.label : '–';
      this.el.pieceSummary.title = d.detail;
    }
    const cells = [
      [this.el.piecePawn, d.rows[0]],
      [this.el.pieceKnight, d.rows[1]],
      [this.el.pieceBishop, d.rows[2]],
      [this.el.pieceRook, d.rows[3]],
      [this.el.pieceQueen, d.rows[4]],
      [this.el.pieceKing, d.rows[5]]
    ];
    for (const [el, row] of cells) {
      if (!el || !row) continue;
      const graded = d.games > 0 && row.moves > 0;
      el.textContent = graded
        ? `${row.lost} cp · ${row.errors} err · ${row.share ?? 0}%`
        : (d.games ? 'no moves' : '–');
      el.title = graded
        ? `${row.label}: ${row.lost} centipawns lost over ${row.moves} graded move${row.moves === 1 ? '' : 's'}, ${row.errors} error${row.errors === 1 ? '' : 's'}, ${row.share ?? 0}% of the total loss.`
        : `No graded ${row.label.replace(/ moves$/, '')} move in the reviewed games.`;
    }
  }

  // Loose pieces on the current board: what the opponent can take from us and
  // what we can take from them, plus our pinned pieces. No readable board reads
  // as no board, never as a clean position.
  paintThreats(data) {
    const has = Boolean(data && (Array.isArray(data.you) || Array.isArray(data.them)));
    const you = has && Array.isArray(data.you) ? data.you : [];
    const them = has && Array.isArray(data.them) ? data.them : [];
    const pins = has && Array.isArray(data.pins) ? data.pins : [];
    if (this.el.threatCard) this.el.threatCard.dataset.state = has ? (you.length ? 'watch' : 'ok') : 'none';
    if (this.el.threatState) {
      this.el.threatState.textContent = has
        ? (you.length ? `${you.length} hanging` : 'none hanging')
        : 'no board';
    }
    const detail = (rows) => rows
      .map((row) => `${row.name} ${row.square} (${row.loss} for a ${row.attacker}, ${row.defended ? 'defended' : 'undefended'}${row.pinned ? `, pinned to the ${row.pinned}` : ''})`)
      .join('; ');
    if (this.el.threatMine) {
      this.el.threatMine.textContent = has ? threatSummary(you) : '–';
      this.el.threatMine.className = has ? (you.length ? 'warn' : 'good') : '';
      this.el.threatMine.title = !has
        ? 'Open a game to read the threats.'
        : you.length
          ? `Attacked and not held: ${detail(you)}.`
          : 'No loose piece on your side of the board.';
    }
    if (this.el.threatTheirs) {
      this.el.threatTheirs.textContent = has ? threatSummary(them) : '–';
      this.el.threatTheirs.className = has && them.length ? 'good' : '';
      this.el.threatTheirs.title = !has
        ? 'Open a game to read the threats.'
        : them.length
          ? `Loose on their side: ${detail(them)}.`
          : 'No loose piece on their side of the board.';
    }
    if (this.el.threatPins) {
      this.el.threatPins.textContent = has ? threatPinSummary(pins) : '–';
      this.el.threatPins.className = has ? (pins.length ? 'warn' : 'good') : '';
      this.el.threatPins.title = !has
        ? 'Open a game to read the threats.'
        : pins.length
          ? `Pinned: ${pins.map((row) => `${row.name} ${row.square} to the ${row.target} (${row.by})`).join('; ')}.`
          : 'No pinned piece on your side of the board.';
    }
  }

  // The rival's public games: what they open with, where they score worst and
  // the record against this account. A missing name or a failed read is said in
  // words, never filled with a guess.
  paintScout(view) {
    const card = this.el.scoutCard;
    if (!card) return;
    const rival = view && view.rival ? String(view.rival) : '';
    const data = view && view.data ? view.data : null;
    const pending = Boolean(view && view.pending);
    const error = view && view.error ? String(view.error) : '';
    card.dataset.state = !rival ? 'none' : data ? 'ready' : error ? 'error' : 'loading';
    if (this.el.scoutState) {
      this.el.scoutState.textContent = !rival
        ? 'no rival'
        : data
          ? `${data.games} public games`
          : pending
            ? 'reading…'
            : error
              ? 'no public games'
              : 'waiting';
    }
    if (this.el.scoutRival) this.el.scoutRival.textContent = rival || '–';
    const blank = (el, text, title) => {
      if (!el) return;
      el.textContent = text;
      el.className = '';
      el.title = title;
    };
    if (!data) {
      const why = !rival
        ? 'Open a game to read the rival.'
        : pending
          ? 'Reading the rival public games from the Chess.com public API.'
          : error
            ? `No public games read for this rival (${error}).`
            : 'Waiting for the rival public games.';
      blank(this.el.scoutRecord, '–', why);
      blank(this.el.scoutWhite, '–', why);
      blank(this.el.scoutBlack, '–', why);
      blank(this.el.scoutWeak, '–', why);
      blank(this.el.scoutH2h, '–', why);
      return;
    }
    const pct = (value) => (Number.isFinite(Number(value)) ? `${Math.round(Number(value))}%` : '–');
    const line = (row) => (row ? `${row.san} ${pct(row.share)} · ${pct(row.score)}` : '–');
    const record = `${data.games} · ${data.wins}W ${data.draws}D ${data.losses}L · ${pct(data.score)}`;
    const white = data.white && data.white.top ? line(data.white.top) : '–';
    const answer = data.black && Array.isArray(data.black.answers) && data.black.answers[0]
      ? data.black.answers[0]
      : null;
    const black = answer && answer.moves && answer.moves[0]
      ? `vs ${answer.to}: ${line(answer.moves[0])}`
      : data.black && data.black.top
        ? line(data.black.top)
        : '–';
    const weak = data.weak ? `${data.weak.label} · ${pct(data.weak.score)} · ${data.weak.games}g` : 'none yet';
    const h2h = data.h2h
      ? `${data.h2h.wins}W ${data.h2h.draws}D ${data.h2h.losses}L · ${pct(data.h2h.score)}`
      : 'first meeting';
    const full = typeof scoutText === 'function' ? scoutText(data) : '';
    const set = (el, text, title, tone) => {
      if (!el) return;
      el.textContent = text;
      el.className = tone || '';
      el.title = title;
    };
    set(this.el.scoutRecord, record, `${data.games} public games: ${data.wins} wins, ${data.draws} draws, ${data.losses} losses. ${full}`, data.score >= 50 ? 'good' : 'warn');
    set(this.el.scoutWhite, white, data.white && data.white.top
      ? `As white: ${data.white.top.san} in ${pct(data.white.top.share)} of games, ${pct(data.white.top.score)} score over ${data.white.top.games} games.`
      : 'No white game read for this rival.', '');
    set(this.el.scoutBlack, black, answer && answer.moves && answer.moves[0]
      ? `As black against ${answer.to}: ${answer.moves[0].san} in ${pct(answer.moves[0].share)} of games, ${pct(answer.moves[0].score)} score over ${answer.moves[0].games} games.`
      : data.black && data.black.top
        ? `As black: ${data.black.top.san} in ${pct(data.black.top.share)} of games, ${pct(data.black.top.score)} score.`
        : 'No black game read for this rival.', '');
    set(this.el.scoutWeak, weak, data.weak
      ? `Lowest score with two or more games: ${data.weak.label}, ${pct(data.weak.score)} over ${data.weak.games} games.`
      : 'No line with two or more games scores under 50% yet.', data.weak ? 'good' : '');
    set(this.el.scoutH2h, h2h, data.h2h
      ? `Games against this account: ${data.h2h.wins} wins, ${data.h2h.draws} draws, ${data.h2h.losses} losses.`
      : 'No game against this account in the public archive.', '');
  }

  // Accuracy across the reviewed games in the filter. The trend compares the
  // last five reviewed games with the five before them; a short archive shows
  // the mean and a dash instead of an invented direction.
  paintAccuracyCard(data) {
    const d = data || reportAccuracy([]);
    if (this.el.statAccSamples) {
      this.el.statAccSamples.textContent = d.games ? `${d.games} reviewed` : 'reviewed games';
    }
    if (this.el.statAccSummary) {
      this.el.statAccSummary.textContent = d.mean === null ? '–' : d.label;
      this.el.statAccSummary.title = d.detail;
    }
    if (this.el.statAccMean) {
      this.el.statAccMean.textContent = d.mean === null ? '–' : `${d.mean}%`;
      this.el.statAccMean.className = d.mean === null ? '' : (d.mean >= 80 ? 'good' : d.mean < 60 ? 'warn' : '');
      this.el.statAccMean.title = 'Mean of the per-game accuracy over the reviewed games in this filter.';
    }
    if (this.el.statAccRecent) {
      this.el.statAccRecent.textContent = d.recent === null
        ? '–'
        : d.trend === null ? `${d.recent}%` : `${d.recent}% (${d.trend > 0 ? '+' : ''}${d.trend})`;
      this.el.statAccRecent.className = d.trend === null ? '' : (d.trend > 0 ? 'good' : d.trend < 0 ? 'bad' : '');
      this.el.statAccRecent.title = d.trend === null
        ? `Mean accuracy of the last ${ACCURACY_WINDOW} reviewed games.`
        : `Last ${ACCURACY_WINDOW} averaged ${d.recent}%, the ${ACCURACY_WINDOW} before ${d.prior}% (${d.trend > 0 ? '+' : ''}${d.trend}).`;
    }
    if (this.el.statAccBest) {
      this.el.statAccBest.textContent = d.best ? `${d.best.accuracy}% · ${d.best.result}` : '–';
      this.el.statAccBest.title = d.best
        ? `Most accurate reviewed game: ${d.best.accuracy}%, ${d.best.result}.` : 'No reviewed game yet.';
    }
    if (this.el.statAccWorst) {
      this.el.statAccWorst.textContent = d.worst ? `${d.worst.accuracy}% · ${d.worst.result}` : '–';
      this.el.statAccWorst.title = d.worst
        ? `Least accurate reviewed game: ${d.worst.accuracy}%, ${d.worst.result}.` : 'No reviewed game yet.';
    }
  }

  // Time trouble across the reviewed games in the filter. Moves under 30 s
  // and under 15 s show their count, accuracy and errors; no timed moves reads
  // as an honest empty state instead of a perfect score.
  paintTimePressure(data) {
    const d = data || reportTimePressure([]);
    if (this.el.timePressureSamples) {
      this.el.timePressureSamples.textContent = d.games
        ? `${d.games} reviewed · ${d.timed} timed`
        : 'timed moves';
    }
    if (this.el.timePressureSummary) {
      this.el.timePressureSummary.textContent = d.games ? d.label : '–';
      this.el.timePressureSummary.title = d.detail;
    }
    const cells = [
      [this.el.timePressureLow, d.under30],
      [this.el.timePressureTight, d.under15]
    ];
    for (const [el, row] of cells) {
      if (!el) continue;
      const has = d.games > 0 && row.moves > 0;
      el.textContent = has
        ? `${row.moves} move${row.moves === 1 ? '' : 's'} · ${row.accuracy === null ? '–' : `${row.accuracy}%`} · ${row.errors} err`
        : (d.games ? 'no moves' : '–');
      el.className = has ? (row.errors > 0 ? 'warn' : 'good') : '';
      el.title = has
        ? `${row.lost} centipawns lost over ${row.moves} graded move${row.moves === 1 ? '' : 's'}, ${row.errors} error${row.errors === 1 ? '' : 's'}, ${row.blunders} blunder${row.blunders === 1 ? '' : 's'}.`
        : (d.games ? 'No graded move with the clock this low.' : 'Finish a game with graded moves and a clock to see time trouble.');
    }
  }

  // Worst reviewed games in the filter: error count, accuracy and the pattern
  // that hurt. A row with a known opening is a filter button, matching the
  // opening rows above.
  paintWorstGames(rows, opening) {
    const box = this.el.worstGames;
    if (!box) return;
    const list = Array.isArray(rows) ? rows : [];
    const key = `${opening || 'all'}|${JSON.stringify(list)}`;
    if (this.worstKey === key) return;
    this.worstKey = key;
    const nodes = [];
    for (const row of list) {
      const line = document.createElement('button');
      line.type = 'button';
      line.className = 'worst-row';
      line.dataset.opening = row.opening;
      const known = row.opening && row.opening !== 'unknown';
      if (!known) line.dataset.unknown = 'true';
      if (known && opening === row.opening) line.setAttribute('aria-current', 'true');
      line.title = known
        ? `Filter Stats by ${row.opening}`
        : 'No opening label stored for this game';
      const main = document.createElement('span');
      main.className = 'wr-main';
      const head = document.createElement('span');
      head.className = 'wr-head';
      const name = document.createElement('b');
      name.textContent = row.opening;
      const detail = document.createElement('span');
      detail.textContent = `${row.result} · ${row.accuracy === null ? '–' : `${row.accuracy}%`} · ${row.errors} err`;
      head.append(name, detail);
      main.appendChild(head);
      if (row.pattern) {
        const pattern = document.createElement('i');
        pattern.textContent = row.pattern;
        main.appendChild(pattern);
      }
      const meta = document.createElement('span');
      meta.className = 'wr-meta';
      meta.textContent = `${row.errors} err`;
      line.append(main, meta);
      if (known) {
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === row.opening ? 'all' : row.opening;
          this.render(this.lastView);
        });
      }
      line.setAttribute('aria-label', `${row.opening}, ${row.result}, ${row.accuracy === null ? 'no accuracy' : `${row.accuracy}% accuracy`}, ${row.errors} errors${row.pattern ? `, ${row.pattern}` : ''}${known ? ', click to filter' : ''}`);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no reviewed games yet';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', list.length
      ? `Worst reviewed games by errors: ${list.slice(0, 3).map((row) => `${row.opening} ${row.errors} err`).join(', ')}`
      : 'No reviewed games yet');
  }

  // Your own marked mistakes across the reviewed games in the filter, newest
  // game first and the costliest move first. A row with a known opening is a
  // filter button, matching the Worst games card above.
  paintMistakeFeed(rows, opening) {
    const box = this.el.mistakeFeed;
    if (!box) return;
    const list = Array.isArray(rows) ? rows : [];
    const key = `${opening || 'all'}|${JSON.stringify(list)}`;
    if (this.mistakeKey === key) return;
    this.mistakeKey = key;
    const nodes = [];
    for (const row of list) {
      const line = document.createElement('button');
      line.type = 'button';
      line.className = 'worst-row mistake-row';
      line.dataset.opening = row.opening;
      line.dataset.label = row.label;
      const known = row.opening && row.opening !== 'unknown';
      if (!known) line.dataset.unknown = 'true';
      if (known && opening === row.opening) line.setAttribute('aria-current', 'true');
      const move = `${moveNumberLabel(row.ply, row.side)} ${row.san || '–'}`;
      line.title = `${move} ${row.label}, ${row.loss} centipawns lost${row.best ? `; best move ${row.best}` : ''}${known ? ` · click to filter by ${row.opening}` : ''}`;
      const main = document.createElement('span');
      main.className = 'wr-main';
      const head = document.createElement('span');
      head.className = 'wr-head';
      const name = document.createElement('b');
      name.textContent = move;
      const detail = document.createElement('span');
      detail.textContent = row.opening;
      head.append(name, detail);
      main.appendChild(head);
      const hint = document.createElement('i');
      hint.textContent = `${row.label}${row.best ? ` · best ${row.best}` : ''}`;
      main.appendChild(hint);
      const meta = document.createElement('span');
      meta.className = 'wr-meta';
      meta.textContent = `-${row.loss} cp`;
      line.append(main, meta);
      if (known) {
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === row.opening ? 'all' : row.opening;
          this.render(this.lastView);
        });
      }
      line.setAttribute('aria-label', `${move}, ${row.label}, ${row.loss} centipawns lost${row.best ? `, best move ${row.best}` : ''}, ${row.opening}${known ? ', click to filter' : ''}`);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no marked mistakes yet';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', list.length
      ? `Your marked mistakes to review: ${list.slice(0, 3).map((row) => `${row.label} ${row.san}`).join(', ')}`
      : 'No marked mistakes yet');
  }

  // Next study actions from the filter's own games. Rows with an opening
  // filter Stats, matching the leak and worst-game rows; the rest are text.
  paintStudyPlan(data, opening) {
    const d = data || reportStudyPlan([]);
    if (this.el.planSamples) this.el.planSamples.textContent = d.reviewed ? `${d.reviewed} reviewed` : 'from your games';
    if (this.el.planSummary) {
      this.el.planSummary.textContent = d.label;
      this.el.planSummary.title = d.detail;
    }
    const box = this.el.studyPlan;
    if (!box) return;
    const items = Array.isArray(d.items) ? d.items : [];
    const key = `${opening || 'all'}|${JSON.stringify(items)}|${d.label}`;
    if (this.planKey === key) return;
    this.planKey = key;
    const nodes = [];
    for (const item of items) {
      const line = document.createElement(item.opening ? 'button' : 'div');
      line.className = 'worst-row plan-row';
      if (item.opening) {
        line.type = 'button';
        line.dataset.opening = item.opening;
        if (opening === item.opening) line.setAttribute('aria-current', 'true');
        line.title = `Filter Stats by ${item.opening}`;
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === item.opening ? 'all' : item.opening;
          this.render(this.lastView);
        });
      } else {
        line.dataset.unknown = 'true';
      }
      const main = document.createElement('span');
      main.className = 'wr-main';
      const head = document.createElement('span');
      head.className = 'wr-head';
      const title = document.createElement('b');
      title.textContent = item.title;
      head.appendChild(title);
      const detail = document.createElement('i');
      detail.textContent = item.detail;
      main.append(head, detail);
      line.appendChild(main);
      line.setAttribute('aria-label', `${item.title}. ${item.detail}`);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = d.reviewed ? 'no repeated leak yet' : 'finish a reviewed game to build a plan';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', items.length
      ? `Study plan: ${items.map((item) => item.title).join(', ')}`
      : 'No study plan yet');
  }

  // Seven-day due forecast under the Drill queue header: one column per day
  // from today, counted from the queue's own due dates. Columns scale to the
  // tallest day, so a quiet week reads as an empty strip, not an invented one.
  paintDrillForecast(queue, now) {
    const bars = this.el.drillForecastBars;
    const line = this.el.drillForecastLine;
    const week = this.el.drillForecastWeek;
    const wrap = this.el.drillForecast;
    if (!bars) return;
    // The same clock the queue was built with: a fresh drill is due at that
    // instant, and reading Date.now() again a few ms later would count every
    // new drill as late.
    const f = reportDrillForecast(queue, now);
    const cards = queue && Array.isArray(queue.cards) ? queue.cards : [];
    const key = `${cards.length}|${f.days.join(',')}`;
    if (this.forecastKey !== key) {
      this.forecastKey = key;
      const max = Math.max(1, ...f.days);
      const nodes = [];
      for (let i = 0; i < f.days.length; i += 1) {
        const n = f.days[i];
        const col = document.createElement('div');
        col.className = n ? 'drill-forecast-col' : 'drill-forecast-col zero';
        if (i === 0) col.dataset.today = '1';
        col.setAttribute('aria-label', `${i === 0 ? 'today' : `in ${i}d`}: ${n} drill${n === 1 ? '' : 's'}`);
        const count = document.createElement('b');
        count.textContent = n ? String(n) : '';
        const bar = document.createElement('i');
        bar.style.height = n ? `${Math.max(3, Math.round((n / max) * 18))}px` : '2px';
        col.append(count, bar);
        nodes.push(col);
      }
      bars.replaceChildren(...nodes);
    }
    if (line) line.textContent = f.label;
    if (week) {
      const late = f.late ? ` · ${f.late} late` : '';
      week.textContent = cards.length ? `peak day +${f.peak}d${late}` : '';
      week.title = cards.length
        ? `${f.total} drill${f.total === 1 ? '' : 's'} in the next seven days; peak day is ${f.peak === 0 ? 'today' : `in ${f.peak}d`}.`
        : 'No drills in the next seven days.';
    }
    if (wrap) {
      wrap.setAttribute('aria-label', cards.length
        ? `Next seven days: ${f.days.map((n, i) => `${i === 0 ? 'today' : `in ${i}d`} ${n}`).join(', ')}`
        : 'No drills due in the next seven days');
    }
  }

  // Spaced drills from the same filtered leaks as the Study plan. Each row
  // persists a due date and box per account; done advances the interval and
  // again resets the drill to today. Opening rows also filter Stats.
  paintDrills(data, opening, account, now) {
    const d = data || reportDrillQueue([]);
    if (this.el.drillSamples) this.el.drillSamples.textContent = d.total ? d.label : 'from your games';
    if (this.el.drillSummary) {
      const next = (d.cards || []).find((card) => card.status === 'scheduled');
      this.el.drillSummary.textContent = d.total
        ? (d.due ? `${d.due} due now` : (next ? `next ${next.dueLabel}` : '–'))
        : '–';
      this.el.drillSummary.title = d.detail;
    }
    this.paintDrillForecast(d, now);
    const box = this.el.drillList;
    if (!box) return;
    const cards = Array.isArray(d.cards) ? d.cards : [];
    const key = `${account || ''}|${opening || 'all'}|${JSON.stringify(cards)}`;
    if (this.drillKey === key) return;
    this.drillKey = key;
    const nodes = [];
    for (const card of cards) {
      const row = document.createElement('div');
      row.className = 'drill-row';
      row.dataset.key = card.key;
      row.dataset.status = card.status;
      const main = document.createElement('div');
      main.className = 'drill-main';
      if (card.opening) {
        const title = document.createElement('button');
        title.type = 'button';
        title.className = 'drill-title';
        title.textContent = card.title;
        title.title = `Filter Stats by ${card.opening}`;
        if (opening === card.opening) title.setAttribute('aria-current', 'true');
        title.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === card.opening ? 'all' : card.opening;
          this.render(this.lastView);
        });
        main.appendChild(title);
      } else {
        const title = document.createElement('b');
        title.className = 'drill-title';
        title.textContent = card.title;
        main.appendChild(title);
      }
      const detail = document.createElement('span');
      detail.className = 'drill-detail';
      detail.textContent = card.detail;
      const meta = document.createElement('span');
      meta.className = 'drill-meta';
      meta.textContent = `${card.dueLabel} · box ${card.box}/5`;
      main.append(detail, meta);
      const acts = document.createElement('div');
      acts.className = 'drill-acts';
      const done = document.createElement('button');
      done.type = 'button';
      done.className = 'drill-btn';
      done.textContent = 'done';
      done.title = 'Advance the spaced review: 1, 3, 7, 14 and 30 days.';
      done.setAttribute('aria-label', `Mark ${card.title} done`);
      const again = document.createElement('button');
      again.type = 'button';
      again.className = 'drill-btn';
      again.textContent = 'again';
      again.title = 'Reset this drill to due today.';
      again.setAttribute('aria-label', `Reset ${card.title}`);
      const mark = (action) => {
        const acct = account || '';
        const current = readDrillState(acct);
        const done = drillMarkWithLog(current, readDrillLog(acct), card.key, action, Date.now());
        saveDrillState(acct, done.state);
        saveDrillLog(acct, done.log);
        // The next render must rebuild both the rows and the forecast from the
        // saved state: the cached keys otherwise keep the old due dates.
        this.drillKey = '';
        this.forecastKey = '';
        this.render(Object.assign({}, this.lastView || {}, { reportHistory: (this.lastView && this.lastView.reportHistory) || [] }));
      };
      done.addEventListener('click', () => mark('done'));
      again.addEventListener('click', () => mark('again'));
      acts.append(done, again);
      row.append(main, acts);
      row.setAttribute('aria-label', `${card.title}. ${card.detail}. ${card.dueLabel}.`);
      nodes.push(row);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = d.total ? 'no drills yet' : 'finish a reviewed game to build a drill queue';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', cards.length
      ? `Drill queue: ${cards.map((card) => `${card.title} ${card.dueLabel}`).join(', ')}`
      : 'No drills yet');
  }

  // Blunder-free streak and best reviewed games in the filter. A best row with
  // a known opening is a filter button, matching the worst games above.
  paintBestGames(data, opening) {
    const d = data || reportBestGames(null);
    if (this.el.cleanSamples) this.el.cleanSamples.textContent = d.games ? `${d.games} reviewed` : 'reviewed games';
    if (this.el.cleanSummary) {
      this.el.cleanSummary.textContent = d.games ? d.label : '–';
      this.el.cleanSummary.title = 'Reviewed games with zero blunders in a row, current and best.';
    }
    if (this.el.cleanCurrent) this.el.cleanCurrent.textContent = d.games ? String(d.current) : '–';
    if (this.el.cleanBest) this.el.cleanBest.textContent = d.games ? String(d.best) : '–';
    if (this.el.cleanLast) {
      this.el.cleanLast.textContent = d.lastClean
        ? `${d.lastClean.opening} · ${d.lastClean.result}${d.lastClean.accuracy === null ? '' : ` · ${d.lastClean.accuracy}%`}`
        : (d.games ? 'none yet' : '–');
      this.el.cleanLast.title = d.lastClean
        ? 'Newest reviewed game with zero blunders.'
        : 'No reviewed game with zero blunders yet.';
    }
    const box = this.el.bestGames;
    if (!box) return;
    const rows = Array.isArray(d.rows) ? d.rows : [];
    const key = `${opening || 'all'}|${JSON.stringify(rows)}`;
    if (this.bestKey === key) return;
    this.bestKey = key;
    const nodes = [];
    for (const row of rows) {
      const line = document.createElement('button');
      line.type = 'button';
      line.className = 'worst-row best-row';
      line.dataset.opening = row.opening;
      const known = row.opening && row.opening !== 'unknown';
      if (!known) line.dataset.unknown = 'true';
      if (known && opening === row.opening) line.setAttribute('aria-current', 'true');
      line.title = known ? `Filter Stats by ${row.opening}` : 'No opening label stored for this game';
      const main = document.createElement('span');
      main.className = 'wr-main';
      const head = document.createElement('span');
      head.className = 'wr-head';
      const name = document.createElement('b');
      name.textContent = row.opening;
      const detail = document.createElement('span');
      detail.textContent = `${row.result} · ${row.accuracy === null ? '–' : `${row.accuracy}%`} · ${row.blunders} blunder${row.blunders === 1 ? '' : 's'}`;
      head.append(name, detail);
      main.appendChild(head);
      if (known) {
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = opening === row.opening ? 'all' : row.opening;
          this.render(this.lastView);
        });
      }
      const meta = document.createElement('span');
      meta.className = 'wr-meta';
      meta.textContent = `${row.errors} err`;
      line.append(main, meta);
      line.setAttribute('aria-label', `${row.opening}, ${row.result}, ${row.accuracy === null ? 'no accuracy' : `${row.accuracy}% accuracy`}, ${row.blunders} blunders, ${row.errors} errors${known ? ', click to filter' : ''}`);
      nodes.push(line);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no reviewed games yet';
      nodes.push(empty);
    }
    box.replaceChildren(...nodes);
    box.setAttribute('aria-label', rows.length
      ? `Best reviewed games: ${rows.slice(0, 3).map((row) => `${row.opening} ${row.accuracy === null ? 'no accuracy' : `${row.accuracy}%`}`).join(', ')}`
      : 'No reviewed games yet');
  }

  // Time class rows from the stored field only. A class with no games stays a
  // dash; the best class is named by score, then by sample size.
  paintTimeControls(data) {
    const d = data || reportTimeControls([]);
    if (this.el.tcSamples) {
      this.el.tcSamples.textContent = d.games ? `${d.games} game${d.games === 1 ? '' : 's'}` : 'saved clock class';
    }
    if (this.el.tcSummary) {
      this.el.tcSummary.textContent = d.games ? d.label : '–';
      this.el.tcSummary.title = d.detail;
    }
    const refs = { bullet: 'tcBullet', blitz: 'tcBlitz', rapid: 'tcRapid', daily: 'tcDaily' };
    for (const row of d.rows) {
      const node = this.el[refs[row.key]];
      if (!node) continue;
      node.textContent = row.games ? `${row.score}% · ${row.games}g` : '–';
      node.className = row.games ? (d.best && d.best.key === row.key ? 'good' : '') : '';
      node.title = row.games
        ? `${row.wins}W ${row.draws}D ${row.losses}L · score ${row.score}%${row.accuracy === null ? '' : ` · ${row.accuracy}% accuracy`}${row.acpl === null ? '' : ` · ${row.acpl} cp`} across ${row.games} game${row.games === 1 ? '' : 's'}.`
        : 'No saved game with this time class yet.';
    }
  }

  // Personal records from the saved games: streaks, cleanest ACPL game, best
  // accuracy and the day with most wins. Empty states stay dashes.
  paintRecords(data) {
    const d = data || reportRecords([]);
    if (this.el.recSummary) {
      this.el.recSummary.textContent = d.games ? d.label : '–';
      this.el.recSummary.title = d.detail;
    }
    if (this.el.recStreak) this.el.recStreak.textContent = d.games ? String(d.winStreak) : '–';
    if (this.el.recUnbeaten) this.el.recUnbeaten.textContent = d.games ? String(d.unbeatenStreak) : '–';
    if (this.el.recBestAcpl) {
      this.el.recBestAcpl.textContent = d.bestAcpl ? `${d.bestAcpl.acpl} cp · ${d.bestAcpl.opening}` : '–';
      this.el.recBestAcpl.title = d.bestAcpl
        ? `Lowest mean centipawn loss in this filter: ${d.bestAcpl.acpl} cp, ${d.bestAcpl.result} as ${d.bestAcpl.opening}.`
        : 'No game with graded moves yet.';
    }
    if (this.el.recBestAcc) {
      this.el.recBestAcc.textContent = d.bestAccuracy ? `${d.bestAccuracy.accuracy}% · ${d.bestAccuracy.opening}` : '–';
      this.el.recBestAcc.title = d.bestAccuracy
        ? `Highest reviewed accuracy in this filter: ${d.bestAccuracy.accuracy}%, ${d.bestAccuracy.result} as ${d.bestAccuracy.opening}.`
        : 'No reviewed game yet.';
    }
    if (this.el.recBestDay) {
      this.el.recBestDay.textContent = d.bestDay ? `${d.bestDay.wins}W · ${d.bestDay.date.slice(5)}` : '–';
      this.el.recBestDay.title = d.bestDay
        ? `Most wins in one local day: ${d.bestDay.wins} in ${d.bestDay.games} game${d.bestDay.games === 1 ? '' : 's'} on ${d.bestDay.date}.`
        : 'No win saved yet.';
    }
    if (this.el.recUpset) {
      const u = d.upset;
      if (u) {
        const sign = u.diff > 0 ? '+' : '';
        this.el.recUpset.textContent = `${sign}${u.diff} · ${u.opp} vs ${u.mine}`;
        this.el.recUpset.title = `Biggest upset in this filter: beat ${u.opp} as ${u.opening} while rated ${u.mine} (${sign}${u.diff} rating).`;
      } else {
        this.el.recUpset.textContent = '–';
        this.el.recUpset.title = 'No rated win with both ratings saved yet.';
      }
    }
    if (this.el.recColor) {
      const c = d.byColor || {};
      const side = (s) => (s && s.games ? `${s.percent}%` : '–');
      const w = c.white || { games: 0, wins: 0, percent: null };
      const b = c.black || { games: 0, wins: 0, percent: null };
      this.el.recColor.textContent = d.games ? `W ${side(w)} · B ${side(b)}` : '–';
      this.el.recColor.title = d.games
        ? `Win rate by side in this filter. White ${w.wins}/${w.games} games, black ${b.wins}/${b.games} games.`
        : 'No game saved yet.';
    }
    if (this.el.recSide) {
      const s = d.bySide || {};
      const hi = s.stronger || { games: 0 };
      const lo = s.weaker || { games: 0 };
      const pct = (bucket) => (bucket.games ? `${bucket.score}%` : '–');
      this.el.recSide.textContent = hi.games || lo.games ? `vs hi ${pct(hi)} · lo ${pct(lo)}` : '–';
      this.el.recSide.title = hi.games || lo.games
        ? `Score by opponent rating in this filter. Higher-rated: ${hi.wins}W ${hi.draws}D ${hi.losses}L in ${hi.games} games; lower-rated: ${lo.wins}W ${lo.draws}D ${lo.losses}L in ${lo.games} games.`
        : 'No rated game with both ratings saved yet.';
    }
  }

  paintDoctor() {
    const box = this.el.doctorRows;
    if (!box) return;
    if (this.el.doctorBtn) this.el.doctorBtn.setAttribute('aria-expanded', 'true');
    const view = this.lastView || {};
    const archive = Array.isArray(view.reportHistory) ? view.reportHistory : null;
    const rows = doctorRows(Object.assign({}, view, {
      sessions: archive ? reportSessions(archive) : null,
      level: archive ? reportLevel(archive) : null,
      rivals: archive ? reportRivals(archive) : null,
      conversion: archive ? reportConversion(archive) : null
    }));
    const counts = doctorSummary(rows);
    if (this.el.doctorLine) {
      this.el.doctorLine.hidden = false;
      this.el.doctorLine.dataset.state = counts.state;
    }
    if (this.el.doctorSummary) this.el.doctorSummary.textContent = counts.text;
    box.textContent = '';
    for (const row of rows) {
      const line = document.createElement('div');
      line.className = 'row';
      const label = document.createElement('span');
      label.textContent = row.label;
      const value = document.createElement('b');
      value.className = row.state;
      value.textContent = row.value;
      line.append(label, value);
      box.appendChild(line);
    }
    box.hidden = false;
  }

  #wire() {
    const on = (el, type, fn) => el && el.addEventListener(type, fn);
    on(this.el.doctorBtn, 'click', () => this.paintDoctor());
    on(this.el.nextBtn, 'click', () => {
      const next = this.lastNext;
      if (!next || !this.el.statsOpening) return;
      this.el.statsOpening.value = next.opening;
      this.render(this.lastView);
      this.el.statsOpening.focus();
    });
    on(this.el.filterClear, 'click', () => {
      if (!this.el.statsOpening) return;
      this.el.statsOpening.value = 'all';
      this.render(this.lastView);
      this.el.statsOpening.focus();
    });
    on(this.el.mode, 'click', () => this.setMode(this.cfg.panelMode === 'advanced' ? 'simple' : 'advanced'));
    on(this.el.auto, 'click', () => this.handlers.resumeAuto());
    on(this.el.stop, 'click', () => this.handlers.stop());
    on(this.el.afk, 'click', () => this.handlers.toggleAfk());
    on(this.el.hide, 'click', () => this.handlers.hide());
    on(this.el.min, 'click', () => this.toggleCollapsed());
    on(this.el.checkNow, 'click', () => {
      if (this.handlers.checkUpdate) this.handlers.checkUpdate();
    });

    on(this.el.update, 'click', () => {
      if (this.handlers.openUpdate) this.handlers.openUpdate();
    });
    on(this.el.copyReport, 'click', () => {
      if (this.handlers.copyReport) this.handlers.copyReport();
    });
    on(this.el.copyDay, 'click', () => {
      if (this.handlers.copyDay) this.handlers.copyDay();
    });
    on(this.el.copyBackup, 'click', () => {
      if (this.handlers.copyBackup) this.handlers.copyBackup();
    });
    on(this.el.restoreBackup, 'click', () => {
      if (this.handlers.restoreBackup) this.handlers.restoreBackup();
    });
    on(this.el.copyStats, 'click', () => {
      if (this.handlers.copyStats) this.handlers.copyStats();
    });
    on(this.el.copyDrills, 'click', () => {
      if (this.handlers.copyDrills) this.handlers.copyDrills();
    });
    on(this.el.copyReviews, 'click', () => {
      if (this.handlers.copyReviews) this.handlers.copyReviews();
    });
    on(this.el.copyStatsJson, 'click', () => {
      if (this.handlers.copyStatsJson) this.handlers.copyStatsJson();
    });
    const refilter = () => this.render(this.lastView);
    on(this.el.statsColor, 'change', refilter);
    on(this.el.statsOpening, 'change', refilter);
    on(this.el.openingSort, 'click', () => {
      const score = this.el.openingSort.dataset.mode !== 'score';
      this.el.openingSort.dataset.mode = score ? 'score' : 'leaks';
      this.el.openingSort.setAttribute('aria-pressed', String(score));
      this.el.openingSort.textContent = score ? 'by leaks' : 'by score';
      this.render(this.lastView);
    });
    on(this.el.copyFen, 'click', () => {
      if (this.handlers.copyFen) this.handlers.copyFen();
    });
    on(this.el.copyPgn, 'click', () => {
      if (this.handlers.copyPgn) this.handlers.copyPgn();
    });
    on(this.el.copyAnnotated, 'click', () => {
      if (this.handlers.copyAnnotated) this.handlers.copyAnnotated();
    });
    on(this.el.exportPgn, 'click', () => {
      if (this.handlers.exportPgn) this.handlers.exportPgn();
    });
    on(this.el.copyArchive, 'click', () => {
      if (this.handlers.copyArchive) this.handlers.copyArchive();
    });
    on(this.el.head, 'dblclick', () => this.toggleCollapsed());

    this.#wireTabs();

    for (const btn of this.panel.querySelectorAll('[data-theme-btn]')) {
      on(btn, 'click', () => {
        this.cfg.theme = btn.dataset.themeBtn;
        this.setTheme(this.cfg.theme);
        this.handlers.settingsApplied(this.cfg);
      });
    }

    // One clear control next to the swatch rail: the rail picks an accent, this
    // button picks light or dark. Its label names the theme it switches to.
    on(this.el.themeToggle, 'click', () => {
      this.cfg.theme = this.cfg.theme === 'paper' ? 'carbon' : 'paper';
      this.setTheme(this.cfg.theme);
      this.handlers.settingsApplied(this.cfg);
    });

    // RGB cycle speed: normal (6 s) -> fast (3 s) -> slow (12 s). It only
    // changes how fast the RGB skin turns its hue; fixed themes do not move.
    on(this.el.rgbSpeed, 'click', () => {
      this.cfg.rgbSpeed = rgbSpeedNext(this.cfg.rgbSpeed);
      this.setRgbSpeed(this.cfg.rgbSpeed);
      this.handlers.settingsApplied(this.cfg);
    });

    for (const sw of this.panel.querySelectorAll('[data-toggle]')) {
      on(sw, 'click', () => {
        const key = sw.dataset.toggle;
        if (key === 'playHidden') {
          this.cfg.pauseWhenHidden = !this.cfg.pauseWhenHidden;
          sw.setAttribute('aria-checked', String(!this.cfg.pauseWhenHidden));
        } else {
          this.cfg[key] = !this.cfg[key];
          sw.setAttribute('aria-checked', String(Boolean(this.cfg[key])));
        }
        this.handlers.settingsApplied(this.cfg);
        if (key === 'afkKeepAlive') this.handlers.toggleAfk(this.cfg);
      });
    }

    const bindNumber = (el, key, affectsSearch) => {
      if (!el) return;
      el.value = String(this.cfg[key]);
      on(el, 'change', () => {
        this.cfg[key] = clampInt(el.value, Number(el.min), Number(el.max), this.cfg[key]);
        el.value = String(this.cfg[key]);
        // The two delay bounds are one range: moving one past the other must
        // move the other too, or the saved pair is invalid until the reload.
        if (this.cfg.maxThinkMs < this.cfg.minThinkMs) {
          if (key === 'minThinkMs') {
            this.cfg.maxThinkMs = this.cfg.minThinkMs;
            if (this.el.maxt) this.el.maxt.value = String(this.cfg.maxThinkMs);
          } else if (key === 'maxThinkMs') {
            this.cfg.minThinkMs = this.cfg.maxThinkMs;
            if (this.el.mint) this.el.mint.value = String(this.cfg.minThinkMs);
          }
        }
        if (affectsSearch) this.handlers.settingsChanged(this.cfg);
        else this.handlers.settingsApplied(this.cfg);
      });
    };
    // Only the four knobs that change the search restart it; the rest are
    // display or pacing and must not throw away the running analysis.
    for (const key of ['targetElo', 'maxDepth', 'moveTimeMs']) {
      bindNumber(this.el[{ targetElo: 'elo', maxDepth: 'depthInput', moveTimeMs: 'movetime' }[key]], key, true);
    }
    for (const [el, key] of [[this.el.mint, 'minThinkMs'], [this.el.maxt, 'maxThinkMs'], [this.el.slack, 'humanSlackCp'], [this.el.showLines, 'showLines'], [this.el.stopLosses, 'stopAfterLosses'], [this.el.sessionGames, 'sessionMaxGames']]) {
      bindNumber(el, key, false);
    }

    this.#drag();
    this.#resize();
  }

  #positionLimits() {
    // offsetWidth is 0 before layout; the CSS width is the honest fallback.
    const width = this.panel.offsetWidth || 360;
    return {
      maxLeft: Math.max(8, window.innerWidth - width - 8),
      maxTop: Math.max(8, window.innerHeight - 44),
    };
  }

  #placePanel(left, top, remember = true) {
    const { maxLeft, maxTop } = this.#positionLimits();
    const x = clamp(Math.round(left), 8, maxLeft);
    const y = clamp(Math.round(top), 8, maxTop);
    this.panel.style.right = 'auto';
    this.panel.style.left = `${x}px`;
    this.panel.style.top = `${y}px`;
    if (remember) {
      this.cfg.panelX = x;
      this.cfg.panelY = y;
    }
    return { left: x, top: y };
  }

  #savePosition() {
    this.handlers.settingsApplied(this.cfg);
  }

  #restorePosition() {
    if (!Number.isFinite(this.cfg.panelX) || !Number.isFinite(this.cfg.panelY)) return;
    this.#placePanel(this.cfg.panelX, this.cfg.panelY);
  }

  #resetPosition() {
    this.panel.style.left = '';
    this.panel.style.top = '';
    this.panel.style.right = '';
    this.cfg.panelX = null;
    this.cfg.panelY = null;
    this.#savePosition();
  }

  // The size shows while the corner is stretched and disappears on release:
  // it is a hint, not a permanent value that covers a card.
  #showSize(width, height, ms) {
    const hint = this.el.sizeHint;
    if (!hint) return;
    const label = panelSizeLabel(width, height);
    if (!label) return;
    hint.textContent = label;
    hint.hidden = false;
    hint.setAttribute('data-open', 'true');
    // The handle is already a separator; announcing the current size stops the
    // screen reader from saying only "Resize the panel" while dragging.
    const handle = this.el.resize;
    if (handle) {
      handle.setAttribute('aria-valuenow', String(Math.round(width)));
      handle.setAttribute('aria-valuetext', `${Math.round(width)} by ${Math.round(height)} pixels`);
    }
    if (this.sizeHintTimer) clearTimeout(this.sizeHintTimer);
    this.sizeHintTimer = ms ? setTimeout(() => this.#hideSize(), ms) : null;
  }

  #hideSize() {
    if (this.sizeHintTimer) clearTimeout(this.sizeHintTimer);
    this.sizeHintTimer = null;
    // The handle is cleared before the hint is read: if the hint were missing,
    // the old announced size would stay on the separator.
    const handle = this.el.resize;
    if (handle) {
      handle.removeAttribute('aria-valuenow');
      handle.removeAttribute('aria-valuetext');
    }
    const hint = this.el.sizeHint;
    if (!hint) return;
    hint.hidden = true;
    hint.setAttribute('data-open', 'false');
  }

  #applySize(width, height) {
    const size = panelSizeFor(width, height, window.innerWidth, window.innerHeight);
    if (size.width === null || size.height === null) return null;
    this.panel.style.width = `${size.width}px`;
    this.panel.style.height = `${size.height}px`;
    this.cfg.panelW = size.width;
    this.cfg.panelH = size.height;
    return size;
  }

  // The screen rules the paint but does not erase the chosen size: when the
  // window shrinks the panel fits, and when it grows back the saved size returns.
  #previewSize(width, height) {
    const size = panelSizeFor(width, height, window.innerWidth, window.innerHeight);
    if (size.width === null || size.height === null) return null;
    this.panel.style.width = `${size.width}px`;
    this.panel.style.height = `${size.height}px`;
    return size;
  }

  #restoreSize() {
    if (!Number.isFinite(this.cfg.panelW) || !Number.isFinite(this.cfg.panelH)) return;
    this.#previewSize(this.cfg.panelW, this.cfg.panelH);
  }

  #clearSize() {
    this.panel.style.width = '';
    this.panel.style.height = '';
    this.cfg.panelW = null;
    this.cfg.panelH = null;
  }

  // The corner drags with the pointer and double-click returns to the
  // automatic size. The size is saved with the rest of the settings, and the
  // screen edge rules: it is never larger than the window.
  #resize() {
    const handle = this.el.resize;
    if (!handle) return;
    let resizing = false;
    let moved = false;
    let sx = 0;
    let sy = 0;
    let ow = 0;
    let oh = 0;
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = this.panel.getBoundingClientRect();
      resizing = true;
      moved = false;
      sx = e.clientX;
      sy = e.clientY;
      ow = rect.width;
      oh = rect.height;
      handle.setPointerCapture?.(e.pointerId);
      this.#showSize(rect.width, rect.height);
    });
    window.addEventListener('pointermove', (e) => {
      if (!resizing) return;
      const size = panelSizeFor(ow + e.clientX - sx, oh + e.clientY - sy,
        window.innerWidth, window.innerHeight);
      this.panel.style.width = `${size.width}px`;
      this.panel.style.height = `${size.height}px`;
      this.#showSize(size.width, size.height);
      if (Math.abs(size.width - ow) > 1 || Math.abs(size.height - oh) > 1) moved = true;
    });
    window.addEventListener('pointercancel', () => {
      if (!resizing) return;
      resizing = false;
      this.#hideSize();
    });
    window.addEventListener('pointerup', () => {
      if (!resizing) return;
      resizing = false;
      this.#hideSize();
      if (!moved) return;
      const rect = this.panel.getBoundingClientRect();
      this.#applySize(rect.width, rect.height);
      if (Number.isFinite(this.cfg.panelX)) this.#placePanel(this.cfg.panelX, this.cfg.panelY);
      this.#savePosition();
    });
    handle.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.#clearSize();
      this.#hideSize();
      if (Number.isFinite(this.cfg.panelX)) this.#placePanel(this.cfg.panelX, this.cfg.panelY);
      this.#savePosition();
    });
    // The same corner from the keyboard: arrows 8 px, Shift 24, and Home to
    // the automatic size. Without focus on the handle the panel only resizes
    // with the pointer.
    handle.addEventListener('keydown', (e) => {
      const arrow = /^Arrow(Left|Right|Up|Down)$/.test(e.key);
      if (!arrow && e.key !== 'Home') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Home') {
        this.#clearSize();
        this.#hideSize();
        if (Number.isFinite(this.cfg.panelX)) this.#placePanel(this.cfg.panelX, this.cfg.panelY);
        this.#savePosition();
        return;
      }
      const rect = this.panel.getBoundingClientRect();
      const next = panelSizeKey(rect.width, rect.height, e.key, e.shiftKey,
        window.innerWidth, window.innerHeight);
      if (!next) return;
      this.#applySize(next.width, next.height);
      this.#showSize(next.width, next.height, 900);
      this.#savePosition();
    });
  }

  #drag() {
    let dragging = false;
    let moved = false;
    let sx = 0;
    let sy = 0;
    let ox = 0;
    let oy = 0;
    this.el.head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, a')) return;
      dragging = true;
      moved = false;
      const r = this.panel.getBoundingClientRect();
      sx = e.clientX;
      sy = e.clientY;
      ox = r.left;
      oy = r.top;
      this.panel.style.right = 'auto';
      this.panel.style.left = `${ox}px`;
      this.panel.style.top = `${oy}px`;
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const maxLeft = Math.max(8, window.innerWidth - this.panel.offsetWidth - 8);
      const maxTop = Math.max(8, window.innerHeight - 40);
      const left = clamp(ox + e.clientX - sx, 8, maxLeft);
      const top = clamp(oy + e.clientY - sy, 8, maxTop);
      this.panel.style.left = `${left}px`;
      this.panel.style.top = `${top}px`;
      if (Math.abs(left - ox) > 1 || Math.abs(top - oy) > 1) moved = true;
    });
    window.addEventListener('pointerup', () => {
      if (!dragging) return;
      dragging = false;
      if (!moved) return;
      const left = parseFloat(this.panel.style.left);
      const top = parseFloat(this.panel.style.top);
      if (!Number.isFinite(left) || !Number.isFinite(top)) return;
      this.#placePanel(left, top);
      this.#savePosition();
    });

    // The header is a keyboard control too: arrows move 8 px, Shift 24 and
    // Home returns the panel to its corner. The pointer and the keyboard share
    // placePanel/savePosition, so they cannot drift into two positions.
    const head = this.el.head;
    if (!head) return;
    head.tabIndex = 0;
    head.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight ArrowUp ArrowDown Home');
    head.setAttribute('aria-label', 'Panel header. Arrow keys move the panel, Shift moves 24 pixels, Home resets it.');
    head.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(e.key)) return;
      if (e.target !== head && e.target.closest && e.target.closest('button, a, input, select, textarea')) return;
      e.preventDefault();
      if (e.key === 'Home') {
        this.#resetPosition();
        return;
      }
      const step = e.shiftKey ? 24 : 8;
      const rect = this.panel.getBoundingClientRect();
      // Step from where the panel is visible, not from a stored corner the
      // current window may have clamped: a key must always move the panel.
      const baseLeft = rect.width > 0
        ? rect.left
        : (Number.isFinite(this.cfg.panelX) ? this.cfg.panelX : rect.left);
      const baseTop = rect.height > 0
        ? rect.top
        : (Number.isFinite(this.cfg.panelY) ? this.cfg.panelY : rect.top);
      let left = baseLeft;
      let top = baseTop;
      if (e.key === 'ArrowLeft') left -= step;
      else if (e.key === 'ArrowRight') left += step;
      else if (e.key === 'ArrowUp') top -= step;
      else top += step;
      this.#placePanel(left, top);
      this.#savePosition();
    });
  }

  // The rail is a real tablist, the same contract Nitro uses: one tab in the
  // tab order, arrows/Home/End move both the view and the focus, and the
  // active view is stored with the rest of the settings.
  #wireTabs() {
    const rail = this.el.rail;
    if (!rail) return;
    rail.setAttribute('role', 'tablist');
    rail.setAttribute('aria-label', 'Panel views');
    const tabs = [...rail.querySelectorAll('[data-tab-btn]')];
    for (const btn of tabs) {
      const name = btn.dataset.tabBtn;
      const view = this.panel.querySelector(`.v-${name}`);
      if (view) {
        view.id = `cw-view-${name}`;
        view.setAttribute('role', 'tabpanel');
        view.setAttribute('aria-label', name.charAt(0).toUpperCase() + name.slice(1));
      }
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-controls', `cw-view-${name}`);
      btn.setAttribute('aria-selected', 'false');
      btn.tabIndex = -1;
      btn.addEventListener('click', () => this.setTab(name));
    }
    rail.addEventListener('keydown', (event) => {
      const btn = event.target && event.target.closest ? event.target.closest('[data-tab-btn]') : null;
      if (!btn) return;
      const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      const buttons = [...rail.querySelectorAll('[data-tab-btn]')];
      const current = buttons.indexOf(btn);
      if (current < 0) return;
      let next = current;
      if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = buttons.length - 1;
      else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (current + 1) % buttons.length;
      else next = (current - 1 + buttons.length) % buttons.length;
      event.preventDefault();
      event.stopPropagation();
      this.setTab(buttons[next].dataset.tabBtn);
      buttons[next].focus();
    });
  }

  setTheme(theme) {
    const name = THEME_NAMES[theme] ? theme : 'carbon';
    this.panel.dataset.theme = name;
    if (this.el.themeName) this.el.themeName.textContent = THEME_NAMES[name];
    for (const btn of this.panel.querySelectorAll('[data-theme-btn]')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.themeBtn === name));
    }
    this.#paintThemeToggle();
  }

  setRgbSpeed(value) {
    const name = RGB_SPEEDS.includes(value) ? value : 'normal';
    this.panel.dataset.rgbSpeed = name;
    this.panel.style.setProperty('--nt-hue-period', rgbPeriod(name));
    const button = this.el.rgbSpeed;
    if (!button) return;
    button.textContent = `rgb: ${name}`;
    button.setAttribute('aria-pressed', String(name !== 'normal'));
    button.title = `RGB skin cycle speed: ${name} (${rgbPeriod(name)} per turn). Click for the next speed.`;
  }

  #paintThemeToggle() {
    const button = this.el.themeToggle;
    if (!button) return;
    const light = this.panel.dataset.theme === 'paper';
    button.textContent = light ? 'dark theme' : 'light theme';
    button.setAttribute('aria-pressed', String(light));
    button.title = light ? 'Switch to the dark theme' : 'Switch to the light theme';
  }

  #paintVerdict(top, offline, view) {
    const raw = top && top.evalText ? String(top.evalText) : '';
    const read = evalRead(raw);
    let state = read.state;
    let side = read.side;
    let phrase = read.phrase;
    let score = read.score || '–';
    if (!raw) {
      score = '–';
      if (offline) {
        state = 'error';
        side = 'Offline';
        phrase = 'the engine is not ready';
      } else if (Number(view.ply) > 0) {
        state = 'loading';
        side = 'Reading';
        phrase = 'waiting for the engine score';
      } else {
        state = 'idle';
        side = 'Waiting';
        phrase = 'open a game to read the position';
      }
    }
    this.el.verdict.dataset.state = state;
    this.el.verdictSide.textContent = side;
    this.el.verdictText.textContent = phrase;
    this.el.verdictCp.textContent = score;
    this.el.verdictFill.style.width = `${read.state === 'ready' ? read.share : 50}%`;
    this.el.verdict.setAttribute('aria-label',
      `Position verdict: ${side}${phrase ? `, ${phrase}` : ''}${score !== '–' ? `, ${score}` : ''}.`);
    this.#paintEvalGraph(read, view);
  }

  // The graph keeps one point per scored position, oldest first, and the last
  // point is the live score. A new game (ply 0) starts a new line.
  #paintEvalGraph(read, view) {
    const box = this.el.evalGraph;
    if (!box) return;
    const ready = read.state === 'ready';
    if (!ready) {
      box.dataset.state = 'idle';
      this.el.egNow.textContent = '–';
      box.setAttribute('aria-label', 'Winning chances over the game: waiting for a board');
      return;
    }
    if (Number(view && view.ply) === 0) this.evalHistory = [];
    if (!Array.isArray(this.evalHistory)) this.evalHistory = [];
    const share = Math.max(0, Math.min(100, Number(read.share) || 50));
    const last = this.evalHistory[this.evalHistory.length - 1];
    if (last === undefined || Math.abs(last - share) > 0.4) this.evalHistory.push(share);
    if (this.evalHistory.length > 80) this.evalHistory.shift();
    const hist = this.evalHistory;
    const n = hist.length;
    const x = (i) => (n === 1 ? 200 : (i / (n - 1)) * 200);
    const y = (v) => 44 - (v / 100) * 44;
    const points = hist.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    this.el.egLine.setAttribute('points', points);
    this.el.egArea.setAttribute('d', `M0,44 L${points.split(' ').join(' L')} L200,44 Z`);
    this.el.egDot.style.transform = `translate(${x(n - 1).toFixed(1)}px, ${y(hist[n - 1]).toFixed(1)}px)`;
    this.el.egNow.textContent = `${Math.round(share)}%`;
    box.dataset.state = 'ready';
    box.setAttribute('aria-label',
      `Winning chances over the game: ${Math.round(share)}% for the better side, ${n} scored position${n === 1 ? '' : 's'}.`);
  }

  // One plain line under the verdict: what the best arrow does, in words.
  // Empty analysis falls back to the same idle copy the verdict uses.
  #paintExplain(v, top, offline) {
    const box = this.el.explain;
    if (!box) return;
    let text = top && typeof v.explain === 'string' ? v.explain : '';
    if (!text) {
      if (offline) text = 'the engine is not ready';
      else if (top) text = 'waiting for a move in words';
      else if (Number(v.ply) > 0) text = 'waiting for the engine score';
      else text = 'open a game to read the move';
    }
    if (box.textContent !== text) box.textContent = text;
    const dup = Boolean(this.el.verdictText && this.el.verdictText.textContent === text);
    if (box.dataset.dup !== String(dup)) box.dataset.dup = String(dup);
  }

  // One line above the move list: how many moves fell in each quality band and
  // which single move cost the most. A move with no price is not a clean move,
  // so it stays out of every band; an all-clean game still names its worst.
  #paintMoveSummary(entries) {
    const box = this.el.moveLogSummary;
    if (!box) return;
    const summary = moveLogSummary(entries);
    if (!summary.scored) {
      box.textContent = 'no graded move yet';
      box.dataset.state = 'empty';
      box.setAttribute('aria-label', 'Game quality: no graded move yet');
      return;
    }
    const bands = ['clean', 'good', 'inaccuracy', 'mistake', 'blunder']
      .filter((key) => summary[key] > 0)
      .map((key) => `${summary[key]} ${key}`);
    const worst = summary.worst
      ? `worst ${moveNumberLabel(summary.worst.ply, summary.worst.side)} ${summary.worst.san || '–'} · ${summary.worst.loss} cp`
      : '';
    box.textContent = [...bands, worst].filter(Boolean).join(' · ');
    box.dataset.state = 'rated';
    box.setAttribute('aria-label', summary.worst
      ? `Game quality: ${bands.join(', ')}. Worst move ${moveNumberLabel(summary.worst.ply, summary.worst.side)} ${summary.worst.san || 'unrated'} lost ${summary.worst.loss} centipawns.`
      : `Game quality: ${bands.join(', ')}.`);
  }

  // Accuracy for both sides from the lichess win% curve. Null is a missing
  // sample, not zero: a game with no measured pair shows a dash.
  #paintAccuracy(acc) {
    const a = acc && typeof acc === 'object' ? acc : {};
    const fmt = (value) => (typeof value === 'number' && Number.isFinite(value) ? `${value.toFixed(1)}%` : '–');
    if (this.el.accYou) this.el.accYou.textContent = fmt(a.you);
    if (this.el.accOpp) this.el.accOpp.textContent = fmt(a.opp);
    if (this.el.moveAcc) {
      const label = typeof a.you === 'number' || typeof a.opp === 'number'
        ? `Accuracy this game. You ${fmt(a.you)}. Rival ${fmt(a.opp)}.`
        : 'Accuracy this game: waiting for measured moves';
      this.el.moveAcc.setAttribute('aria-label', label);
    }
  }

  // The Moves card keeps every move of this game that landed: newest first,
  // its SAN and the quality the centipawns earned. A decided position is never
  // priced, so those rows say "unrated" instead of a clean they did not earn.
  #paintMoveLog(log) {
    const box = this.el.moveLog;
    if (!box) return;
    const entries = Array.isArray(log) ? log : [];
    const key = entries.map((e) => `${e.ply}|${e.side}|${e.san}|${e.loss}|${e.opening || ''}`).join(';');
    if (this.moveLogKey === key) return;
    this.moveLogKey = key;
    const count = this.el.moveLogCount;
    if (count) count.textContent = entries.length ? `${entries.length} this game` : 'graded live';
    this.#paintMoveSummary(entries);
    box.textContent = '';
    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'no move played yet';
      box.appendChild(empty);
      box.setAttribute('aria-label', 'Your graded moves in this game: none yet');
      return;
    }
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const e = entries[i] || {};
      const row = document.createElement('div');
      row.className = 'mlrow';
      row.setAttribute('role', 'listitem');
      const num = document.createElement('b');
      num.textContent = moveNumberLabel(e.ply, e.side);
      const san = document.createElement('span');
      san.className = 'msan';
      san.textContent = String(e.san || '–');
      // Opening name after this move, while the game is still in the book.
      const op = document.createElement('span');
      op.className = 'mop';
      op.textContent = typeof e.opening === 'string' ? e.opening : '';
      const q = moveQuality(e.loss);
      const chip = document.createElement('span');
      chip.className = `mq${q ? ` ${q.tone}` : ''}`;
      chip.textContent = q ? q.label : 'unrated';
      const cp = document.createElement('span');
      cp.className = 'mcp';
      const scored = e.loss !== null && e.loss !== undefined && Number.isFinite(Number(e.loss));
      cp.textContent = scored ? `${Math.round(Number(e.loss))} cp` : '–';
      row.append(num, san, op, chip, cp);
      if (op.textContent) row.title = `${moveNumberLabel(e.ply, e.side)} ${e.san || ''} · ${op.textContent}`;
      box.appendChild(row);
    }
    box.setAttribute('aria-label', `Your graded moves in this game, newest first: ${entries.length}`);
  }

  // The post-game review card: the last finished game at a glance and a flat
  // error strip over the last reviewed games. All text is lowercase labels and
  // mono numbers, like the rest of the panel; no gradients and no animation.
  // Who is winning, move by move: an SVG area chart in White's centipawns.
  // During a game it draws the live graded log (plus the engine read of the
  // position on the board); after the game it draws the curve stored with the
  // review, so it survives a reload. Errors are dotted and the tip is marked.
  #paintEvalChart(rep) {
    const box = this.el.evalChart;
    if (!box) return;
    const NS = 'http://www.w3.org/2000/svg';
    const view = this.lastView || {};
    const liveLog = Array.isArray(view.moveLog)
      ? view.moveLog.filter((e) => e && Number.isFinite(e.beforeCp) && Number.isFinite(e.afterCp))
      : [];
    const stored = rep && rep.review && Array.isArray(rep.review.curve) ? rep.review.curve : [];
    const live = liveLog.length > 0;
    const curve = live ? evalCurvePoints(liveLog, { liveCp: view.liveEval }) : evalCurvePoints(stored);
    const points = curve.points;
    if (points.length < 2) {
      if (this.evalKey !== 'empty') {
        this.evalKey = 'empty';
        const empty = document.createElement('div');
        empty.className = 'review-empty';
        empty.textContent = 'eval graph: no graded moves yet';
        box.replaceChildren(empty);
      }
      box.setAttribute('aria-label', 'Evaluation graph: no graded moves yet');
      return;
    }
    const key = (live ? 'L' : 'S') + points.map((p) => `${p.ply}:${p.cp}${p.live ? '!' : ''}`).join('|')
      + '#' + curve.marks.map((m) => `${m.ply}:${m.label}`).join(',');
    if (this.evalKey === key) return;
    this.evalKey = key;
    const maxPly = Math.max(1, points[points.length - 1].ply);
    const X = (ply) => (Math.max(0, ply) / maxPly) * 100;
    const Y = (cp) => 22 - (cp / 1000) * 19;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 44');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    const add = (name, attrs) => {
      const node = document.createElementNS(NS, name);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      svg.appendChild(node);
      return node;
    };
    const whitePts = points.map((p) => `${X(p.ply).toFixed(2)},${Y(Math.max(0, p.cp)).toFixed(2)}`).join(' ');
    const blackPts = points.map((p) => `${X(p.ply).toFixed(2)},${Y(Math.min(0, p.cp)).toFixed(2)}`).join(' ');
    add('polygon', { class: 'ec-white', points: `0,22 ${whitePts} 100,22` });
    add('polygon', { class: 'ec-black', points: `0,22 ${blackPts} 100,22` });
    add('line', { class: 'ec-mid', x1: 0, x2: 100, y1: 22, y2: 22 });
    add('polyline', { class: 'ec-line', points: points.map((p) => `${X(p.ply).toFixed(2)},${Y(p.cp).toFixed(2)}`).join(' ') });
    for (const m of curve.marks) {
      const dot = add('circle', {
        class: m.label === 'inaccuracy' ? 'ec-mark warn' : 'ec-mark',
        cx: X(m.ply).toFixed(2),
        cy: Y(m.cp).toFixed(2),
        r: 1.5
      });
      const title = document.createElementNS(NS, 'title');
      title.textContent = `ply ${m.ply}${m.san ? ` ${m.san}` : ''} · ${m.label}`;
      dot.appendChild(title);
    }
    const tip = points[points.length - 1];
    add('circle', { class: 'ec-live', cx: X(tip.ply).toFixed(2), cy: Y(tip.cp).toFixed(2), r: 1.9 });
    box.replaceChildren(svg);
    const lead = Math.abs(tip.cp) / 100;
    const side = tip.cp >= 0 ? 'white' : 'black';
    box.setAttribute('aria-label', `Evaluation graph: ${side} ahead by ${lead.toFixed(1)} after ${tip.ply} ${tip.ply === 1 ? 'ply' : 'plies'}${live ? ', live' : ''}`);
    box.title = `${live ? 'Live evaluation' : 'Evaluation'} from White's side: ${tip.cp >= 0 ? '+' : '-'}${lead.toFixed(1)} after ${tip.ply} ${tip.ply === 1 ? 'ply' : 'plies'}. Above the line White is winning, below it Black. Dots mark your inaccuracies, mistakes and blunders.`;
  }

  #paintReview(rep, history) {
    const review = rep && rep.review && typeof rep.review === 'object' ? rep.review : null;
    this.#paintEvalChart(rep);
    const rows = Array.isArray(history) ? history : [];
    this.el.reviewGame.textContent = rep && rep.result
      ? `${rep.result}${rep.at ? ` · ${eventLabel(rep.at, Date.now())}` : ''}`
      : 'none yet';
    // Peak lead is a report field, not a review field: it is shown with or
    // without a graded move list, because the engine read the position either way.
    const peak = rep && Number.isFinite(rep.peakCp) ? rep.peakCp : null;
    this.el.reviewPeak.textContent = peak === null ? '–' : leadText(peak);
    this.el.reviewPeak.title = peak === null
      ? 'No engine read on your turns in the last finished game.'
      : `Best position in the last finished game from your side: ${leadText(peak)}. A lead of +3.0 or more counts as a winning lead in Stats.`;
    const tip = rep && rep.result ? reportOpeningSuggestion(rep, rows) : null;
    if (tip) {
      this.el.reviewTip.textContent = tip.advice;
      this.el.reviewTip.title = `Opening pattern from your saved games (${tip.opening}).`;
      this.el.reviewTip.hidden = false;
    } else {
      this.el.reviewTip.textContent = '';
      this.el.reviewTip.title = '';
      this.el.reviewTip.hidden = true;
    }
    if (!review) {
      this.el.reviewErrors.textContent = '–';
      this.el.reviewErrors.className = '';
      this.el.reviewErrors.title = 'No graded moves in the last finished game.';
      this.el.reviewAccuracy.textContent = '–';
      this.el.reviewAccuracy.title = 'No measured move in the last finished game.';
      this.el.reviewAccuracyOpp.textContent = '–';
      this.el.reviewAccuracyOpp.title = 'No measured rival move in the last finished game.';
      this.el.reviewOpening.textContent = '–';
      this.el.reviewOpening.title = 'No opening line stored for the last finished game.';
      this.el.reviewPattern.textContent = '–';
      this.el.reviewPattern.className = '';
      this.el.reviewPattern.title = 'Finish a game with graded moves to see its costliest pattern.';
      this.el.reviewWorst.textContent = '–';
      this.el.reviewWorst.title = '';
      this.el.reviewTimeTrouble.textContent = '–';
      this.el.reviewTimeTrouble.className = '';
      this.el.reviewTimeTrouble.title = 'Finish a game with graded moves to see time trouble.';
    } else {
      const inaccuracy = Number.isFinite(review.inaccuracy) ? review.inaccuracy : 0;
      const mistake = Number.isFinite(review.mistake) ? review.mistake : 0;
      const blunder = Number.isFinite(review.blunder) ? review.blunder : 0;
      const errors = Number.isFinite(review.errors) ? review.errors : inaccuracy + mistake + blunder;
      this.el.reviewErrors.textContent = `${errors} · ${inaccuracy}/${mistake}/${blunder}`;
      this.el.reviewErrors.className = errors ? (blunder ? 'bad' : 'warn') : 'good';
      this.el.reviewErrors.title = `${inaccuracy} inaccurac${inaccuracy === 1 ? 'y' : 'ies'}, ${mistake} mistake${mistake === 1 ? '' : 's'}, ${blunder} blunder${blunder === 1 ? '' : 's'}`;
      this.el.reviewAccuracy.textContent = Number.isFinite(review.accuracy) ? `${review.accuracy}%` : '–';
      this.el.reviewAccuracy.title = 'Mean per-move accuracy over the graded moves of the last finished game.';
      this.el.reviewAccuracyOpp.textContent = Number.isFinite(review.accuracyOpp) ? `${review.accuracyOpp}%` : '–';
      this.el.reviewAccuracyOpp.title = 'Mean per-move accuracy of the rival in the last finished game, from the same win-percent curve.';
      const openingLine = typeof review.opening === 'string' ? review.opening : '';
      this.el.reviewOpening.textContent = openingLine || '–';
      this.el.reviewOpening.title = openingLine && openingLine !== '–' && openingLine !== 'unknown'
        ? `Opening line of the last finished game: ${openingLine}${/ · book$/.test(openingLine) ? ' (still inside the bundled book)' : ''}.`
        : 'No opening line stored for the last finished game.';
      const pat = review.pattern;
      this.el.reviewPattern.textContent = pat && pat.label ? `${pat.label} · ${pat.lost} cp` : 'no costly pattern';
      this.el.reviewPattern.className = pat ? 'warn' : 'good';
      this.el.reviewPattern.title = pat
        ? `${pat.label}: ${pat.errors} error${pat.errors === 1 ? '' : 's'} over ${pat.moves} graded move${pat.moves === 1 ? '' : 's'}, ${pat.lost} centipawns lost.`
        : 'No inaccuracy, mistake or blunder was graded in the last game.';
      const w = review.worst;
      if (w && w.label) {
        this.el.reviewWorst.textContent = `${moveNumberLabel(w.ply, w.side)} ${w.san || '–'} · ${w.loss} cp`;
        this.el.reviewWorst.title = `Worst move: ${w.label}, ${w.loss} centipawns lost.`;
      } else {
        this.el.reviewWorst.textContent = '–';
        this.el.reviewWorst.title = '';
      }
      const tp = review.timePressure && typeof review.timePressure === 'object' ? review.timePressure : null;
      const low = tp && tp.under30 && typeof tp.under30 === 'object' ? tp.under30 : null;
      if (!tp || !low || !Number.isFinite(tp.timed) || tp.timed === 0) {
        this.el.reviewTimeTrouble.textContent = tp ? 'no timed moves' : 'no clock';
        this.el.reviewTimeTrouble.className = '';
        this.el.reviewTimeTrouble.title = tp
          ? 'The last game had graded moves but no clock samples.'
          : 'No clock samples were stored with the last game.';
      } else if (!low.moves) {
        this.el.reviewTimeTrouble.textContent = 'none under 30 s';
        this.el.reviewTimeTrouble.className = 'good';
        this.el.reviewTimeTrouble.title = `No graded move under 30 seconds (${tp.timed} timed move${tp.timed === 1 ? '' : 's'}).`;
      } else {
        const lowAcc = Number.isFinite(low.accuracy) ? `${low.accuracy}%` : '–';
        this.el.reviewTimeTrouble.textContent = `${lowAcc} under 30 s · ${low.errors} err`;
        this.el.reviewTimeTrouble.className = low.errors ? (low.blunders ? 'bad' : 'warn') : 'good';
        this.el.reviewTimeTrouble.title = `${low.moves} graded move${low.moves === 1 ? '' : 's'} under 30 seconds in the last game, ${low.errors} error${low.errors === 1 ? '' : 's'}, ${low.blunders} blunder${low.blunders === 1 ? '' : 's'} (${low.lost} centipawns lost).`;
      }
    }
    // Marked errors of the last reviewed game: move number, played move, what
    // it lost and the better move the chooser knew. Rows come from the stored
    // review, so they survive a reload; an older review without the list says
    // so instead of claiming a clean game.
    const flagsBox = this.el.reviewFlags;
    if (flagsBox) {
      const flags = review && Array.isArray(review.flagged) ? review.flagged : [];
      const flagKey = flags.map((f) => `${f.ply}:${f.loss}:${f.san}:${f.best}`).join('|') || (review ? 'none' : 'noreview');
      if (this.reviewFlagsKey !== flagKey) {
        this.reviewFlagsKey = flagKey;
        if (!review) {
          flagsBox.replaceChildren();
          flagsBox.setAttribute('aria-label', 'No reviewed game yet');
        } else if (!flags.length) {
          const empty = document.createElement('div');
          empty.className = 'review-empty';
          empty.textContent = review.flagged === null || review.flagged === undefined
            ? 'no marked errors stored for this game'
            : 'no marked errors in this game';
          flagsBox.replaceChildren(empty);
          flagsBox.setAttribute('aria-label', 'No marked errors');
        } else {
          const list = [];
          for (const f of flags.slice(0, 8)) {
            const row = document.createElement('div');
            row.className = 'rfrow';
            row.setAttribute('role', 'listitem');
            row.dataset.label = String(f.label || '');
            const num = document.createElement('span');
            num.className = 'rfn';
            num.textContent = moveNumberLabel(f.ply, f.side);
            const san = document.createElement('b');
            san.className = 'rfs';
            san.textContent = String(f.san || '–');
            const tag = document.createElement('span');
            tag.className = `mq ${f.label === 'inaccuracy' ? 'warn' : 'bad'}`;
            tag.textContent = String(f.label || 'error');
            const cp = document.createElement('span');
            cp.className = 'rfc';
            cp.textContent = `-${Math.round(Number(f.loss) || 0)} cp`;
            const best = document.createElement('span');
            best.className = 'rfb';
            best.textContent = f.best ? `best ${f.best}` : '';
            row.title = `${moveNumberLabel(f.ply, f.side)} ${f.san || ''} ${f.label}, ${f.loss} centipawns lost${f.best ? `; best move ${f.best}` : ''}.`;
            row.append(num, san, tag, cp, best);
            list.push(row);
          }
          flagsBox.replaceChildren(...list);
          flagsBox.setAttribute('aria-label', `Marked errors in the last reviewed game: ${flags.length}`);
        }
      }
    }
    const recent = reportRecentReviews(rows, 8);
    const key = recent.map((item) => `${item.at || 0}:${item.errors}`).join('|');
    if (this.reviewKey === key) return;
    this.reviewKey = key;
    const box = this.el.reviewHistory;
    if (!recent.length) {
      const empty = document.createElement('div');
      empty.className = 'review-empty';
      empty.textContent = 'no reviewed games yet';
      box.replaceChildren(empty);
      box.setAttribute('aria-label', 'No reviewed games yet');
      return;
    }
    const max = Math.max(...recent.map((item) => Math.max(1, item.errors)), 1);
    const bars = [];
    for (const item of recent) {
      const bar = document.createElement('i');
      bar.className = `review-bar${item.errors >= 3 ? ' bad' : item.errors === 0 ? ' clean' : ''}`;
      bar.style.height = `${item.errors > 0 ? Math.max(4, Math.round((item.errors / max) * 22)) : 2}px`;
      bar.title = `${item.result} · ${item.errors} error${item.errors === 1 ? '' : 's'}${item.at ? ` · ${eventLabel(item.at, Date.now())}` : ''}`;
      bars.push(bar);
    }
    box.replaceChildren(...bars);
    box.setAttribute('aria-label', `Errors in the last ${recent.length} reviewed game${recent.length === 1 ? '' : 's'}, oldest to newest: ${recent.map((item) => item.errors).join(', ')}`);
  }

  setTab(tab, persist = true) {
    const name = ['live', 'tune', 'info', 'stats'].includes(tab) ? tab : 'live';
    const index = { live: 0, tune: 1, info: 2, stats: 3 }[name];
    this.panel.dataset.tab = name;
    this.el.rail.dataset.index = String(index);
    this.cfg.panelTab = name;
    for (const btn of this.panel.querySelectorAll('[data-tab-btn]')) {
      const selected = btn.dataset.tabBtn === name;
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
    }
    if (persist) this.handlers.settingsApplied(this.cfg);
  }

  // Simple is the default: the eval, the best move, the lines and the on/off
  // chips. Advanced opens the other tabs and every card. The choice is saved
  // with the rest of the settings, and a simple view never sits on a hidden tab.
  setMode(mode, persist = true) {
    const name = mode === 'advanced' ? 'advanced' : 'simple';
    this.cfg.panelMode = name;
    this.panel.dataset.mode = name;
    if (this.el.mode) {
      this.el.mode.setAttribute('aria-pressed', String(name === 'advanced'));
      this.el.mode.title = name === 'advanced'
        ? 'Advanced shows every control and stat. Click for the simple view.'
        : 'Simple shows the eval, best move, lines and on/off. Click for every control and stat.';
    }
    if (this.el.modeTxt) this.el.modeTxt.textContent = name === 'advanced' ? 'ADVANCED' : 'SIMPLE';
    if (name === 'simple' && this.panel.dataset.tab && this.panel.dataset.tab !== 'live') {
      this.setTab('live', false);
    }
    if (persist) {
      this.panel.classList.remove('mode-swap');
      void this.panel.offsetWidth;
      this.panel.classList.add('mode-swap');
      this.handlers.settingsApplied(this.cfg);
    }
  }

  toggleCollapsed() {
    const next = this.panel.dataset.collapsed !== 'true';
    this.panel.dataset.collapsed = String(next);
    this.cfg.panelCollapsed = next;
    this.handlers.settingsApplied(this.cfg);
  }

  toggleHidden() {
    this.hidden = !this.hidden;
    this.panel.style.display = this.hidden ? 'none' : '';
    return this.hidden;
  }

  render(view = {}) {
    const v = view;
    const warn = String(v.warn || '');
    const engineOffline = /^engine offline/i.test(warn);
    const retry = /retrying in (\d+)s/i.exec(warn);
    const top = v.analysis && v.analysis.lines && v.analysis.lines[0];
    const state = v.warn ? 'warn' : v.status === 'thinking' ? 'paused' : v.autoPlay ? 'running' : 'paused';
    this.panel.dataset.state = state;
    if (this.el.statePill) {
      const pill = engineOffline ? 'warn' : state;
      const label = engineOffline ? 'offline' : v.status === 'thinking' ? 'thinking' : v.autoPlay ? 'playing' : 'paused';
      this.el.statePill.dataset.state = pill;
      this.el.stateText.textContent = label;
      this.el.statePill.title = `Panel state: ${label}`;
    }

    if (v.engine) {
      this.el.engine.textContent = v.engine;
      if (this.el.engineInfo) this.el.engineInfo.textContent = v.engine;
    }
    this.el.engineTag.textContent = engineOffline ? 'offline' : v.status === 'thinking' ? 'thinking' : (v.engine || 'ready');

    if (top) {
      const cp = typeof top.whiteCp === 'number' ? top.whiteCp : 0;
      this.el.eval.textContent = top.evalText || '–';
      this.el.eval.className = cp > 20 ? 'good' : cp < -20 ? 'bad' : '';
      this.el.best.textContent = v.analysis.bestSan || top.bestSan || '–';
      this.el.depth.textContent = `d${top.depth}`;
      const box = this.el.lines;
      box.textContent = '';
      const take = Math.min(this.cfg.showLines, v.analysis.lines.length);
      for (let i = 0; i < take; i++) {
        const line = v.analysis.lines[i];
        const row = document.createElement('div');
        row.className = 'line';
        const b = document.createElement('b');
        b.textContent = line.evalText;
        const s = document.createElement('span');
        s.textContent = line.sanLine || (line.pv || []).join(' ');
        row.append(b, s);
        box.appendChild(row);
      }
    } else {
      this.el.eval.textContent = '–';
      this.el.eval.className = '';
      this.el.best.textContent = '–';
      this.el.depth.textContent = '–';
      this.el.lines.textContent = '';
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = engineOffline
        ? `waiting for the engine${retry ? ` · retry ${retry[1]}s` : ''}`
        : v.status === 'thinking' ? 'thinking…' : 'waiting for a board…';
      this.el.lines.appendChild(empty);
    }
    const evalNow = this.el.eval.textContent;
    if (this.lastEvalShown !== undefined && this.lastEvalShown !== evalNow && evalNow !== '–') {
      this.el.eval.classList.remove('bump');
      void this.el.eval.offsetWidth;
      this.el.eval.classList.add('bump');
    }
    this.lastEvalShown = evalNow;

    this.#paintVerdict(top, engineOffline, v);
    this.#paintExplain(v, top, engineOffline);
    this.#paintAccuracy(v.accuracy);
    if (this.el.openingBook) this.el.openingBook.textContent = v.openingBook || '–';
    this.#paintMoveLog(v.moveLog);
    if (this.el.pgnAuto) {
      const auto = String(v.pgnAuto || '');
      this.el.pgnAuto.textContent = auto || 'PGN auto-save on · saved in browser';
      this.el.pgnAuto.dataset.state = /^auto-saved /.test(auto) ? 'saved' : 'idle';
      this.el.pgnAuto.title = auto;
    }
    if (this.el.fullAuto) {
      const full = v.fullAuto && typeof v.fullAuto === 'object' ? v.fullAuto : {};
      this.el.fullAuto.textContent = String(full.text || 'full auto · waiting for a board');
      this.el.fullAuto.dataset.state = String(full.state || 'paused');
      this.el.fullAuto.title = String(full.text || '');
    }

    this.el.turn.textContent = v.turn ? (v.turn === 'w' ? 'White to move' : 'Black to move') : '–';
    // One line for the question a player asks between moves: whose move is
    // it, and how far into the game. Passive tabs and an unreadable turn are
    // named instead of showing a move that is not there.
    const ply = Math.max(0, Number(v.ply) || 0);
    let moveState = 'no board';
    let moveTone = 'idle';
    if (v.passiveTab) {
      moveState = 'passive tab';
      moveTone = 'warn';
    } else if (v.turn) {
      if (v.turnCertain === false) {
        moveState = 'turn unreadable';
        moveTone = 'warn';
      } else if (v.myTurn) {
        moveState = 'your move';
        moveTone = 'you';
      } else {
        moveState = 'their move';
      }
    }
    this.el.moveState.textContent = moveState;
    this.el.moveStatus.dataset.tone = moveTone;
    const clockLeft = Number.isFinite(v.clock) ? `${Math.round(v.clock)}s left` : '';
    this.el.moveDetail.textContent = v.turn
      ? `move ${Math.floor(ply / 2) + 1}${clockLeft ? ` · ${clockLeft}` : ''}`
      : 'open a game';
    const band = Number(v.band) || 0;
    // `v.acpl > 0` hid a measured zero: a game whose moves all matched the
    // engine is 0 cp/move, not a missing sample. The count tells them apart.
    const measuredAcpl = Number.isFinite(v.acpl)
      && ((Number(v.acplSamples) || 0) > 0 || v.acpl > 0);
    const acpl = measuredAcpl ? Math.round(v.acpl) : null;
    const boost = Number(v.slackBoost) || 0;
    this.el.acpl2.textContent = acpl === null ? '–' : `${acpl} cp`;
    this.el.bandCap.textContent = band ? `${band} cp` : '–';
    this.el.bandFill.style.setProperty('--band', String(band && acpl !== null ? clamp(acpl / band, 0, 1) : 0));
    this.el.account.textContent = v.account || 'anonymous';
    this.el.pace.textContent = v.pace ? `${Math.round(v.pace / 1000)}s · ${v.paceSource}` : '–';
    this.el.pace.title = v.paceAge ? `pace read ${v.paceAge}` : '';
    this.el.tempoRow.textContent = v.tempo ? `${Math.round(v.tempo / 1000)}s` : '–';
    // The board exposes its move list as UCI, so the panel can name the
    // move that produced the position without guessing from the FEN.
    const lastMove = typeof v.lastMove === 'string' ? v.lastMove : '';
    this.el.lastMove.textContent = lastMove.length >= 4
      ? `${lastMove.slice(0, 2)}-${lastMove.slice(2, 4)}${lastMove[4] ? `=${lastMove[4].toUpperCase()}` : ''}`
      : '–';
    const last = v.lastLoss;
    const quality = moveQuality(last);
    if (quality) {
      const cp = Math.round(Number(last));
      this.el.lastQuality.textContent = `${quality.label} · ${cp} cp`;
      this.el.lastQuality.className = quality.tone;
      this.el.lastQuality.setAttribute('aria-label',
        `Your last move: ${quality.label}, ${cp} centipawns lost`);
    } else {
      this.el.lastQuality.textContent = '–';
      this.el.lastQuality.className = '';
      this.el.lastQuality.removeAttribute('aria-label');
    }
    // Session state is one-based (the current game), while this row counts
    // games already played. The first game must read zero, not one.
    this.el.games.textContent = String(Math.max(0, (Number(v.games) || 0) - 1));
    this.el.rest.textContent = Number(v.sessionMaxMs) > 0
      ? (Number(v.restMs) > 0 ? clockText(v.restMs) : 'limit reached')
      : 'no limit';
    this.el.sessionLen.textContent = clockText(v.sessionMs);
    const tally = v.results || {};
    const played = (tally.win || 0) + (tally.loss || 0) + (tally.draw || 0);
    // Only after a game has ended: "0-0-0" next to the clock is noise. The
    // win share is the one number a night's score is really asking for.
    const winPct = played > 0 ? Math.round(((tally.win || 0) * 100) / played) : 0;
    const avg = played > 0 ? avgGameText(v.sessionMs, played) : '';
    this.el.sessionScore.textContent = played > 0
      ? `${tally.win || 0}-${tally.loss || 0}-${tally.draw || 0} · ${winPct}%${avg ? ` · ${avg}` : ''}`
      : '';
    this.el.sessionScore.title = played > 0
      ? `Session: ${tally.win || 0}W ${tally.loss || 0}L ${tally.draw || 0}D (${winPct}% won)${avg ? `, ${avg} per finished game` : ''}`
      : '';
    if (this.el.sessionToday) {
      const today = String(v.today || 'today · no finished games yet');
      this.el.sessionToday.textContent = today;
      this.el.sessionToday.dataset.state = /no finished games/.test(today) ? 'idle' : 'played';
      this.el.sessionToday.title = 'Finished games today on this account; the session counter starts again on each run';
    }
    this.el.guard.textContent = boost > 0 ? `+${boost} cp` : 'off';
    this.el.rating.textContent = v.accountRating
      ? `${v.accountRating} ${v.ratingClass || ''}`.trim()
      : v.boardRating
        ? `${v.boardRating} · page`
        : v.ratingError
          ? 'offline'
          : 'anonymous';
    this.el.rating.title = v.accountRating
      ? v.ratingAt
        ? `measured from the public profile · checked ${formatAge(Date.now() - v.ratingAt)}`
        : 'the public rating of the signed-in account'
      : v.boardRating
        ? 'read from your player row on this page; the public profile has no rating for this time class yet'
        : 'the public rating of the signed-in account';
    // The real rating wins. The estimate is a fallback derived from the
    // opponent's moves, and showing it in place of a known 113 was the bug.
    this.el.opp.textContent = v.opponent ? String(v.opponent) : v.estimate ? `~${v.estimate}` : '–';
    this.el.opp.title = v.opponent
      ? 'read from the opponent row on this page'
      : v.estimate
        ? 'not published: estimated from the opponent\'s average centipawn loss'
        : 'no opponent rating on this page';
    const level = v.levelTarget > 0;
    const source = level
      ? ' · your level'
      : v.eloSource === 'account' || v.eloSource === 'board'
        ? `${v.provisional ? ' · prov' : v.eloGap ? ' · floor' : v.eloSource === 'board' ? ' · page' : ' · acct'}`
        : v.eloSource === 'target' ? ' · set' : ' · default';
    this.el.target.textContent = level
      ? `${v.accountRating || v.boardRating}${source}`
      : v.elo ? `${v.elo}${source}` : 'full';
    this.el.target.title = level
      ? `under Stockfish's 1320 floor: the engine searches at the floor and the chooser aims at the ~${v.levelTarget} cp/move an account rated ${v.accountRating || v.boardRating} gives away. Turn Level play off in Tune to play at the floor.`
      : v.eloGap
      ? `your ${v.accountRating || v.boardRating} is under Stockfish's 1320 floor: the engine plays at the floor and the move window widens by ${v.eloGap} points worth of slack`
      : v.eloSource === 'account'
        ? v.provisional
          ? `anchored to your published ${v.accountRating} with few games behind it, shrunk towards the prior`
          : 'anchored to your own published rating'
        : v.eloSource === 'board'
          ? `anchored to the ${v.boardRating} in your player row on this page`
          : v.eloSource === 'target'
            ? 'anchored to the manual Target Elo'
            : 'no rating known: anchored to the 1500 default';
    this.el.target2.textContent = v.elo ? String(v.elo) : '–';

    const autoOn = Boolean(v.autoPlay);
    this.el.auto.classList.toggle('on', autoOn);
    this.el.auto.setAttribute('aria-pressed', String(autoOn));
    this.el.autoTxt.textContent = autoOn ? 'ON' : 'PAUSED';
    this.el.auto.title = autoOn
      ? 'AUTO is always on. The square Stop button pauses this tab; this chip resumes it.'
      : 'AUTO is paused. Press this chip or Alt+Shift+A to resume.';
    this.el.auto.setAttribute('aria-label', autoOn ? 'AUTO always on' : 'AUTO paused; resume');

    const afkOn = Boolean(!this.cfg.pauseWhenHidden || this.cfg.afkKeepAlive);
    this.el.afk.classList.toggle('on', afkOn);
    this.el.afk.setAttribute('aria-pressed', String(afkOn));
    this.el.afkTxt.textContent = afkOn ? 'ON' : 'OFF';

    this.el.styleChip.textContent = v.styleLabel || LEGIT.label;
    this.el.clock.textContent = Number.isFinite(v.clock) ? `${Math.round(v.clock)}s` : '—';
    const plan = v.clockPlan || { active: false, state: 'none' };
    this.el.clockCard.dataset.state = plan.state || 'none';
    this.el.clockState.textContent = plan.active ? plan.state : 'no clock';
    this.el.clockLeftCard.textContent = plan.active ? `${Math.round(plan.clock)}s` : '–';
    this.el.clockBudget.textContent = plan.active ? `${plan.moveMs} ms` : '–';
    this.el.clockReserve.textContent = plan.active ? `${plan.reserve.toFixed(1)}s kept` : '–';
    this.paintThreats(v.threats);
    this.paintScout(v.scout);
    this.el.fill.style.setProperty('--fill', String(clamp((v.ply || 0) / 80, 0, 1)));
    this.el.warn.textContent = engineOffline ? (retry ? `retry ${retry[1]}s` : 'retrying') : warn;
    this.el.warn.title = warn;
    const events = Array.isArray(v.events) ? v.events.slice(-2) : [];
    this.el.history.hidden = events.length === 0;
    this.el.history.title = events.map((item) => `${eventLabel(item.at, Date.now())} ${item.text}`).join('\n');
    this.el.history.textContent = '';
    for (const item of events) {
      const line = document.createElement('span');
      const when = document.createElement('b');
      when.textContent = eventLabel(item.at, Date.now());
      line.appendChild(when);
      line.appendChild(document.createTextNode(item.text));
      this.el.history.appendChild(line);
    }
    this.el.foot.textContent = v.passiveTab
      ? 'second tab · passive'
      : v.throttled
        ? 'tab hidden · timers batched'
        : v.status === 'thinking'
          ? 'thinking'
          : autoOn
            ? (v.ply ? 'AUTO · playing' : 'AUTO · waiting')
            : 'AUTO paused · press AUTO';
    this.el.build.textContent = v.version || VERSION;
    this.el.installed.textContent = v.version || VERSION;
    const latest = String(v.updateLatest || '');
    const installed = String(v.version || VERSION);
    const newer = versionNewer(latest, installed);
    const verifyError = String(v.updateVerifyError || '');
    const ready = newer && Boolean(v.updateVerified);
    const tag = newer ? latest : installed;
    const releaseBase = `https://github.com/${UPDATE_REPO}/releases`;
    // The pill and the install link only show when a newer release exists and
    // its bytes were verified (size, SHA-256, GitHub digest and @version). A
    // failed check or a failed verification leaves both hidden; the Info card
    // keeps the state line and the manual check.
    this.el.update.hidden = !ready;
    this.el.update.querySelector('span').textContent = ready ? latest : 'updates';
    this.el.update.title = ready
      ? `Download v${latest} (SHA-256 verified)`
      : 'check for updates';
    this.el.update.setAttribute('aria-label', ready ? `Update available: v${latest}` : 'check for updates');
    this.el.update.dataset.newer = ready ? 'true' : 'false';
    this.el.updateInstall.hidden = !ready;
    this.el.updateInstall.textContent = `install v${latest}`;
    // The release API names the asset it published; when the API was rate
    // limited, the raw tag copy that was verified is the install link.
    this.el.updateInstall.href = String(v.updateUrl || '') || `${releaseBase}/download/v${latest}/chess-wraith.user.js`;
    this.el.updateNotes.href = `${releaseBase}/tag/v${tag}`;
    // The short changelog stays under the rows: one line, no modal.
    const notes = String(v.updateNotes || '');
    this.el.updateNote.hidden = !(newer && notes);
    this.el.updateNote.textContent = notes;
    this.el.latest.textContent = latest ? latest : '–';
    const manifest = v.updateManifest;
    this.el.updateVerified.textContent = v.updateVerified && manifest ? 'verified' : 'unverified';
    this.el.updateVerified.title = v.updateVerified && manifest
      ? `${manifest.file} · ${manifest.size} bytes · sha256 ${manifest.sha256.slice(0, 16)}…`
      : 'No valid update.json for this release';
    this.el.checked.textContent = v.updateAt ? formatAge(Date.now() - v.updateAt) : 'never';
    this.el.updateState.textContent = v.updateChecking
      ? 'checking…'
      : v.updateError
        ? `failed · ${v.updateError}`
        : verifyError
          ? `verify failed · ${verifyError}`
          : newer
            ? (v.updateVerified ? 'newer · verified' : 'newer · unverified')
            : latest
              ? (v.updateVerified ? 'up to date · verified' : 'up to date · unverified')
              : 'not checked';
    this.el.updateState.dataset.state = v.updateChecking
      ? 'checking'
      : v.updateError || verifyError
        ? 'bad'
        : newer
          ? 'warn'
          : latest
            ? 'ok'
            : 'idle';
    this.el.kaInfo.textContent = v.keepAlive || 'off';
    const backup = v.backup || { keys: 0, text: 'no saved data yet' };
    this.el.backupState.textContent = backup.text;
    this.el.backupState.dataset.state = backup.keys > 0 ? 'ok' : 'idle';
    const archive = v.pgnArchive && typeof v.pgnArchive === 'object' ? v.pgnArchive : { count: 0, text: 'no games saved yet' };
    if (this.el.pgnArchiveState) {
      this.el.pgnArchiveState.textContent = String(archive.text || 'no games saved yet');
      this.el.pgnArchiveState.dataset.state = archive.count > 0 ? 'ok' : 'idle';
      this.el.pgnArchiveState.title = String(archive.text || '');
    }
    if (this.el.openingInfo) this.el.openingInfo.textContent = v.opening || 'none yet';
    if (this.el.fairPlayInfo) this.el.fairPlayInfo.textContent = v.fairPlay || 'none yet';
    // The card after the last game. `lastReport` is null until one finished,
    // and a game with too few assessed moves shows the result but no average.
    const rep = v.report;
    const cp = (acpl) => (Number.isFinite(acpl) ? `${acpl} cp/move` : '–');
    const like = (perf) => (Number.isFinite(perf) ? ` · like ${perf}` : '');
    this.el.reportAt.textContent = rep && rep.at ? eventLabel(rep.at, Date.now()) : 'none yet';
    this.el.reportResult.textContent = rep && rep.result
      ? `${rep.result}${rep.moves ? ` · ${rep.moves} moves` : ''}`
      : '–';
    this.el.reportYou.textContent = rep && Number.isFinite(rep.myAcpl) ? cp(rep.myAcpl) + like(rep.myPerf) : 'not enough moves';
    this.el.reportRival.textContent = rep && Number.isFinite(rep.oppAcpl) ? cp(rep.oppAcpl) + like(rep.oppPerf) : '–';
    this.el.reportAccount.textContent = rep && rep.rating
      ? `${rep.rating}${Number.isFinite(rep.delta) ? ` · ${rep.delta >= 0 ? '+' : ''}${rep.delta}` : ''}`
      : '–';
    // Stats: the last twenty games, drawn from the same entries the card uses.
    // The two selects filter that archive; an empty result says so instead of
    // looking like an account that has never played.
    this.lastView = v;
    const history = Array.isArray(v.reportHistory) ? v.reportHistory : null;
    this.#paintReview(rep, history);
    const openings = history ? reportOpenings(history) : [];
    const openingKey = openings.join('\u0000');
    if (this.el.statsOpening && this.openingKey !== openingKey) {
      this.openingKey = openingKey;
      const keep = this.el.statsOpening.value;
      this.el.statsOpening.textContent = '';
      for (const value of ['all', ...openings]) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = value;
        this.el.statsOpening.appendChild(option);
      }
      this.el.statsOpening.value = openings.includes(keep) ? keep : 'all';
    }
    const color = this.el.statsColor ? this.el.statsColor.value : 'all';
    const opening = this.el.statsOpening ? this.el.statsOpening.value : 'all';
    this.filter = { color, opening };
    // One study target from the whole archive, not from the current filter: a
    // filter must not hide the leak that needs the next session. The archive
    // changes by append, so the grouping is reused on a two-second paint.
    const nextKey = history
      ? history.map((item) => `${item.at}|${item.result}|${item.myAcpl}|${item.opening}`).join('\u0000')
      : 'none';
    if (this.nextKey !== nextKey) {
      this.nextKey = nextKey;
      this.nextStudy = history ? reportNextStudy(history) : null;
    }
    const next = this.nextStudy || null;
    this.lastNext = next;
    const nextActive = Boolean(next && opening === next.opening);
    this.el.nextName.textContent = next
      ? next.opening
      : history === null ? 'Reading saved games' : 'No study target yet';
    this.el.nextMeta.textContent = next
      ? `${next.acpl} cp/move · ${next.games} game${next.games === 1 ? '' : 's'} · ${next.score}%`
      : history === null
        ? 'The saved games load with the panel.'
        : history.length ? 'Play 2 games on one opening.' : 'No saved games yet.';
    this.el.nextMeta.title = next
      ? `${next.acpl} centipawns per move, ${next.games} games, ${next.score}% score`
      : '';
    this.el.nextBtn.disabled = !next || nextActive;
    this.el.nextBtn.textContent = nextActive ? 'Filtered' : 'Study this';
    this.el.nextBtn.setAttribute('aria-label', next
      ? nextActive ? `${next.opening} is already filtered` : `Filter stats to ${next.opening}`
      : 'No study target yet');
    this.el.nextBand.dataset.state = next ? 'ready' : history === null ? 'loading' : 'empty';
    this.el.filterLine.hidden = opening === 'all';
    this.el.filterName.textContent = opening;
    // One filter pass for the whole view. It used to run again for the streak,
    // the weekday, the hour, the day strip, the after-loss row, the rating
    // path and the pace: seven copies of the same walk over the archive.
    const filtered = history ? filterReports(history, color, opening) : [];
    const sum = history ? reportSummary(filtered) : v.reportSummary;
    const has = Boolean(sum && sum.games);
    const noMatch = Boolean(history && history.length && !has);
    this.el.statsScore.textContent = has && Number.isFinite(sum.score) ? `${sum.score}%` : '–';
    this.el.statsGames.textContent = has ? String(sum.games) : '–';
    this.el.statsRecord.textContent = has ? `${sum.wins}W · ${sum.losses}L · ${sum.draws}D · ${sum.winRate}%` : '–';
    this.el.statsAcpl.textContent = has && Number.isFinite(sum.acpl) ? `${sum.acpl} cp` : '–';
    this.el.statsOpp.textContent = has && Number.isFinite(sum.oppAcpl) ? `${sum.oppAcpl} cp` : '–';
    this.el.statsPerf.textContent = has && Number.isFinite(sum.perf) ? `like ${sum.perf}` : '–';
    this.el.statsBest.textContent = has && Number.isFinite(sum.best) ? `${sum.best} cp` : '–';
    this.el.statsBlunders.textContent = has && Number.isFinite(sum.blunders)
      ? `${sum.blunders} · ${Number(sum.blundersPerGame).toFixed(1)}/game`
      : '–';
    this.el.statsBlunders.title = 'Moves that lost more than 100 centipawns, and the average per game over the games that recorded a count. A game with no assessed move has no count.';
    const costly = has && history ? reportCostlyPattern(filtered) : null;
    this.el.statsPattern.textContent = costly
      ? `${costly.label} · ${costly.games} game${costly.games === 1 ? '' : 's'} · ${costly.lost} cp`
      : '–';
    this.el.statsPattern.title = costly
      ? `Costliest pattern across reviewed games in this filter: ${costly.label}, ${costly.errors} error${costly.errors === 1 ? '' : 's'} and ${costly.lost} centipawns over ${costly.games} reviewed game${costly.games === 1 ? '' : 's'}. Each game counts its top pattern only.`
      : 'No reviewed games in this filter yet.';
    this.el.statsLength.textContent = has && Number.isFinite(sum.avgMoves) ? `${sum.avgMoves} moves` : '–';
    this.el.statsLength.title = 'Average moves per game in this filter. A game with no move count is not a zero.';
    this.el.statsMove.textContent = Number.isFinite(v.avgMoveMs) ? `${(v.avgMoveMs / 1000).toFixed(1)}s` : '–';
    this.el.statsMove.title = 'Average wait between turns over the last 40 moves.';
    this.el.statsClock.textContent = Number.isFinite(v.clock) ? clockText(v.clock * 1000) : '–';
    this.el.statsClock.title = 'Clock left on the board for your side.';
    this.el.statsTrend.textContent = has && Number.isFinite(sum.trend)
      ? (sum.trend > 0 ? `${sum.trend} cp better` : sum.trend < 0 ? `${-sum.trend} cp worse` : 'level')
      : '–';
    const streak = reportStreak(filtered);
    this.el.statsStreak.textContent = has ? String(streak.current) : '–';
    this.el.statsStreak.title = 'Wins in a row at the newest end of this filter.';
    this.el.statsBestStreak.textContent = has ? String(streak.best) : '–';
    this.el.statsBestStreak.title = 'Longest run of wins in this filter.';
    const weekday = history ? reportBestWeekday(filtered) : null;
    this.el.statsWeekday.textContent = weekday ? `${weekday.label} ${weekday.score}% · ${weekday.games} game${weekday.games === 1 ? '' : 's'}` : '–';
    this.el.statsWeekday.title = 'Local weekday with the best score in this filter. A draw is half a point.';
    const worstWeekday = history ? reportWorstWeekday(filtered) : null;
    this.el.statsWorstWeekday.textContent = worstWeekday ? `${worstWeekday.label} ${worstWeekday.score}% · ${worstWeekday.games} game${worstWeekday.games === 1 ? '' : 's'}` : '–';
    this.el.statsWorstWeekday.title = 'Local weekday with the lowest score in this filter. A draw is half a point. A day with one game is a small sample.';
    const hour = history ? reportBestHour(filtered) : null;
    this.el.statsHour.textContent = hour
      ? `${String(hour.hour).padStart(2, '0')}:00 · ${hour.score}% · ${hour.games} game${hour.games === 1 ? '' : 's'}`
      : '–';
    this.el.statsHour.title = 'Local hour with the best score in this filter, from hours with at least two games. A draw is half a point.';
    const worstHour = history ? reportWorstHour(filterReports(history, color, opening)) : null;
    this.el.statsWorstHour.textContent = worstHour
      ? `${String(worstHour.hour).padStart(2, '0')}:00 · ${worstHour.score}% · ${worstHour.games} game${worstHour.games === 1 ? '' : 's'}`
      : '–';
    this.el.statsWorstHour.title = 'Local hour with the lowest score in this filter, from hours with at least two games. A draw is half a point.';
    this.el.statsHour.title = 'Local hour with the best score in this filter. A draw is half a point.';
    // The day chart uses the same filtered history as the ACPL chart. Empty
    // windows keep their slot, so the shape of the day stays readable.
    const hourBox = this.el.hourStrip;
    if (hourBox) {
      const rows = history ? reportHourWindows(filtered) : [];
      const played = rows.filter((row) => row.games > 0);
      const best = played.slice().sort((a, b) => b.score - a.score || b.games - a.games)[0] || null;
      hourBox.setAttribute('aria-label', best
        ? `Score by four-hour window. Best ${best.label}: ${best.score}% in ${best.games} game${best.games === 1 ? '' : 's'}.`
        : 'No games yet');
      const hourKey = JSON.stringify(rows);
      if (this.hourKey !== hourKey) {
        this.hourKey = hourKey;
        const nodes = rows.map((row) => {
          const cell = document.createElement('div');
          cell.className = `hour-cell${row.games ? '' : ' empty'}`;
          cell.title = `${row.label} · ${row.games ? `${row.score}% · ${row.games} game${row.games === 1 ? '' : 's'}` : 'no games'}`;
          const bar = document.createElement('i');
          bar.style.height = `${row.games ? Math.max(3, Math.round(row.score * 0.28)) : 1}px`;
          const label = document.createElement('span');
          label.textContent = row.label;
          cell.append(bar, label);
          cell.setAttribute('aria-hidden', 'true');
          return cell;
        });
        hourBox.replaceChildren(...nodes);
      }
    }
    const afterLoss = history ? reportAfterLoss(filtered) : null;
    this.el.statsAfterLoss.textContent = afterLoss && afterLoss.games
      ? `${afterLoss.score}% · ${afterLoss.games} game${afterLoss.games === 1 ? '' : 's'}` : '–';
    this.el.statsAfterLoss.title = 'Score in the next game after a loss. A draw is half a point.';
    const behind = has && history ? reportWhenBehind(filtered) : null;
    this.el.statsBehind.textContent = behind && behind.behind.games
      ? `${behind.behind.score}% · ${behind.behind.games} game${behind.behind.games === 1 ? '' : 's'}`
      : '–';
    this.el.statsBehind.title = behind && behind.ahead.games
      ? `Score in games the engine never had level (best score ${REPORT_BEHIND_CP} cp or lower). A draw is half a save. From winning (${REPORT_AHEAD_CP} cp or higher): ${behind.ahead.hold}% held in ${behind.ahead.games} game${behind.ahead.games === 1 ? '' : 's'}.`
      : `Score in games the engine never had level (best score ${REPORT_BEHIND_CP} cp or lower). A draw is half a save.`;
    const stronger = has && history ? reportVsStronger(filtered) : null;
    this.el.statsStronger.textContent = stronger && stronger.stronger.games
      ? `${stronger.stronger.score}% · ${stronger.stronger.games} game${stronger.stronger.games === 1 ? '' : 's'}`
      : '–';
    this.el.statsStronger.title = stronger && stronger.stronger.games
      ? `Score against opponents rated above the account on the page: ${stronger.stronger.wins}W ${stronger.stronger.draws}D ${stronger.stronger.losses}L. A draw is half a point. Against lower-rated opponents: ${stronger.weaker.score}% in ${stronger.weaker.games} game${stronger.weaker.games === 1 ? '' : 's'}.`
      : 'Score against opponents rated above the account. Games without both ratings stay out.';
    const gap = has && history ? reportOppGap(filtered) : null;
    this.el.statsGap.textContent = gap && gap.games ? gap.label : '–';
    this.el.statsGap.title = gap && gap.games
      ? `Average opponent rating minus the account rating over rated games: ${gap.detail} A positive gap means a stronger field on average.`
      : 'Average opponent rating minus the account rating. Games without both ratings stay out.';
    this.el.statsForm.textContent = has
      ? `${sum.games} game${sum.games === 1 ? '' : 's'} · ${sum.winRate}% won`
      : noMatch ? 'no games match' : 'no games yet';
    const recent = has && history ? filterReports(history, color, opening) : [];
    const form = reportFormScore(recent);
    this.el.statsFormLine.textContent = has && history
      ? [reportFormLine(recent), form ? `${form.points}/${form.games}` : ''].filter(Boolean).join(' · ') || '–'
      : '–';
    this.el.statsFormLine.title = 'Oldest to newest, the last ten games in this filter. W won, L lost, D draw. The second number is points out of games; a draw is half.';

    // Rating path: the value after each game in the same filter as the chart.
    // It answers whether the night is climbing, flat or sliding; the peak dot
    // shows the best point even when the last game is lower.
    const ratingPath = history ? reportRatingPath(filtered) : null;
    this.paintRatingPath(ratingPath);
    this.paintRatingPace(history ? reportRatingPace(filtered, 5, ratingPath) : null);
    this.paintSpread(history ? reportAcplSpread(filtered) : null);
    this.paintLength(history ? reportLengthBuckets(filtered) : null);
    this.paintBlocks(history ? reportBlocks(filtered) : null);
    this.paintSessions(history ? reportSessions(filtered) : null);
    this.paintLevel(history ? reportLevel(filtered) : null);
    this.paintRivals(history ? reportRivals(filtered) : null);
    this.paintConversion(history ? reportConversion(filtered) : null);
    this.paintPhases(history ? reportPhases(filtered) : null);
    this.paintPieces(history ? reportPieces(filtered) : null);
    this.paintAccuracyCard(history ? reportAccuracy(filtered) : null);
    this.paintTimePressure(history ? reportTimePressure(filtered) : null);
    this.paintWorstGames(history ? reportWorstGames(filtered) : [], opening);
    this.paintMistakeFeed(history ? reportMistakeFeed(filtered) : [], opening);
    this.paintStudyPlan(history ? reportStudyPlan(filtered) : null, opening);
    const drillNow = Date.now();
    this.paintDrills(history ? reportDrillQueue(filtered, readDrillState(v.account), drillNow) : null, opening, v.account, drillNow);
    this.paintBestGames(history ? reportBestGames(filtered) : null, opening);
    this.paintTimeControls(history ? reportTimeControls(filtered) : null);
    this.paintRecords(history ? reportRecords(filtered) : null);

    // Two compact cards, one per side. They keep the side filter honest: the
    // chart shows the filtered games, while this row says how the archive
    // splits before the filter.
    const sideBox = this.el.statsSides;
    const sideRows = history ? reportSideRows(history) : [];
    const sideKey = JSON.stringify(sideRows);
    if (this.sideKey !== sideKey) {
      this.sideKey = sideKey;
      const sideNodes = [];
      for (const row of sideRows) {
        const line = document.createElement('div');
        line.className = `side-row ${row.color}`;
        const name = document.createElement('span');
        name.textContent = row.color;
        const record = document.createElement('b');
        record.textContent = `${row.wins}W ${row.draws}D ${row.losses}L`;
        const score = document.createElement('i');
        score.textContent = `${row.score}% score · ${row.games} game${row.games === 1 ? '' : 's'}` + (row.acpl != null ? ` · ${row.acpl} ACPL` : '') + (row.accuracy != null ? ` · ${row.accuracy}% acc` : '');
        line.append(name, record, score);
        sideNodes.push(line);
      }
      if (!sideNodes.length) {
        const empty = document.createElement('div');
        empty.className = 'empty';
        empty.textContent = 'no side data';
        sideNodes.push(empty);
      }
      sideBox.replaceChildren(...sideNodes);
    }
    // Best opening for each side: a white idea and a black idea can differ, and
    // the record beside them says how much evidence supports each line.
    const colorBox = this.el.statsOpeningColors;
    if (colorBox) {
      const bestBySide = history
        ? reportBestOpeningBySide(history)
        : { white: null, black: null };
      const colorKey = JSON.stringify(bestBySide);
      if (this.openingColorKey !== colorKey) {
        this.openingColorKey = colorKey;
        const colorNodes = [];
        for (const color of ['white', 'black']) {
          const row = bestBySide[color];
          const line = document.createElement('div');
          line.className = 'opening-row';
          const name = document.createElement('span');
          name.textContent = `${color} opening`;
          const score = document.createElement('b');
          score.textContent = row ? `${row.opening} ${row.score}% score` : 'none yet';
          const sample = document.createElement('i');
          sample.textContent = row
            ? `${row.wins}W ${row.draws}D ${row.losses}L · ${row.games} game${row.games === 1 ? '' : 's'}`
            : 'no opening data';
          line.append(name, score, sample);
          colorNodes.push(line);
        }
        colorBox.replaceChildren(...colorNodes);
      }
    }
    // Opening table: record, score and loss per move. The button switches
    // between the two questions: which opening leaks most, and which one
    // scores best. A row is also a filter: a click sets the Opening select,
    // so the chart, the rating line and the record answer for that opening.
    const openingBox = this.el.statsOpenings;
    if (openingBox) {
      const byScore = Boolean(this.el.openingSort && this.el.openingSort.dataset.mode === 'score');
      if (this.el.openingCap) {
        this.el.openingCap.textContent = byScore ? 'Opening score · best first' : 'Biggest leaks · loss per move';
      }
      openingBox.setAttribute('aria-label', byScore
        ? 'Openings by score, best first. A draw is half a point. Each row is a filter button.'
        : 'Openings by loss per move, worst first. Each row is a filter button.');
      const rows = history ? reportOpeningRows(history, byScore ? 'score' : 'leaks') : [];
      const openingKey = `${byScore}|${opening}|${JSON.stringify(rows.slice(0, 4))}`;
      if (this.openingRowsKey !== openingKey) {
        this.openingRowsKey = openingKey;
        const nodes = [];
        for (const row of rows.slice(0, 4)) {
        const line = document.createElement('button');
        line.type = 'button';
        line.className = 'opening-row';
        line.dataset.opening = row.opening;
        line.setAttribute('aria-label', `Filter Stats by ${row.opening}`);
        line.title = `Show only ${row.opening} in the chart and rating line`;
        if (opening === row.opening) line.setAttribute('aria-current', 'true');
        const name = document.createElement('span');
        name.textContent = row.opening;
        const rate = document.createElement('b');
        rate.textContent = byScore ? `${row.score}% score` : `${row.winRate}% won`;
        const sample = document.createElement('i');
        // An old leak and a current one are different problems: the row dates
        // its last game when the archive has a readable timestamp.
        const lastSeen = row.lastAt > 0 && row.lastAt <= Date.now()
          ? ` · last ${formatAge(Date.now() - row.lastAt)}` : '';
        const accText = Number.isFinite(row.accuracy) ? ` · ${row.accuracy}% acc` : '';
        sample.textContent = byScore
          ? `${row.wins}W ${row.draws}D ${row.losses}L${accText}`
          : `${row.games} game${row.games === 1 ? '' : 's'}${Number.isFinite(row.acpl) ? ` · ${row.acpl} cp` : ''}${accText}${lastSeen}`;
        line.append(name, rate, sample);
        line.addEventListener('click', () => {
          if (!this.el.statsOpening) return;
          this.el.statsOpening.value = row.opening;
          this.render(this.lastView);
          const next = [...this.el.statsOpenings.querySelectorAll('.opening-row')]
            .find((node) => node.dataset.opening === row.opening);
          if (next) next.focus();
        });
          nodes.push(line);
        }
        if (!nodes.length) {
          const empty = document.createElement('div');
          empty.className = 'empty';
          empty.textContent = 'no opening data';
          nodes.push(empty);
        }
        openingBox.replaceChildren(...nodes);
      }
    }
    // Opening leaks: the lines where the archive loses most, each with one
    // short action. A row also filters Stats, like the opening table above.
    const leakBox = this.el.openingLeaks;
    if (leakBox) {
      const leaks = history ? reportOpeningLeaks(history) : [];
      const leakKey = `${opening}|${leaks.slice(0, 3).map((row) => `${row.opening}:${row.games}:${row.losses}:${row.acpl}`).join(';')}`;
      if (this.openingLeaksKey !== leakKey) {
        this.openingLeaksKey = leakKey;
        const nodes = [];
        for (const row of leaks.slice(0, 3)) {
          const line = document.createElement('button');
          line.type = 'button';
          line.className = 'opening-leak';
          line.dataset.opening = row.opening;
          line.setAttribute('aria-label', `Filter Stats by ${row.opening}. ${row.advice}`);
          line.title = row.advice;
          if (opening === row.opening) line.setAttribute('aria-current', 'true');
          const top = document.createElement('span');
          top.className = 'ol-top';
          const name = document.createElement('span');
          name.textContent = row.opening;
          const rate = document.createElement('b');
          rate.textContent = `${row.losses}L / ${row.games} · ${row.lossRate}% lost`;
          top.append(name, rate);
          const advice = document.createElement('i');
          advice.textContent = row.advice;
          line.append(top, advice);
          line.addEventListener('click', () => {
            if (!this.el.statsOpening) return;
            this.el.statsOpening.value = opening === row.opening ? 'all' : row.opening;
            this.render(this.lastView);
          });
          nodes.push(line);
        }
        if (!nodes.length) {
          const empty = document.createElement('div');
          empty.className = 'empty';
          empty.textContent = 'play two games in one opening to see leaks';
          nodes.push(empty);
        }
        leakBox.replaceChildren(...nodes);
        leakBox.setAttribute('aria-label', leaks.length
          ? `Opening leaks by losses: ${leaks.slice(0, 3).map((row) => `${row.opening} ${row.losses}L of ${row.games}`).join(', ')}`
          : 'No opening pattern with two games yet');
      }
    }
    // Rebuild the bars only when the sequence changed: this renders every 2 s.
    const formKey = JSON.stringify(has ? sum.form : []);
    if (this.chartKey !== formKey) {
      this.chartKey = formKey;
      const chart = this.el.chart;
      chart.textContent = '';
      this.el.chart.setAttribute('aria-label', has
        ? `Loss per move for ${sum.games} games, oldest to newest. Lower is better.`
        : 'No games yet.');
      for (const game of (has ? sum.form : [])) {
        const bar = document.createElement('i');
        const shape = ['win', 'loss', 'draw'].includes(game.result) ? game.result : 'empty';
        bar.className = `bar ${shape}`;
        // The scale is fixed at 0-100 centipawns: a taller bar is a worse game,
        // and the axis in the panel says so. Missing samples stay short.
        bar.style.height = Number.isFinite(game.acpl)
          ? `${Math.max(3, Math.min(100, game.acpl))}%`
          : '3%';
        const parts = [game.result];
        if (game.moves) parts.push(`${game.moves} moves`);
        if (Number.isFinite(game.acpl)) parts.push(`${game.acpl} cp/move`);
        bar.title = parts.join(' · ');
        chart.appendChild(bar);
      }
    }


    for (const sw of this.panel.querySelectorAll('[data-toggle]')) {
      const key = sw.dataset.toggle;
      const on = key === 'playHidden' ? !this.cfg.pauseWhenHidden : Boolean(this.cfg[key]);
      sw.setAttribute('aria-checked', String(on));
    }
    if (this.el.elo && document.activeElement !== this.el.elo) this.el.elo.value = String(this.cfg.targetElo);
    if (this.el.slack && document.activeElement !== this.el.slack) this.el.slack.value = String(this.cfg.humanSlackCp);
    if (this.el.stopLosses && document.activeElement !== this.el.stopLosses) this.el.stopLosses.value = String(this.cfg.stopAfterLosses);
    if (this.el.sessionGames && document.activeElement !== this.el.sessionGames) this.el.sessionGames.value = String(this.cfg.sessionMaxGames);
    this.setTheme(this.cfg.theme || 'carbon');
  }
}
